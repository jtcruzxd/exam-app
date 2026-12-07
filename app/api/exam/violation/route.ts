import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/exam/violation
 * Increments the violation counter for the student's current exam attempt.
 * Returns { violations } — the new total.
 * No-ops gracefully if no active attempt exists.
 * Mock mode: violations are ignored (no proctoring).
 */
export async function POST() {
  const session = await getSession();
  if (!session || session.role !== 'student') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Check mock mode — no proctoring in mock mode.
  const settings = await sql`SELECT mock_exam_mode FROM settings WHERE id = 1 LIMIT 1`;
  if (settings[0]?.mock_exam_mode) {
    return NextResponse.json({ violations: 0, mockMode: true });
  }

  const rows = await sql`
    UPDATE exam_attempts
    SET violations = violations + 1
    WHERE student_id = ${session.userId}
    RETURNING violations
  `;

  if (rows.length === 0) return NextResponse.json({ violations: 0 });
  return NextResponse.json({ violations: rows[0].violations });
}
