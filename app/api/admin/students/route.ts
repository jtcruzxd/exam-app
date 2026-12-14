import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Check which optional columns exist (migrations may not have run yet)
  const colCheck = await sql`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE (table_name = 'results'   AND column_name = 'allow_retake')
       OR (table_name = 'app_users' AND column_name = 'override_exam_id')
  `;
  const hasRetakeCol   = colCheck.some((r) => r.table_name === 'results'   && r.column_name === 'allow_retake');
  const hasOverrideCol = colCheck.some((r) => r.table_name === 'app_users' && r.column_name === 'override_exam_id');

  const rows = await sql`
    SELECT
      u.id,
      u.username,
      u.full_name,
      u.created_at,
      s.id   AS section_id,
      s.name AS section_name,
      ${hasOverrideCol ? sql`u.override_exam_id, oe.title AS override_exam_title,` : sql`NULL::uuid AS override_exam_id, NULL::text AS override_exam_title,`}
      r.id   AS result_id,
      r.score,
      r.total_points,
      r.submitted_at,
      ${hasRetakeCol ? sql`r.allow_retake,` : sql`NULL::boolean AS allow_retake,`}
      ea.started_at         AS exam_started_at,
      ea.violations,
      ea.violation_submitted,
      e.title AS exam_title
    FROM app_users u
    LEFT JOIN sections      s  ON s.id  = u.section_id
    ${hasOverrideCol ? sql`LEFT JOIN exams oe ON oe.id = u.override_exam_id` : sql``}
    LEFT JOIN results       r  ON r.student_id = u.id
    LEFT JOIN exams         e  ON e.id  = r.exam_id
    LEFT JOIN exam_attempts ea ON ea.student_id = u.id
    WHERE u.role = 'student'
    ORDER BY u.created_at DESC
  `;

  return NextResponse.json(rows);
}
