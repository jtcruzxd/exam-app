import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import sql from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  // Require a valid host header — prevents build-time prerendering.
  const host = req.headers.get('host');
  if (!host) {
    return NextResponse.json({ site_title: 'Examination System', site_description: '', mock_exam_mode: false });
  }

  try {
    const rows = await sql`SELECT site_title, site_description, mock_exam_mode FROM settings WHERE id = 1 LIMIT 1`;
    if (rows.length === 0) return NextResponse.json({ site_title: 'Examination System', site_description: '', mock_exam_mode: false });
    return NextResponse.json(rows[0]);
  } catch {
    return NextResponse.json({ site_title: 'Examination System', site_description: '', mock_exam_mode: false });
  }
}

export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();

  // Allow toggling mock mode independently of the text fields.
  if (typeof body.mock_exam_mode === 'boolean' && !body.site_title) {
    await sql`UPDATE settings SET mock_exam_mode = ${body.mock_exam_mode} WHERE id = 1`;
    return NextResponse.json({ ok: true });
  }

  const { site_title, site_description, mock_exam_mode } = body;
  if (!site_title?.trim() || !site_description?.trim()) {
    return NextResponse.json({ error: 'Title and description are required.' }, { status: 400 });
  }

  await sql`
    UPDATE settings
    SET site_title = ${site_title.trim()},
        site_description = ${site_description.trim()},
        mock_exam_mode = ${typeof mock_exam_mode === 'boolean' ? mock_exam_mode : false}
    WHERE id = 1
  `;
  return NextResponse.json({ ok: true });
}
