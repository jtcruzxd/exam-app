'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const IDLE_MINUTES = 2;
const IDLE_MS      = IDLE_MINUTES * 60 * 1000;
const WARN_MS      = 30 * 1000; // show warning 30 s before logout

/** Watches for mouse / keyboard / scroll activity.
 *  After IDLE_MINUTES of inactivity the admin is logged out automatically.
 *  A 30-second warning appears in the bottom-right corner before the logout fires.
 */
export default function AdminIdleGuard() {
  const router       = useRouter();
  const idleTimer    = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warnTimer    = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warnEl       = useRef<HTMLDivElement | null>(null);
  const countEl      = useRef<HTMLSpanElement | null>(null);
  const countTimer   = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimers = () => {
    if (idleTimer.current)  clearTimeout(idleTimer.current);
    if (warnTimer.current)  clearTimeout(warnTimer.current);
    if (countTimer.current) clearInterval(countTimer.current);
  };

  const hideWarning = () => {
    if (warnEl.current) warnEl.current.style.display = 'none';
  };

  const logout = useCallback(async () => {
    clearTimers();
    hideWarning();
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
  }, [router]);

  const startCountdown = useCallback(() => {
    if (!warnEl.current || !countEl.current) return;
    warnEl.current.style.display = 'flex';
    let secs = Math.round(WARN_MS / 1000);
    if (countEl.current) countEl.current.textContent = String(secs);
    countTimer.current = setInterval(() => {
      secs -= 1;
      if (countEl.current) countEl.current.textContent = String(secs);
      if (secs <= 0) {
        if (countTimer.current) clearInterval(countTimer.current);
      }
    }, 1000);
  }, []);

  const reset = useCallback(() => {
    clearTimers();
    hideWarning();

    // Schedule the warning
    warnTimer.current = setTimeout(() => {
      startCountdown();
    }, IDLE_MS - WARN_MS);

    // Schedule the logout
    idleTimer.current = setTimeout(() => {
      logout();
    }, IDLE_MS);
  }, [logout, startCountdown]);

  useEffect(() => {
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    events.forEach(e => window.addEventListener(e, reset, { passive: true }));
    reset(); // start the timer immediately

    return () => {
      clearTimers();
      events.forEach(e => window.removeEventListener(e, reset));
    };
  }, [reset]);

  return (
    <div
      ref={warnEl}
      style={{ display: 'none' }}
      className="fixed bottom-5 right-5 z-50 bg-gray-900 text-white rounded-2xl shadow-2xl px-5 py-4 flex items-start gap-4 max-w-xs border border-gray-700"
    >
      <div className="flex-shrink-0 w-10 h-10 bg-amber-500 rounded-full flex items-center justify-center text-lg font-bold">
        <span ref={countEl}>30</span>
      </div>
      <div>
        <p className="text-sm font-semibold mb-1">Session expiring soon</p>
        <p className="text-xs text-gray-400">
          You&apos;ve been idle for {IDLE_MINUTES} minutes. You&apos;ll be signed out in a few seconds.
        </p>
        <button
          onClick={reset}
          className="mt-2 text-xs font-semibold text-blue-400 hover:text-blue-300"
        >
          Stay signed in
        </button>
      </div>
    </div>
  );
}
