import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { createSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { fullName, username, password, sectionId } = await req.json();

    if (!fullName?.trim()) return NextResponse.json({ error: 'Full name is required.' }, { status: 400 });
    if (!username?.trim()) return NextResponse.json({ error: 'Username is required.' }, { status: 400 });
    if (!password || password.length < 6) return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
    if (!sectionId) return NextResponse.json({ error: 'Please select your section.' }, { status: 400 });

    // Section must exist
    const sections = await sql`SELECT id, name FROM sections WHERE id = ${sectionId} LIMIT 1`;
    if (sections.length === 0) return NextResponse.json({ error: 'Section not found.' }, { status: 404 });
    const section = sections[0];

    const uname = username.trim().toLowerCase();
    const existing = await sql`SELECT id FROM app_users WHERE username = ${uname} LIMIT 1`;
    if (existing.length > 0) return NextResponse.json({ error: 'Username is already taken.' }, { status: 409 });

    const passwordHash = await hashPassword(password);

    const rows = await sql`
      INSERT INTO app_users (username, password_hash, role, full_name, section_id)
      VALUES (${uname}, ${passwordHash}, 'student', ${fullName.trim()}, ${section.id})
      RETURNING id, username, full_name, section_id
    `;
    const student = rows[0];

    await createSession({
      userId: student.id,
      username: student.username,
      role: 'student',
      sectionId: student.section_id,
      fullName: student.full_name,
    });

    return NextResponse.json({ role: 'student', section: section.name }, { status: 201 });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes('unique')) return NextResponse.json({ error: 'Username is already taken.' }, { status: 409 });
    return NextResponse.json({ error: 'Registration failed. Please try again.' }, { status: 500 });
  }
}
