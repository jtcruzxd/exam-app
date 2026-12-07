import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Also clear the attempt row so the student could retake if the admin wants to allow it.
  const deleted = await sql`
    DELETE FROM results WHERE id = ${params.id}
    RETURNING student_id, exam_id
  `;
  if (deleted.length === 0) return NextResponse.json({ error: 'Result not found.' }, { status: 404 });

  const { student_id, exam_id } = deleted[0];
  if (student_id) {
    await sql`DELETE FROM exam_attempts WHERE student_id = ${student_id} AND exam_id = ${exam_id}`;
  }

  return NextResponse.json({ ok: true });
}
