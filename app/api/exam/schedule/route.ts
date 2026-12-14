import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * GET /api/exam/schedule?sectionId=<uuid>
 * Public endpoint — returns schedule info for a section so students can
 * see when their exam window opens/closes before they log in.
 */
export async function GET(req: NextRequest) {
  const sectionId = req.nextUrl.searchParams.get('sectionId');
  if (!sectionId) return NextResponse.json({ error: 'sectionId required' }, { status: 400 });

  const rows = await sql`
    SELECT se.scheduled_open_at, se.scheduled_close_at, e.title AS exam_title
    FROM section_exam se
    JOIN exams e ON e.id = se.exam_id
    WHERE se.section_id = ${sectionId}
    LIMIT 1
  `;

  if (rows.length === 0) return NextResponse.json({ hasExam: false });

  const r = rows[0];
  const now = new Date();
  const openAt  = r.scheduled_open_at  ? new Date(r.scheduled_open_at)  : null;
  const closeAt = r.scheduled_close_at ? new Date(r.scheduled_close_at) : null;

  let windowStatus: 'open' | 'upcoming' | 'closed' | 'unscheduled' = 'unscheduled';
  if (openAt && closeAt) {
    if (now < openAt)        windowStatus = 'upcoming';
    else if (now > closeAt)  windowStatus = 'closed';
    else                     windowStatus = 'open';
  } else if (openAt) {
    windowStatus = now >= openAt ? 'open' : 'upcoming';
  }

  return NextResponse.json({
    hasExam: true,
    examTitle: r.exam_title,
    scheduledOpenAt:  r.scheduled_open_at  ?? null,
    scheduledCloseAt: r.scheduled_close_at ?? null,
    windowStatus,
    serverTime: now.toISOString(),
  });
}
