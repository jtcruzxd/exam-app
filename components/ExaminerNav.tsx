'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

export default function ExaminerNav({ username, role }: { username: string; role: string }) {
  const pathname = usePathname();
  const router   = useRouter();
  const [open, setOpen]       = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    function check() {
      setIsMobile(window.innerWidth < 1024 || window.innerHeight < 500);
    }
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
  }

  const NavLinks = ({ onClick }: { onClick?: () => void }) => (
    <>
      <nav className="flex-1 px-3 py-4 space-y-0.5">
        <Link
          href="/examiner"
          onClick={onClick}
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
            pathname === '/examiner'
              ? 'bg-blue-600 text-white'
              : 'text-gray-300 hover:bg-gray-800 hover:text-white'
          }`}
        >
          <span>📊</span> Results
        </Link>
        {role === 'admin' && (
          <Link
            href="/admin"
            onClick={onClick}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-blue-400 hover:bg-gray-800 hover:text-blue-300 transition-colors"
          >
            <span>🔀</span> Switch to Admin
          </Link>
        )}
      </nav>
      <div className="px-3 py-4 border-t border-gray-700">
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-300 hover:bg-gray-800 hover:text-white transition-colors"
        >
          <span>🚪</span> Sign Out
        </button>
      </div>
    </>
  );

  // ── Desktop sidebar ──────────────────────────────────────
  if (!isMobile) {
    return (
      <aside className="w-56 flex-shrink-0 bg-gray-900 min-h-screen flex flex-col">
        <div className="px-5 py-5 border-b border-gray-700">
          <div className="text-white font-bold text-base">Examiner Portal</div>
          <div className="text-gray-400 text-xs mt-0.5 truncate">{username}</div>
        </div>
        <NavLinks />
      </aside>
    );
  }

  // ── Mobile: top bar + slide-in drawer ───────────────────
  return (
    <>
      {/* Fixed top bar */}
      <div className="fixed top-0 left-0 right-0 z-40 bg-gray-900 flex items-center justify-between px-4 h-14 shadow-lg">
        <div>
          <div className="text-white font-bold text-sm leading-tight">Examiner Portal</div>
          <div className="text-gray-400 text-xs truncate max-w-[200px]">{username}</div>
        </div>
        <button
          onClick={() => setOpen(v => !v)}
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="text-gray-300 hover:text-white p-2 rounded-lg hover:bg-gray-800 transition-colors"
        >
          {open ? (
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          )}
        </button>
      </div>

      {/* Backdrop */}
      {open && (
        <div className="fixed inset-0 z-30 bg-black/50" onClick={() => setOpen(false)} />
      )}

      {/* Slide-in drawer */}
      <div
        className="fixed top-14 left-0 bottom-0 z-30 w-56 bg-gray-900 flex flex-col shadow-xl transition-transform duration-250 ease-in-out"
        style={{ transform: open ? 'translateX(0)' : 'translateX(-100%)' }}
      >
        <NavLinks onClick={() => setOpen(false)} />
      </div>
    </>
  );
}
