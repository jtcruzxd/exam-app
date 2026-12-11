import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';
import { isCorrect, resolveAnswer } from '@/lib/grade';

export const dynamic = 'force-dynamic';

/** GET /api/results/:id — full result with student answers + correct answers (admin or examiner) */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || (session.role !== 'admin' && session.role !== 'examiner'))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rows = await sql`
    SELECT
      r.id, r.student_name, r.score, r.total_points, r.submitted_at, r.answers,
      r.section_id,
      s.name  AS section_name,
      e.id    AS exam_id,
      e.title AS exam_title
    FROM results r
    JOIN sections s ON s.id = r.section_id
    JOIN exams    e ON e.id = r.exam_id
    WHERE r.id = ${params.id}
    LIMIT 1
  `;
  if (rows.length === 0) return NextResponse.json({ error: 'Result not found.' }, { status: 404 });
  const result = rows[0];

  // Examiners can only view results for their assigned sections
  if (session.role === 'examiner') {
    const allowed = await sql`
      SELECT section_id FROM examiner_sections
      WHERE user_id = ${session.userId} AND section_id = ${result.section_id} LIMIT 1`;
    if (allowed.length === 0)
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const questions = await sql`
    SELECT id, question_text, question_type, choices, answer, points, sort_order
    FROM questions WHERE exam_id = ${result.exam_id} ORDER BY sort_order
  `;

  const answers: Record<string, string> =
    typeof result.answers === 'string' ? JSON.parse(result.answers) : result.answers ?? {};

  const breakdown = questions.map((q, idx) => {
    const parsedChoices = typeof q.choices === 'string' ? JSON.parse(q.choices) : q.choices;
    const studentAnswer = (answers[q.id] ?? '').toString().trim();
    const resolvedCorrect = resolveAnswer(q.answer, parsedChoices);
    const correct = isCorrect(studentAnswer, q.answer, parsedChoices);
    return {
      number: idx + 1,
      questionId: q.id,
      questionText: q.question_text,
      questionType: q.question_type,
      choices: parsedChoices,
      correctAnswer: resolvedCorrect,
      studentAnswer,
      correct,
      points: q.points,
      earned: correct ? q.points : 0,
    };
  });

  return NextResponse.json({
    id: result.id,
    studentName: result.student_name,
    sectionName: result.section_name,
    examTitle: result.exam_title,
    score: result.score,
    totalPoints: result.total_points,
    submittedAt: result.submitted_at,
    breakdown,
  });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Also clear the attempt row so the student could retake if the admin wants to allow it.
  const deleted = await sql`
    DELETE FROM results WHERE id = ${params.id}
    RETURNING student_id, exam_id
  `;
  if (deleted.length === 0) return NextResponse.json({ error: 'Result not found.' }, { status: 404 });

  const { student_id, exam_id } = deleted[0];
  if (student_id) {
    await sql`DELETE FROM exam_attempts WHERE student_id = ${student_id} AND exam_id = ${exam_id}`;
  }

  return NextResponse.json({ ok: true });
}
