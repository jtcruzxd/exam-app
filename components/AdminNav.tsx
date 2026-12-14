'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

function SystemClock() {
  const [time, setTime] = useState('');
  const [date, setDate] = useState('');

  useEffect(() => {
    function tick() {
      const now = new Date();
      setTime(now.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setDate(now.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }));
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  if (!time) return null;
  return (
    <div className="px-5 py-3 border-b border-gray-700 text-center">
      <div className="text-white font-mono text-lg font-bold tabular-nums">{time}</div>
      <div className="text-gray-400 text-xs mt-0.5">{date}</div>
    </div>
  );
}

const navItems = [
  { href: '/admin',          label: 'Dashboard', icon: '🏠' },
  { href: '/admin/sections', label: 'Sections',  icon: '📂' },
  { href: '/admin/exams',    label: 'Exams',     icon: '📝' },
  { href: '/admin/results',  label: 'Results',   icon: '📊' },
  { href: '/admin/users',    label: 'Users',     icon: '👥' },
  { href: '/admin/settings', label: 'Settings',  icon: '⚙️' },
];

export default function AdminNav({ username }: { username: string }) {
  const pathname = usePathname();
  const router   = useRouter();
  const [open, setOpen]       = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // Detect mobile after hydration so SSR doesn't mismatch.
  // Covers portrait AND landscape on phones: treat as mobile when
  // width < 1024px OR (width < 1024px and height < 600px for landscape phones).
  useEffect(() => {
    function check() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Mobile/tablet portrait: width under 1024
      // Landscape phone: width under 1024 or height under 500 (phone on its side)
      setIsMobile(w < 1024 || h < 500);
    }
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Close drawer when navigating
  useEffect(() => { setOpen(false); }, [pathname]);

  // Lock body scroll while drawer is open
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
        {navItems.map((item) => {
          const active =
            item.href === '/admin'
              ? pathname === '/admin'
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClick}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-300 hover:bg-gray-800 hover:text-white'
              }`}
            >
              <span>{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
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

  // ── Desktop sidebar ───────────────────────────────────────
  if (!isMobile) {
    return (
      <aside className="fixed top-0 left-0 h-screen w-56 bg-gray-900 flex flex-col z-30 overflow-y-auto">
        <div className="px-5 py-5 border-b border-gray-700 flex-shrink-0">
          <div className="text-white font-bold text-base leading-tight">Exam Admin</div>
          <div className="text-gray-400 text-xs mt-0.5 truncate">{username}</div>
        </div>
        <SystemClock />
        <NavLinks />
      </aside>
    );
  }

  // ── Mobile: top bar + slide-in drawer ─────────────────────
  return (
    <>
      {/* Fixed top bar */}
      <div className="fixed top-0 left-0 right-0 z-40 bg-gray-900 flex items-center justify-between px-4 h-14 shadow-lg">
        <div>
          <div className="text-white font-bold text-sm leading-tight">Exam Admin</div>
          <div className="text-gray-400 text-xs truncate max-w-[200px]">{username}</div>
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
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
        <div
          className="fixed inset-0 z-30 bg-black/50"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Slide-in drawer */}
      <div
        className="fixed top-14 left-0 bottom-0 z-30 w-56 bg-gray-900 flex flex-col shadow-xl transition-transform duration-250 ease-in-out"
        style={{ transform: open ? 'translateX(0)' : 'translateX(-100%)' }}
      >
        <SystemClock />
        <NavLinks onClick={() => setOpen(false)} />
      </div>
    </>
  );
}
