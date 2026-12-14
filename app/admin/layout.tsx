import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import AdminNav from '@/components/AdminNav';
import AdminIdleGuard from '@/components/AdminIdleGuard';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session || session.role !== 'admin') redirect('/login?from=admin');

  return (
    <div className="min-h-screen bg-gray-50">
      <AdminNav username={session.username} />
      {/* ml-56 offsets the fixed 224px sidebar on desktop; on mobile the sidebar becomes a top bar */}
      <main className="ml-0 lg:ml-56 min-h-screen p-4 pt-16 lg:p-8">
        {children}
      </main>
      {/* Auto-logout after 2 minutes of inactivity */}
      <AdminIdleGuard />
    </div>
  );
}
