import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/exam/start
 * Called by the client the moment the student answers their first question.
 * Creates the exam_attempt row (starting the server-side clock).
 * Returns { endsAt } so the client can begin the countdown.
 * Idempotent: safe to call more than once (ON CONFLICT DO NOTHING).
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'student' || !session.sectionId)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { examId } = await req.json();
  if (!examId) return NextResponse.json({ error: 'examId required' }, { status: 400 });

  // Verify this exam belongs to the student's section
  const assignment = await sql`
    SELECT exam_id FROM section_exam
    WHERE section_id = ${session.sectionId} AND exam_id = ${examId} LIMIT 1`;
  if (assignment.length === 0)
    return NextResponse.json({ error: 'Invalid exam for your section.' }, { status: 400 });

  // Fetch duration (section overrides global)
  const sectionRows = await sql`
    SELECT mock_exam_mode, exam_duration_minutes FROM sections WHERE id = ${session.sectionId} LIMIT 1`;
  const mockMode: boolean = sectionRows[0]?.mock_exam_mode ?? false;

  // Mock mode has no timer — just acknowledge
  if (mockMode) return NextResponse.json({ endsAt: null, mockMode: true });

  const settingsRows = await sql`SELECT exam_duration_minutes FROM settings WHERE id = 1 LIMIT 1`;
  const globalDuration: number = settingsRows[0]?.exam_duration_minutes ?? 65;
  const durationMinutes: number = sectionRows[0]?.exam_duration_minutes ?? globalDuration;

  // Create the attempt row (idempotent)
  await sql`
    INSERT INTO exam_attempts (student_id, exam_id, section_id)
    VALUES (${session.userId}, ${examId}, ${session.sectionId})
    ON CONFLICT (student_id, exam_id) DO NOTHING`;

  const rows = await sql`
    SELECT started_at FROM exam_attempts
    WHERE student_id = ${session.userId} AND exam_id = ${examId} LIMIT 1`;
  const endsAt = new Date(
    new Date(rows[0].started_at).getTime() + durationMinutes * 60 * 1000,
  ).toISOString();

  return NextResponse.json({ endsAt, mockMode: false });
}
