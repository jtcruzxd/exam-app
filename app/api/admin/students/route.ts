import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // allow_retake column may not exist yet — check before selecting it
  const retakeColCheck = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_name = 'results' AND column_name = 'allow_retake'
  `;
  const hasRetakeCol = retakeColCheck.length > 0;

  const rows = hasRetakeCol
    ? await sql`
        SELECT
          u.id,
          u.username,
          u.full_name,
          u.created_at,
          s.id   AS section_id,
          s.name AS section_name,
          r.id   AS result_id,
          r.score,
          r.total_points,
          r.submitted_at,
          r.allow_retake,
          ea.started_at         AS exam_started_at,
          ea.violations,
          ea.violation_submitted,
          e.title AS exam_title
        FROM app_users u
        LEFT JOIN sections      s  ON s.id  = u.section_id
        LEFT JOIN results       r  ON r.student_id = u.id
        LEFT JOIN exams         e  ON e.id  = r.exam_id
        LEFT JOIN exam_attempts ea ON ea.student_id = u.id
        WHERE u.role = 'student'
        ORDER BY u.created_at DESC
      `
    : await sql`
        SELECT
          u.id,
          u.username,
          u.full_name,
          u.created_at,
          s.id   AS section_id,
          s.name AS section_name,
          r.id   AS result_id,
          r.score,
          r.total_points,
          r.submitted_at,
          ea.started_at         AS exam_started_at,
          ea.violations,
          ea.violation_submitted,
          e.title AS exam_title
        FROM app_users u
        LEFT JOIN sections      s  ON s.id  = u.section_id
        LEFT JOIN results       r  ON r.student_id = u.id
        LEFT JOIN exams         e  ON e.id  = r.exam_id
        LEFT JOIN exam_attempts ea ON ea.student_id = u.id
        WHERE u.role = 'student'
        ORDER BY u.created_at DESC
      `;

  return NextResponse.json(rows);
}
