import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import AdminNav from '@/components/AdminNav';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session || session.role !== 'admin') redirect('/login?from=admin');

  return (
    <div className="flex min-h-screen bg-gray-50">
      <AdminNav username={session.username} />
      {/* pt-14 on mobile to clear the fixed top bar; md:p-8 restores normal desktop padding */}
      <main className="flex-1 overflow-auto pt-16 px-4 pb-8 md:pt-8 md:px-8">
        {children}
      </main>
    </div>
  );
}
