import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Guard: only delete student accounts, never admin/examiner.
  await sql`DELETE FROM app_users WHERE id = ${params.id} AND role = 'student'`;
  return NextResponse.json({ ok: true });
}

/**
 * PATCH /api/admin/students/:id
 * Body: { action: 'reset-attempt' }
 *
 * Clears the student's result and exam_attempt row so they can retake the exam.
 * Also resets the violations counter.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { action } = await req.json();
  if (action !== 'reset-attempt') return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });

  // Verify the target is a student.
  const target = await sql`SELECT id FROM app_users WHERE id = ${params.id} AND role = 'student' LIMIT 1`;
  if (target.length === 0) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });

  // Delete result(s) for this student.
  await sql`DELETE FROM results WHERE student_id = ${params.id}`;

  // Delete attempt row (resets timer + violations).
  await sql`DELETE FROM exam_attempts WHERE student_id = ${params.id}`;

  return NextResponse.json({ ok: true });
}
