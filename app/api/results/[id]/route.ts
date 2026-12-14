import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';
import { isCorrect, resolveAnswer } from '@/lib/grade';

export const dynamic = 'force-dynamic';

/** GET /api/results/:id — full result with breakdown including AI essay scores */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || (session.role !== 'admin' && session.role !== 'examiner'))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Check if essay_scores column exists
  const essayColCheck = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_name = 'results' AND column_name = 'essay_scores'
  `;
  const hasEssayCol = essayColCheck.length > 0;

  const rows = hasEssayCol
    ? await sql`
        SELECT r.id, r.student_name, r.score, r.total_points, r.submitted_at,
               r.answers, r.essay_scores, r.section_id,
               s.name AS section_name, e.id AS exam_id, e.title AS exam_title
        FROM results r
        JOIN sections s ON s.id = r.section_id
        JOIN exams    e ON e.id = r.exam_id
        WHERE r.id = ${params.id} LIMIT 1
      `
    : await sql`
        SELECT r.id, r.student_name, r.score, r.total_points, r.submitted_at,
               r.answers, r.section_id,
               s.name AS section_name, e.id AS exam_id, e.title AS exam_title
        FROM results r
        JOIN sections s ON s.id = r.section_id
        JOIN exams    e ON e.id = r.exam_id
        WHERE r.id = ${params.id} LIMIT 1
      `;

  if (rows.length === 0) return NextResponse.json({ error: 'Result not found.' }, { status: 404 });
  const result = rows[0];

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

  const essayScores: Record<string, { score: number; maxPoints: number; rationale: string; aiGraded: boolean }> =
    hasEssayCol && result.essay_scores
      ? (typeof result.essay_scores === 'string' ? JSON.parse(result.essay_scores) : result.essay_scores)
      : {};

  const breakdown = questions.map((q, idx) => {
    const parsedChoices = typeof q.choices === 'string' ? JSON.parse(q.choices) : q.choices;
    const studentAnswer = (answers[q.id] ?? '').toString().trim();
    const resolvedCorrect = resolveAnswer(q.answer, parsedChoices);

    if (q.question_type === 'sa') {
      const es = essayScores[q.id];
      const earned = es ? es.score : (isCorrect(studentAnswer, q.answer, parsedChoices) ? q.points : 0);
      return {
        number: idx + 1,
        questionId: q.id,
        questionText: q.question_text,
        questionType: q.question_type,
        choices: parsedChoices,
        correctAnswer: resolvedCorrect,
        studentAnswer,
        correct: earned === q.points,
        points: q.points,
        earned,
        aiGraded: es?.aiGraded ?? false,
        rationale: es?.rationale ?? null,
      };
    }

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
      aiGraded: false,
      rationale: null,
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

/**
 * PATCH /api/results/:id
 * Admin or examiner overrides the score for a specific essay question.
 * Examiners can only update results for their assigned sections.
 * Body: { questionId: string, score: number }
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || (session.role !== 'admin' && session.role !== 'examiner'))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { questionId, score: newScore } = await req.json();
  if (!questionId || newScore === undefined)
    return NextResponse.json({ error: 'questionId and score are required.' }, { status: 400 });

  // For examiners: verify the result belongs to one of their sections
  if (session.role === 'examiner') {
    const sectionCheck = await sql`
      SELECT r.id FROM results r
      JOIN examiner_sections es ON es.section_id = r.section_id
      WHERE r.id = ${params.id} AND es.user_id = ${session.userId}
      LIMIT 1
    `;
    if (sectionCheck.length === 0)
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // Fetch current result
  const rows = await sql`
    SELECT r.id, r.score, r.total_points, r.answers, r.essay_scores,
           q.points AS q_points, q.answer AS q_answer, q.choices AS q_choices
    FROM results r
    JOIN questions q ON q.id = ${questionId}
    WHERE r.id = ${params.id}
    LIMIT 1
  `;
  if (rows.length === 0) return NextResponse.json({ error: 'Result not found.' }, { status: 404 });
  const result = rows[0];

  const maxPoints = result.q_points;
  const clampedScore = Math.min(maxPoints, Math.max(0, Math.round(Number(newScore))));

  // Update essay_scores
  const current: Record<string, { score: number; maxPoints: number; rationale: string; aiGraded: boolean }> =
    result.essay_scores
      ? (typeof result.essay_scores === 'string' ? JSON.parse(result.essay_scores) : result.essay_scores)
      : {};

  const prev = current[questionId];
  const oldEarned = prev?.score ?? 0;
  current[questionId] = {
    score: clampedScore,
    maxPoints,
    rationale: `Manually set to ${clampedScore}/${maxPoints} by admin.`,
    aiGraded: false,
  };

  // Recalculate total score
  const scoreDiff = clampedScore - oldEarned;
  const newTotal = Math.min(result.total_points, Math.max(0, result.score + scoreDiff));

  await sql`
    UPDATE results
    SET essay_scores = ${JSON.stringify(current)},
        score        = ${newTotal}
    WHERE id = ${params.id}
  `;

  return NextResponse.json({ ok: true, newScore: clampedScore, newTotal });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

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
