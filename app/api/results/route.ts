import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';
import { isCorrect, resolveAnswer } from '@/lib/grade';
import { gradeEssay } from '@/lib/ai-grade';

export const dynamic = 'force-dynamic';

const SUBMIT_GRACE_SECONDS = 60;

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'student' || !session.sectionId)
    return NextResponse.json({ error: 'You must be logged in as a student to submit an exam.' }, { status: 401 });

  const { examId, answers } = await req.json();
  if (!examId || !answers)
    return NextResponse.json({ error: 'Missing required fields.' }, { status: 400 });

  // Per-section mock mode
  const sectionRows = await sql`
    SELECT mock_exam_mode, exam_duration_minutes FROM sections WHERE id = ${session.sectionId} LIMIT 1`;
  const mockMode: boolean = sectionRows[0]?.mock_exam_mode ?? false;

  // Global duration fallback
  const settingsRows = await sql`SELECT exam_duration_minutes FROM settings WHERE id = 1 LIMIT 1`;
  const globalDuration: number = settingsRows[0]?.exam_duration_minutes ?? 65;
  const durationMinutes: number = sectionRows[0]?.exam_duration_minutes ?? globalDuration;

  // Exam must be assigned to this section
  const assignment = await sql`
    SELECT exam_id FROM section_exam WHERE section_id = ${session.sectionId} AND exam_id = ${examId} LIMIT 1`;
  if (assignment.length === 0)
    return NextResponse.json({ error: 'Invalid exam for your section.' }, { status: 400 });

  if (!mockMode) {
    const attempts = await sql`
      SELECT id FROM results WHERE student_id = ${session.userId} AND exam_id = ${examId} LIMIT 1`;
    if (attempts.length > 0)
      return NextResponse.json({ error: 'You have already taken this exam.' }, { status: 409 });
  }

  // Deadline enforcement (normal mode only; mock has no timer)
  let effectiveAnswers = answers;
  let timeExpired = false;

  if (!mockMode) {
    const attemptRows = await sql`
      SELECT started_at FROM exam_attempts
      WHERE student_id = ${session.userId} AND exam_id = ${examId} LIMIT 1`;

    if (attemptRows.length > 0) {
      const deadline = new Date(
        new Date(attemptRows[0].started_at).getTime() +
          durationMinutes * 60 * 1000 +
          SUBMIT_GRACE_SECONDS * 1000,
      );
      if (Date.now() > deadline.getTime()) {
        effectiveAnswers = {};
        timeExpired = true;
      }
    }
    // If no attempt row yet (student somehow submitted without answering anything),
    // just accept the empty submission — no deadline to enforce.
  }

  const questions = await sql`
    SELECT id, question_text, question_type, choices, answer, points
    FROM questions WHERE exam_id = ${examId}`;

  let score = 0;
  let totalPoints = 0;
  const essayScores: Record<string, { score: number; maxPoints: number; rationale: string; aiGraded: boolean }> = {};

  // Grade essay (sa) questions with AI in parallel, others synchronously
  const gradingTasks = questions.map(async (q) => {
    const parsedChoices = typeof q.choices === 'string' ? JSON.parse(q.choices) : q.choices;
    const studentAns: string = (effectiveAnswers[q.id] ?? '').toString().trim();

    if (q.question_type === 'sa') {
      const result = await gradeEssay(q.question_text, studentAns, q.answer, q.points);
      essayScores[q.id] = result;
      return {
        questionId: q.id,
        questionText: q.question_text,
        questionType: q.question_type,
        correct: result.score === q.points,
        correctAnswer: q.answer,
        studentAnswer: studentAns,
        points: q.points,
        earned: result.score,
        aiGraded: result.aiGraded,
        rationale: result.rationale,
        parsedChoices,
        rawPoints: q.points,
      };
    } else {
      const correct = isCorrect(studentAns, q.answer, parsedChoices);
      return {
        questionId: q.id,
        questionText: q.question_text,
        questionType: q.question_type,
        correct,
        correctAnswer: resolveAnswer(q.answer, parsedChoices),
        studentAnswer: studentAns,
        points: q.points,
        earned: correct ? q.points : 0,
        aiGraded: false,
        rationale: null,
        parsedChoices,
        rawPoints: q.points,
      };
    }
  });

  const gradedItems = await Promise.all(gradingTasks);

  const breakdown = gradedItems.map((item) => {
    totalPoints += item.rawPoints;
    score += item.earned;
    return {
      questionId: item.questionId,
      questionText: item.questionText,
      correct: item.correct,
      correctAnswer: item.correctAnswer,
      studentAnswer: item.studentAnswer,
      points: item.points,
      earned: item.earned,
      aiGraded: item.aiGraded,
      rationale: item.rationale,
    };
  });

  if (mockMode) {
    await sql`DELETE FROM results WHERE student_id = ${session.userId} AND exam_id = ${examId}`;
  }

  // Check if essay_scores column exists
  const essayColCheck = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_name = 'results' AND column_name = 'essay_scores'
  `;
  const hasEssayCol = essayColCheck.length > 0;

  try {
    if (hasEssayCol && Object.keys(essayScores).length > 0) {
      await sql`
        INSERT INTO results (student_name, section_id, exam_id, score, total_points, answers, student_id, essay_scores)
        VALUES (
          ${(session.fullName || session.username).trim()},
          ${session.sectionId}, ${examId}, ${score}, ${totalPoints},
          ${JSON.stringify(effectiveAnswers)}, ${session.userId},
          ${JSON.stringify(essayScores)}
        )`;
    } else {
      await sql`
        INSERT INTO results (student_name, section_id, exam_id, score, total_points, answers, student_id)
        VALUES (
          ${(session.fullName || session.username).trim()},
          ${session.sectionId}, ${examId}, ${score}, ${totalPoints},
          ${JSON.stringify(effectiveAnswers)}, ${session.userId}
        )`;
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes('uq_results_student_exam') || msg.includes('duplicate key'))
      return NextResponse.json({ error: 'You have already taken this exam.' }, { status: 409 });
    return NextResponse.json({ error: 'Submission failed. Please try again.' }, { status: 500 });
  }

  if (mockMode) {
    // Clear attempt so timer resets on next retake
    await sql`DELETE FROM exam_attempts WHERE student_id = ${session.userId} AND exam_id = ${examId}`;
    return NextResponse.json({ ok: true, mockMode: true, score, totalPoints, breakdown });
  }

  return NextResponse.json({ ok: true, ...(timeExpired ? { expired: true } : {}) });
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
