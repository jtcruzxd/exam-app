import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { getSession } from '@/lib/auth';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await sql`DELETE FROM app_users WHERE id = ${params.id} AND role = 'student'`;
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { action } = body;

  const target = await sql`
    SELECT id FROM app_users WHERE id = ${params.id} AND role = 'student' LIMIT 1`;
  if (target.length === 0)
    return NextResponse.json({ error: 'Student not found.' }, { status: 404 });

  // ── Assign (or clear) a per-student exam override ────────────────────────
  if (action === 'assign-exam') {
    // Check column exists (migration may not have run)
    const col = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'app_users' AND column_name = 'override_exam_id'
    `;
    if (col.length === 0)
      return NextResponse.json({ error: 'Run the student-exam-override migration first.' }, { status: 400 });

    const examId: string | null = body.examId ?? null;
    if (examId) {
      const exists = await sql`SELECT id FROM exams WHERE id = ${examId} LIMIT 1`;
      if (exists.length === 0)
        return NextResponse.json({ error: 'Exam not found.' }, { status: 404 });
    }
    await sql`UPDATE app_users SET override_exam_id = ${examId} WHERE id = ${params.id}`;
    return NextResponse.json({ ok: true });
  }

  // ── Full reset: delete result + attempt → student starts completely fresh ──
  if (action === 'reset-attempt') {
    await sql`DELETE FROM results       WHERE student_id = ${params.id}`;
    await sql`DELETE FROM exam_attempts WHERE student_id = ${params.id}`;
    return NextResponse.json({ ok: true });
  }

  // ── Violation reset: zero violations, remove auto-submit result,
  //    but KEEP the attempt row so the timer and saved answers are preserved ──
  if (action === 'reset-violations') {
    await sql`DELETE FROM results WHERE student_id = ${params.id}`;
    await sql`
      UPDATE exam_attempts
      SET violations          = 0,
          violation_submitted = false
      WHERE student_id = ${params.id}`;
    return NextResponse.json({ ok: true });
  }

  // ── Allow retake: mark the existing result as allow_retake=true ──────────
  if (action === 'allow-retake') {
    const col = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'results' AND column_name = 'allow_retake'
    `;
    if (col.length === 0)
      return NextResponse.json({ error: 'Run the exam-schedule migration first.' }, { status: 400 });
    await sql`UPDATE results SET allow_retake = true WHERE student_id = ${params.id}`;
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
