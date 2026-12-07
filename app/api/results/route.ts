import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const EXAM_DURATION_MINUTES = 65;
const SUBMIT_GRACE_SECONDS = 60;

/** Key-insensitive comparison: case, leading/trailing and repeated whitespace don't matter. */
function normalizeAnswer(value: unknown): string {
  return (value ?? '').toString().trim().replace(/\s+/g, ' ').toLowerCase();
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'student' || !session.sectionId) {
    return NextResponse.json({ error: 'You must be logged in as a student to submit an exam.' }, { status: 401 });
  }

  const { examId, answers } = await req.json();
  if (!examId || !answers) {
    return NextResponse.json({ error: 'Missing required fields.' }, { status: 400 });
  }

  // The exam must be the one assigned to the student's section.
  const assignment = await sql`SELECT exam_id FROM section_exam WHERE section_id = ${session.sectionId} AND exam_id = ${examId} LIMIT 1`;
  if (assignment.length === 0) return NextResponse.json({ error: 'Invalid exam for your section.' }, { status: 400 });

  // One attempt only.
  const attempts = await sql`SELECT id FROM results WHERE student_id = ${session.userId} AND exam_id = ${examId} LIMIT 1`;
  if (attempts.length > 0) {
    return NextResponse.json({ error: 'You have already taken this exam.' }, { status: 409 });
  }

  // Make sure an attempt start exists (it's created when the exam is first opened),
  // then enforce the 65-minute deadline. A small grace window covers the auto-submit
  // arriving moments after the countdown hits zero.
  await sql`
    INSERT INTO exam_attempts (student_id, exam_id, section_id)
    VALUES (${session.userId}, ${examId}, ${session.sectionId})
    ON CONFLICT (student_id, exam_id) DO NOTHING
  `;
  const attemptRows = await sql`SELECT started_at FROM exam_attempts WHERE student_id = ${session.userId} AND exam_id = ${examId} LIMIT 1`;
  const deadline = new Date(new Date(attemptRows[0].started_at).getTime() + EXAM_DURATION_MINUTES * 60 * 1000 + SUBMIT_GRACE_SECONDS * 1000);

  const questions = await sql`SELECT id, question_text, question_type, answer, points FROM questions WHERE exam_id = ${examId}`;

  let effectiveAnswers = answers;
  let timeExpired = false;

  if (Date.now() > deadline.getTime()) {
    // Too late — the timer already ran out well before this submission.
    // Record the exam as an expired automatic submission (no answers credited).
    effectiveAnswers = {};
    timeExpired = true;
  }

  let score = 0;
  let totalPoints = 0;
  for (const q of questions) {
    totalPoints += q.points;
    const correct = normalizeAnswer(effectiveAnswers[q.id]) === normalizeAnswer(q.answer);
    if (correct) score += q.points;
  }

  try {
    await sql`
      INSERT INTO results (student_name, section_id, exam_id, score, total_points, answers, student_id)
      VALUES (${(session.fullName || session.username).trim()}, ${session.sectionId}, ${examId}, ${score}, ${totalPoints}, ${JSON.stringify(effectiveAnswers)}, ${session.userId})
    `;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes('uq_results_student_exam') || msg.includes('duplicate key')) {
      return NextResponse.json({ error: 'You have already taken this exam.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Submission failed. Please try again.' }, { status: 500 });
  }

  // Intentionally NO score in the response — scores are visible to admins only.
  if (timeExpired) {
    return NextResponse.json({ ok: true, expired: true });
  }
  return NextResponse.json({ ok: true });
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (session.role === 'student') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const sectionId = req.nextUrl.searchParams.get('sectionId');

  const baseSelect = `
    SELECT r.id, r.student_name, r.score, r.total_points, r.submitted_at,
           s.name as section_name, e.title as exam_title,
           u.username as student_username
    FROM results r
    JOIN sections s ON s.id = r.section_id
    JOIN exams e ON e.id = r.exam_id
    LEFT JOIN app_users u ON u.id = r.student_id
  `;

  let rows;
  if (session.role === 'examiner') {
    const allowed = await sql`SELECT section_id FROM examiner_sections WHERE user_id = ${session.userId}`;
    const allowedIds = allowed.map((r) => r.section_id);
    if (allowedIds.length === 0) return NextResponse.json([]);

    rows = sectionId && allowedIds.includes(sectionId)
      ? await sql.unsafe(`${baseSelect} WHERE r.section_id = $1 ORDER BY r.submitted_at DESC`, [sectionId])
      : await sql.unsafe(`${baseSelect} WHERE r.section_id = ANY($1) ORDER BY r.submitted_at DESC`, [allowedIds]);
  } else {
    rows = sectionId
      ? await sql.unsafe(`${baseSelect} WHERE r.section_id = $1 ORDER BY r.submitted_at DESC`, [sectionId])
      : await sql.unsafe(`${baseSelect} ORDER BY r.submitted_at DESC`);
  }

  return NextResponse.json(rows.map((r) => ({
    ...r,
    sections: { name: r.section_name },
    exams: { title: r.exam_title },
  })));
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const sectionId = req.nextUrl.searchParams.get('sectionId');

  if (sectionId) {
    // Clear all results for one section, plus their attempt rows.
    const deleted = await sql`DELETE FROM results WHERE section_id = ${sectionId} RETURNING student_id, exam_id`;
    for (const r of deleted) {
      if (r.student_id) {
        await sql`DELETE FROM exam_attempts WHERE student_id = ${r.student_id} AND exam_id = ${r.exam_id}`;
      }
    }
    return NextResponse.json({ ok: true, deleted: deleted.length });
  }

  // Clear everything.
  await sql`DELETE FROM exam_attempts`;
  const deleted = await sql`DELETE FROM results RETURNING id`;
  return NextResponse.json({ ok: true, deleted: deleted.length });
}
