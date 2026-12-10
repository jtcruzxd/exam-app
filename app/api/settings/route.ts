import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import sql from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DEFAULTS = {
  site_title: 'Examination System',
  site_description: '',
  exam_duration_minutes: 65,
};

export async function GET(req: NextRequest) {
  const host = req.headers.get('host');
  if (!host) return NextResponse.json(DEFAULTS);
  try {
    const rows = await sql`
      SELECT site_title, site_description, exam_duration_minutes
      FROM settings WHERE id = 1 LIMIT 1`;
    if (rows.length === 0) return NextResponse.json(DEFAULTS);
    return NextResponse.json(rows[0]);
  } catch {
    return NextResponse.json(DEFAULTS);
  }
}

export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { site_title, site_description, exam_duration_minutes } = body;

  if (!site_title?.trim() || !site_description?.trim())
    return NextResponse.json({ error: 'Title and description are required.' }, { status: 400 });

  const duration = Number(exam_duration_minutes);
  if (!Number.isInteger(duration) || duration < 1 || duration > 480)
    return NextResponse.json({ error: 'Duration must be between 1 and 480 minutes.' }, { status: 400 });

  await sql`
    UPDATE settings
    SET site_title            = ${site_title.trim()},
        site_description      = ${site_description.trim()},
        exam_duration_minutes = ${duration}
    WHERE id = 1`;
  return NextResponse.json({ ok: true });
}
