import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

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

  const questions = await sql`SELECT id, question_text, question_type, answer, points FROM questions WHERE exam_id = ${examId}`;

  let score = 0;
  let totalPoints = 0;
  for (const q of questions) {
    totalPoints += q.points;
    const studentAnswer: string = (answers[q.id] ?? '').toString().trim();
    const correct = studentAnswer.toLowerCase() === q.answer.toLowerCase();
    if (correct) score += q.points;
  }

  try {
    await sql`
      INSERT INTO results (student_name, section_id, exam_id, score, total_points, answers, student_id)
      VALUES (${(session.fullName || session.username).trim()}, ${session.sectionId}, ${examId}, ${score}, ${totalPoints}, ${JSON.stringify(answers)}, ${session.userId})
    `;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes('uq_results_student_exam') || msg.includes('duplicate key')) {
      return NextResponse.json({ error: 'You have already taken this exam.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Submission failed. Please try again.' }, { status: 500 });
  }

  // Intentionally NO score in the response — scores are visible to admins only.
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
