import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import AdminNav from '@/components/AdminNav';
import AdminIdleGuard from '@/components/AdminIdleGuard';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session || session.role !== 'admin') redirect('/login?from=admin');

  return (
    <div className="flex min-h-screen bg-gray-50">
      <AdminNav username={session.username} />
      <main className="flex-1 overflow-auto p-4 pt-16 md:p-8 md:pt-8">
        {children}
      </main>
      {/* Auto-logout after 2 minutes of inactivity */}
      <AdminIdleGuard />
    </div>
  );
}
