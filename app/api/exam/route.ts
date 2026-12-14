import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== 'student' || !session.sectionId)
    return NextResponse.json(
      { error: 'You must be registered and logged in to take the exam.' },
      { status: 401 },
    );

  // --- section + per-section settings ---
  const sections = await sql`
    SELECT id, name, mock_exam_mode, exam_duration_minutes
    FROM sections WHERE id = ${session.sectionId} LIMIT 1`;
  if (sections.length === 0)
    return NextResponse.json(
      { error: 'Your section no longer exists. Please contact the admin.' },
      { status: 404 },
    );
  const section = sections[0];

  // --- global default duration ---
  const settingsRows = await sql`SELECT exam_duration_minutes FROM settings WHERE id = 1 LIMIT 1`;
  const globalDuration: number = settingsRows[0]?.exam_duration_minutes ?? 65;

  // Per-section mock mode + duration (section overrides global duration if set)
  const mockMode: boolean = section.mock_exam_mode ?? false;
  const durationMinutes: number = section.exam_duration_minutes ?? globalDuration;

  // --- exam assignment ---
  // Check whether the student has a per-student exam override first.
  const overrideColCheck = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_name = 'app_users' AND column_name = 'override_exam_id'
  `;
  const hasOverrideCol = overrideColCheck.length > 0;

  let resolvedExamId: string | null = null;

  if (hasOverrideCol) {
    const overrideRow = await sql`
      SELECT override_exam_id FROM app_users WHERE id = ${session.userId} LIMIT 1`;
    resolvedExamId = overrideRow[0]?.override_exam_id ?? null;
  }

  // Guard: schedule columns may not exist yet if the migration hasn't run.
  const seColCheck = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_name = 'section_exam'
      AND column_name IN ('scheduled_open_at', 'scheduled_close_at')
  `;
  const hasScheduleCols = seColCheck.length === 2;

  // If no per-student override, fall back to the section assignment (with schedule check)
  if (!resolvedExamId) {
    const assignments = hasScheduleCols
      ? await sql`SELECT exam_id, scheduled_open_at, scheduled_close_at FROM section_exam WHERE section_id = ${section.id} LIMIT 1`
      : await sql`SELECT exam_id FROM section_exam WHERE section_id = ${section.id} LIMIT 1`;

    if (assignments.length === 0)
      return NextResponse.json(
        { error: 'No exam has been assigned to your section yet.' },
        { status: 404 },
      );

    const assignment = assignments[0];

    // Schedule enforcement only applies to section-level assignments
    if (hasScheduleCols) {
      const now = new Date();
      const openAt  = assignment.scheduled_open_at  ? new Date(assignment.scheduled_open_at)  : null;
      const closeAt = assignment.scheduled_close_at ? new Date(assignment.scheduled_close_at) : null;

      if (openAt && now < openAt) {
        return NextResponse.json(
          {
            error: 'The exam has not opened yet.',
            scheduledOpenAt: assignment.scheduled_open_at,
            scheduledCloseAt: assignment.scheduled_close_at ?? null,
            windowStatus: 'upcoming',
            serverTime: now.toISOString(),
          },
          { status: 403 },
        );
      }
      if (closeAt && now > closeAt) {
        return NextResponse.json(
          {
            error: 'The exam window has closed.',
            scheduledOpenAt: assignment.scheduled_open_at ?? null,
            scheduledCloseAt: assignment.scheduled_close_at,
            windowStatus: 'closed',
            serverTime: now.toISOString(),
          },
          { status: 403 },
        );
      }
    }

    resolvedExamId = assignment.exam_id;
  }

  const exams = await sql`
    SELECT id, title, description FROM exams WHERE id = ${resolvedExamId} LIMIT 1`;
  if (exams.length === 0)
    return NextResponse.json({ error: 'Exam not found.' }, { status: 404 });
  const exam = exams[0];

  // --- attempt / retake logic ---
  if (mockMode) {
    // Mock mode: clear any stale attempt so timer restarts on /start
    await sql`DELETE FROM exam_attempts WHERE student_id = ${session.userId} AND exam_id = ${exam.id}`;
  } else {
    // Check whether allow_retake column exists yet
    const retakeColCheck = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'results' AND column_name = 'allow_retake'
    `;
    const hasRetakeCol = retakeColCheck.length > 0;

    const prev = hasRetakeCol
      ? await sql`SELECT id, allow_retake FROM results WHERE student_id = ${session.userId} AND exam_id = ${exam.id} LIMIT 1`
      : await sql`SELECT id FROM results WHERE student_id = ${session.userId} AND exam_id = ${exam.id} LIMIT 1`;

    if (prev.length > 0) {
      if (hasRetakeCol && prev[0].allow_retake) {
        // Admin granted a retake — clear old result and attempt so the student starts fresh
        await sql`DELETE FROM results       WHERE student_id = ${session.userId} AND exam_id = ${exam.id}`;
        await sql`DELETE FROM exam_attempts WHERE student_id = ${session.userId} AND exam_id = ${exam.id}`;
      } else {
        return NextResponse.json(
          { error: 'You have already taken this exam. Your submission has been recorded.' },
          { status: 409 },
        );
      }
    }
  }

  // Check if the student already has an in-progress attempt (page refresh after first answer,
  // or resuming after a violation reset)
  const existing = await sql`
    SELECT started_at, violation_submitted, saved_answers FROM exam_attempts
    WHERE student_id = ${session.userId} AND exam_id = ${exam.id} LIMIT 1`;

  let endsAt: string | null = null;
  let savedAnswers: Record<string, string> = {};

  if (existing.length > 0 && !mockMode) {
    const attempt = existing[0];
    // Restore previously saved answers so the student resumes where they left off
    savedAnswers = typeof attempt.saved_answers === 'string'
      ? JSON.parse(attempt.saved_answers)
      : (attempt.saved_answers ?? {});

    const startedAt = new Date(attempt.started_at);
    const end = new Date(startedAt.getTime() + durationMinutes * 60 * 1000);

    // If the deadline already passed while they were away, auto-submit
    if (Date.now() >= end.getTime()) {
      const qs = await sql`SELECT id, answer, points FROM questions WHERE exam_id = ${exam.id}`;
      let totalPoints = 0;
      for (const q of qs) totalPoints += q.points;
      try {
        await sql`
          INSERT INTO results (student_name, section_id, exam_id, score, total_points, answers, student_id)
          VALUES (
            ${(session.fullName || session.username).trim()},
            ${section.id}, ${exam.id}, 0, ${totalPoints}, '{}', ${session.userId}
          )`;
      } catch { /* duplicate = already recorded */ }
      return NextResponse.json(
        { error: 'Time is up. Your exam was submitted automatically and has been recorded.' },
        { status: 409 },
      );
    }
    endsAt = end.toISOString();
  }

  // --- questions (answers never sent) ---
  const questions = await sql`
    SELECT id, question_text, question_type, choices, points, sort_order
    FROM questions WHERE exam_id = ${exam.id} ORDER BY sort_order`;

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
    endsAt,
    durationMinutes,
    mockMode,
    savedAnswers, // non-empty when resuming after violation reset
  });
}
