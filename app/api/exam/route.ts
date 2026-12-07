import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const EXAM_DURATION_MINUTES = 65;

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== 'student' || !session.sectionId) {
    return NextResponse.json({ error: 'You must be registered and logged in to take the exam.' }, { status: 401 });
  }

  // Check mock mode first — it affects attempt limits and score visibility.
  const settingsRows = await sql`SELECT mock_exam_mode FROM settings WHERE id = 1 LIMIT 1`;
  const mockMode: boolean = settingsRows[0]?.mock_exam_mode ?? false;

  const sections = await sql`SELECT id, name FROM sections WHERE id = ${session.sectionId} LIMIT 1`;
  if (sections.length === 0) return NextResponse.json({ error: 'Your section no longer exists. Please contact the admin.' }, { status: 404 });
  const section = sections[0];

  const assignments = await sql`SELECT exam_id FROM section_exam WHERE section_id = ${section.id} LIMIT 1`;
  if (assignments.length === 0) return NextResponse.json({ error: 'No exam has been assigned to your section yet.' }, { status: 404 });

  const exams = await sql`SELECT id, title, description FROM exams WHERE id = ${assignments[0].exam_id} LIMIT 1`;
  if (exams.length === 0) return NextResponse.json({ error: 'Exam not found.' }, { status: 404 });
  const exam = exams[0];

  // In mock mode: unlimited retakes — skip the previous-result check and clear any
  // stale attempt row so the timer resets each time.
  if (mockMode) {
    await sql`DELETE FROM exam_attempts WHERE student_id = ${session.userId} AND exam_id = ${exam.id}`;
  } else {
    // One attempt only — if a result already exists for this student + exam, block access.
    const prevResults = await sql`SELECT id FROM results WHERE student_id = ${session.userId} AND exam_id = ${exam.id} LIMIT 1`;
    if (prevResults.length > 0) {
      return NextResponse.json({ error: 'You have already taken this exam. Your submission has been recorded.' }, { status: 409 });
    }
  }

  // Start (or resume) the server-backed timer.
  await sql`
    INSERT INTO exam_attempts (student_id, exam_id, section_id)
    VALUES (${session.userId}, ${exam.id}, ${section.id})
    ON CONFLICT (student_id, exam_id) DO NOTHING
  `;
  const attemptRows = await sql`SELECT started_at FROM exam_attempts WHERE student_id = ${session.userId} AND exam_id = ${exam.id} LIMIT 1`;
  const startedAt = new Date(attemptRows[0].started_at);
  const endsAt = new Date(startedAt.getTime() + EXAM_DURATION_MINUTES * 60 * 1000);

  // If the deadline already passed, record automatic submission (non-mock only).
  if (!mockMode && Date.now() >= endsAt.getTime()) {
    const questions = await sql`SELECT id, answer, points FROM questions WHERE exam_id = ${exam.id}`;
    let totalPoints = 0;
    for (const q of questions) totalPoints += q.points;
    try {
      await sql`
        INSERT INTO results (student_name, section_id, exam_id, score, total_points, answers, student_id)
        VALUES (${(session.fullName || session.username).trim()}, ${section.id}, ${exam.id}, 0, ${totalPoints}, '{}', ${session.userId})
      `;
    } catch { /* duplicate = already recorded */ }
    return NextResponse.json({ error: 'Time is up. Your exam was submitted automatically and has been recorded.' }, { status: 409 });
  }

  const questions = await sql`
    SELECT id, question_text, question_type, choices, points, sort_order
    FROM questions WHERE exam_id = ${exam.id} ORDER BY sort_order
  `;

  const parsed = questions.map((q) => ({
    ...q,
    choices: typeof q.choices === 'string' ? JSON.parse(q.choices) : q.choices,
  }));

  // Fisher-Yates shuffle
  const shuffled = [...parsed];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return NextResponse.json({
    section: section.name,
    sectionId: section.id,
    studentName: session.fullName || session.username,
    exam,
    questions: shuffled,
    endsAt: endsAt.toISOString(),
    durationMinutes: EXAM_DURATION_MINUTES,
    mockMode,
  });
}
