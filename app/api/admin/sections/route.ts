import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rows = await sql`
    SELECT s.id, s.name, s.mock_exam_mode, s.exam_duration_minutes,
           se.exam_id,
           e.title              AS exam_title,
           se.scheduled_open_at,
           se.scheduled_close_at
    FROM sections s
    LEFT JOIN section_exam se ON se.section_id = s.id
    LEFT JOIN exams e ON e.id = se.exam_id
    ORDER BY s.name
  `;

  return NextResponse.json(rows.map((r) => ({
    id: r.id,
    name: r.name,
    mock_exam_mode: r.mock_exam_mode,
    exam_duration_minutes: r.exam_duration_minutes,
    assigned_exam: r.exam_id
      ? { exam_id: r.exam_id, exams: { id: r.exam_id, title: r.exam_title } }
      : null,
    scheduled_open_at:  r.scheduled_open_at  ?? null,
    scheduled_close_at: r.scheduled_close_at ?? null,
  })));
}
