import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/migrate
 * Applies all pending schema migrations idempotently.
 * Safe to run multiple times — each step is guarded with IF NOT EXISTS or column checks.
 */
export async function POST() {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const applied: string[] = [];

  try {
    // ── 1. Exam schedule columns on section_exam ──────────────────────────
    const schedCols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'section_exam'
        AND column_name IN ('scheduled_open_at', 'scheduled_close_at')
    `;
    if (schedCols.length < 2) {
      await sql`ALTER TABLE section_exam ADD COLUMN IF NOT EXISTS scheduled_open_at  timestamptz`;
      await sql`ALTER TABLE section_exam ADD COLUMN IF NOT EXISTS scheduled_close_at timestamptz`;
      applied.push('section_exam.scheduled_open_at / scheduled_close_at');
    }

    // ── 2. allow_retake on results ────────────────────────────────────────
    const retakeCol = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'results' AND column_name = 'allow_retake'
    `;
    if (retakeCol.length === 0) {
      await sql`ALTER TABLE results ADD COLUMN IF NOT EXISTS allow_retake boolean NOT NULL DEFAULT false`;
      applied.push('results.allow_retake');
    }

    // ── 3. override_exam_id on app_users ─────────────────────────────────
    const overrideCol = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'app_users' AND column_name = 'override_exam_id'
    `;
    if (overrideCol.length === 0) {
      await sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS override_exam_id uuid REFERENCES exams(id) ON DELETE SET NULL`;
      applied.push('app_users.override_exam_id');
    }

    // ── 4. essay_scores on results ────────────────────────────────────────
    const essayCol = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'results' AND column_name = 'essay_scores'
    `;
    if (essayCol.length === 0) {
      await sql`ALTER TABLE results ADD COLUMN IF NOT EXISTS essay_scores jsonb`;
      applied.push('results.essay_scores');
    }

    return NextResponse.json({
      ok: true,
      applied: applied.length > 0 ? applied : ['Nothing to do — all migrations already applied.'],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * GET /api/admin/migrate
 * Returns the current migration status without making any changes.
 */
export async function GET() {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [schedCols, retakeCol, overrideCol, essayCol] = await Promise.all([
    sql`SELECT column_name FROM information_schema.columns
        WHERE table_name = 'section_exam'
          AND column_name IN ('scheduled_open_at', 'scheduled_close_at')`,
    sql`SELECT column_name FROM information_schema.columns
        WHERE table_name = 'results' AND column_name = 'allow_retake'`,
    sql`SELECT column_name FROM information_schema.columns
        WHERE table_name = 'app_users' AND column_name = 'override_exam_id'`,
    sql`SELECT column_name FROM information_schema.columns
        WHERE table_name = 'results' AND column_name = 'essay_scores'`,
  ]);

  return NextResponse.json({
    migrations: [
      { name: 'Exam schedule (section_exam)',      applied: schedCols.length === 2 },
      { name: 'Retake flag (results)',              applied: retakeCol.length > 0 },
      { name: 'Student exam override (app_users)', applied: overrideCol.length > 0 },
      { name: 'AI essay scores (results)',          applied: essayCol.length > 0 },
    ],
  });
}
