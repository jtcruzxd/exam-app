import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== 'student' || !session.sectionId) {
    return NextResponse.json({ error: 'You must be registered and logged in to take the exam.' }, { status: 401 });
  }

  const sections = await sql`SELECT id, name FROM sections WHERE id = ${session.sectionId} LIMIT 1`;
  if (sections.length === 0) return NextResponse.json({ error: 'Your section no longer exists. Please contact the admin.' }, { status: 404 });
  const section = sections[0];

  const assignments = await sql`SELECT exam_id FROM section_exam WHERE section_id = ${section.id} LIMIT 1`;
  if (assignments.length === 0) return NextResponse.json({ error: 'No exam has been assigned to your section yet.' }, { status: 404 });

  const exams = await sql`SELECT id, title, description FROM exams WHERE id = ${assignments[0].exam_id} LIMIT 1`;
  if (exams.length === 0) return NextResponse.json({ error: 'Exam not found.' }, { status: 404 });
  const exam = exams[0];

  // One attempt only — if a result already exists for this student + exam, block access.
  const attempts = await sql`SELECT id FROM results WHERE student_id = ${session.userId} AND exam_id = ${exam.id} LIMIT 1`;
  if (attempts.length > 0) {
    return NextResponse.json({ error: 'You have already taken this exam. Your submission has been recorded.' }, { status: 409 });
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
  });
}
