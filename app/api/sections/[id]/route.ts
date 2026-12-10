import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  await sql`DELETE FROM sections WHERE id = ${params.id}`;
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();

  // Name rename
  if (body.name !== undefined) {
    if (!body.name?.trim())
      return NextResponse.json({ error: 'Name is required.' }, { status: 400 });
    const rows = await sql`
      UPDATE sections SET name = ${body.name.trim().toUpperCase()}
      WHERE id = ${params.id} RETURNING id, name`;
    return NextResponse.json(rows[0]);
  }

  // Per-section settings update
  const updates: string[] = [];
  if (typeof body.mock_exam_mode === 'boolean') {
    await sql`UPDATE sections SET mock_exam_mode = ${body.mock_exam_mode} WHERE id = ${params.id}`;
    updates.push('mock_exam_mode');
  }
  if (body.exam_duration_minutes !== undefined) {
    const dur = body.exam_duration_minutes === null ? null : Number(body.exam_duration_minutes);
    if (dur !== null && (!Number.isInteger(dur) || dur < 1 || dur > 480))
      return NextResponse.json({ error: 'Duration must be 1–480 minutes.' }, { status: 400 });
    await sql`UPDATE sections SET exam_duration_minutes = ${dur} WHERE id = ${params.id}`;
    updates.push('exam_duration_minutes');
  }

  if (updates.length === 0)
    return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });

  return NextResponse.json({ ok: true });
}
