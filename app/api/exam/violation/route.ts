import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/exam/violation
 * Body: { answers? }  — the student's current answers at the moment of violation.
 *
 * Increments the violation counter.
 * When the counter reaches MAX_VIOLATIONS:
 *   - Marks violation_submitted = true on the attempt row
 *   - Persists saved_answers so the student can resume if the admin resets violations
 * Returns { violations, autoSubmit: boolean }
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'student')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Per-section mock mode — no proctoring in mock mode
  if (session.sectionId) {
    const sectionRows = await sql`SELECT mock_exam_mode FROM sections WHERE id = ${session.sectionId} LIMIT 1`;
    if (sectionRows[0]?.mock_exam_mode)
      return NextResponse.json({ violations: 0, mockMode: true });
  }

  let body: { answers?: Record<string, string> } = {};
  try { body = await req.json(); } catch { /* no body is fine */ }

  const rows = await sql`
    UPDATE exam_attempts
    SET violations = violations + 1
    WHERE student_id = ${session.userId}
    RETURNING violations, exam_id`;

  if (rows.length === 0) return NextResponse.json({ violations: 0 });

  const { violations, exam_id } = rows[0];
  const MAX_VIOLATIONS = 4;

  if (violations >= MAX_VIOLATIONS) {
    // Persist the answers the student had so far and flag this attempt
    const answersToSave = body.answers ?? {};
    await sql`
      UPDATE exam_attempts
      SET violation_submitted = true,
          saved_answers       = ${JSON.stringify(answersToSave)}
      WHERE student_id = ${session.userId} AND exam_id = ${exam_id}`;

    return NextResponse.json({ violations, autoSubmit: true });
  }

  return NextResponse.json({ violations, autoSubmit: false });
}
