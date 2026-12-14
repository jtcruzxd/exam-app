import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { sectionId, examId, scheduledOpenAt, scheduledCloseAt } = await req.json();
  if (!sectionId) return NextResponse.json({ error: 'sectionId required' }, { status: 400 });

  await sql`DELETE FROM section_exam WHERE section_id = ${sectionId}`;
  if (examId) {
    const openAt  = scheduledOpenAt  ? new Date(scheduledOpenAt)  : null;
    const closeAt = scheduledCloseAt ? new Date(scheduledCloseAt) : null;
    if (openAt && closeAt && closeAt <= openAt) {
      return NextResponse.json({ error: 'Close time must be after open time.' }, { status: 400 });
    }
    await sql`
      INSERT INTO section_exam (section_id, exam_id, scheduled_open_at, scheduled_close_at)
      VALUES (${sectionId}, ${examId}, ${openAt}, ${closeAt})
    `;
  }
  return NextResponse.json({ ok: true });
}

// PATCH: update only the schedule for an existing assignment
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { sectionId, scheduledOpenAt, scheduledCloseAt } = await req.json();
  if (!sectionId) return NextResponse.json({ error: 'sectionId required' }, { status: 400 });

  const openAt  = scheduledOpenAt  ? new Date(scheduledOpenAt)  : null;
  const closeAt = scheduledCloseAt ? new Date(scheduledCloseAt) : null;
  if (openAt && closeAt && closeAt <= openAt) {
    return NextResponse.json({ error: 'Close time must be after open time.' }, { status: 400 });
  }

  await sql`
    UPDATE section_exam
    SET scheduled_open_at  = ${openAt},
        scheduled_close_at = ${closeAt}
    WHERE section_id = ${sectionId}
  `;
  return NextResponse.json({ ok: true });
}
