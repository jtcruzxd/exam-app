'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';

interface Question {
  id: string;
  question_text: string;
  question_type: 'mc' | 'tf' | 'sa';
  choices: string[] | null;
  points: number;
}

interface ExamData {
  section: string;
  sectionId: string;
  studentName: string;
  exam: { id: string; title: string; description: string | null };
  questions: Question[];
  endsAt: string | null;
  durationMinutes: number;
  mockMode: boolean;
  savedAnswers: Record<string, string>; // non-empty when resuming after violation reset
}

interface BreakdownItem {
  questionId: string;
  questionText: string;
  correct: boolean;
  correctAnswer: string;
  studentAnswer: string;
  points: number;
  earned: number;
}

interface MockResult {
  score: number;
  totalPoints: number;
  breakdown: BreakdownItem[];
}

const MAX_VIOLATIONS  = 4;
const IDLE_MINUTES    = 10;    // student idle logout
const IDLE_MS         = IDLE_MINUTES * 60 * 1000;
const IDLE_WARN_MS    = 60 * 1000; // warn 1 min before

export default function ExamPage() {
  const router = useRouter();
  const [examData, setExamData]       = useState<ExamData | null>(null);
  const [answers, setAnswers]         = useState<Record<string, string>>({});
  const [status, setStatus]           = useState<'loading'|'taking'|'submitting'|'submitted'|'done'|'error'|'scheduled'|'closed'>('loading');
  const [errorMsg, setErrorMsg]       = useState('');
  const [expired, setExpired]         = useState(false);
  const [timeLeft, setTimeLeft]       = useState<number | null>(null);
  const [endsAt, setEndsAt]           = useState<string | null>(null); // set when timer starts
  const [submitLocked, setSubmitLocked] = useState(false);
  const [mockResult, setMockResult]   = useState<MockResult | null>(null);

  // schedule state
  const [scheduleOpenAt, setScheduleOpenAt]   = useState<string | null>(null);
  const [scheduleCloseAt, setScheduleCloseAt] = useState<string | null>(null);
  const [scheduleCountdown, setScheduleCountdown] = useState<string>('');

  // idle warning
  const [showIdleWarn, setShowIdleWarn] = useState(false);
  const [idleCountdown, setIdleCountdown] = useState(60);

  // proctoring
  const [violations, setViolations]   = useState(0);
  const [showWarning, setShowWarning] = useState(false);
  const violationCooldown             = useRef(false);

  // always-current refs
  const answersRef    = useRef(answers);   answersRef.current    = answers;
  const examDataRef   = useRef(examData);  examDataRef.current   = examData;
  const endsAtRef     = useRef(endsAt);    endsAtRef.current     = endsAt;
  const violationsRef = useRef(violations); violationsRef.current = violations;
  const submitLockRef = useRef(submitLocked); submitLockRef.current = submitLocked;
  const submitExamRef = useRef<(auto: boolean, reason?: string) => Promise<void>>(async () => {});

  // ── Load exam ────────────────────────────────────────────
  const loadExam = useCallback(async () => {
    setSubmitLocked(false);
    setViolations(0);
    setShowWarning(false);
    setEndsAt(null);
    setTimeLeft(null);
    try {
      const res  = await fetch('/api/exam');
      const data = await res.json();
      if (res.status === 401) { router.replace('/'); return; }
      if (res.status === 409) { setErrorMsg(data.error || 'You have already taken this exam.'); setStatus('done'); return; }
      if (res.status === 403) {
        // Schedule gate
        if (data.windowStatus === 'upcoming') {
          setScheduleOpenAt(data.scheduledOpenAt ?? null);
          setScheduleCloseAt(data.scheduledCloseAt ?? null);
          setStatus('scheduled');
        } else {
          setScheduleOpenAt(data.scheduledOpenAt ?? null);
          setScheduleCloseAt(data.scheduledCloseAt ?? null);
          setErrorMsg(data.error || 'The exam window has closed.');
          setStatus('closed');
        }
        return;
      }
      if (!res.ok)             { setErrorMsg(data.error || 'Could not load exam.'); setStatus('error'); return; }
      // If a timer was already running (page refresh mid-exam), restore it
      if (data.endsAt) setEndsAt(data.endsAt);
      setExamData(data);
      // Restore answers: server savedAnswers (violation resume) > sessionStorage > empty
      const ssKey = `exam_answers_${data.exam.id}`;
      const serverSaved = data.savedAnswers && Object.keys(data.savedAnswers).length > 0
        ? data.savedAnswers : null;
      const ssSaved = (() => {
        try { const v = sessionStorage.getItem(ssKey); return v ? JSON.parse(v) : null; }
        catch { return null; }
      })();
      const restored = serverSaved ?? ssSaved ?? {};
      if (Object.keys(restored).length > 0) setAnswers(restored);
      if (serverSaved) {
        try { sessionStorage.setItem(ssKey, JSON.stringify(serverSaved)); } catch {}
      }
      setStatus('taking');
    } catch {
      setErrorMsg('Network error. Please refresh.');
      setStatus('error');
    }
  }, [router]);

  useEffect(() => { loadExam(); }, [loadExam]);

  // ── Start timer on first answer ──────────────────────────
  const timerStarted = useRef(false);
  async function startTimer(examId: string, mockMode: boolean) {
    if (timerStarted.current || mockMode) return;
    timerStarted.current = true;
    try {
      const res  = await fetch('/api/exam/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.endsAt) setEndsAt(data.endsAt);
      }
    } catch { /* non-critical */ }
  }

  function setAnswer(questionId: string, value: string) {
    setAnswers((prev) => {
      const wasEmpty = Object.keys(prev).length === 0;
      const next = { ...prev, [questionId]: value };
      // Persist to sessionStorage so answers survive page refresh
      if (examDataRef.current) {
        try { sessionStorage.setItem(`exam_answers_${examDataRef.current.exam.id}`, JSON.stringify(next)); }
        catch {}
      }
      // Trigger timer on very first answer
      if (wasEmpty && examDataRef.current && !examDataRef.current.mockMode) {
        startTimer(examDataRef.current.exam.id, examDataRef.current.mockMode);
      }
      return next;
    });
  }

  // Reset timeLeft whenever endsAt changes (new session / retake)
  useEffect(() => { setTimeLeft(null); }, [endsAt]);

  // ── Countdown timer (only runs when endsAt is set and not mock) ─
  useEffect(() => {
    if (!examData || examData.mockMode || !endsAt || status !== 'taking') return;
    const endsAtMs = new Date(endsAt).getTime();

    const tick = () => {
      const remaining = Math.max(0, Math.round((endsAtMs - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        submitExamRef.current(true, 'timeout');
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [examData, endsAt, status]);

  // ── Student idle logout (10 min of no interaction) ───────
  useEffect(() => {
    if (status !== 'taking') return;

    let idleTimer: ReturnType<typeof setTimeout>;
    let warnTimer: ReturnType<typeof setTimeout>;
    let countInterval: ReturnType<typeof setInterval>;

    const hideWarn = () => {
      setShowIdleWarn(false);
      clearInterval(countInterval);
    };

    const doLogout = async () => {
      hideWarn();
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/');
    };

    const reset = () => {
      clearTimeout(idleTimer);
      clearTimeout(warnTimer);
      hideWarn();

      warnTimer = setTimeout(() => {
        setIdleCountdown(Math.round(IDLE_WARN_MS / 1000));
        setShowIdleWarn(true);
        let secs = Math.round(IDLE_WARN_MS / 1000);
        countInterval = setInterval(() => {
          secs -= 1;
          setIdleCountdown(secs);
          if (secs <= 0) clearInterval(countInterval);
        }, 1000);
      }, IDLE_MS - IDLE_WARN_MS);

      idleTimer = setTimeout(doLogout, IDLE_MS);
    };

    const events = ['mousemove','mousedown','keydown','touchstart','scroll','click'];
    events.forEach(e => window.addEventListener(e, reset, { passive: true }));
    reset();

    return () => {
      clearTimeout(idleTimer);
      clearTimeout(warnTimer);
      clearInterval(countInterval);
      events.forEach(e => window.removeEventListener(e, reset));
    };
  }, [status, router]);

  // ── Proctoring ───────────────────────────────────────────
  useEffect(() => {
    if (!examData || examData.mockMode || status !== 'taking') return;

    async function handleViolation() {
      if (violationCooldown.current) return;
      violationCooldown.current = true;
      setTimeout(() => { violationCooldown.current = false; }, 1500);

      let serverViolations = violationsRef.current + 1;
      try {
        const res = await fetch('/api/exam/violation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // Send current answers so server can persist them for resume
          body: JSON.stringify({ answers: answersRef.current }),
        });
        if (res.ok) { const d = await res.json(); if (!d.mockMode) serverViolations = d.violations; }
      } catch { /* use local */ }

      setViolations(serverViolations);
      if (serverViolations >= MAX_VIOLATIONS) {
        submitExamRef.current(true, 'proctoring');
      } else {
        setShowWarning(true);
      }
    }

    const onVisibility = () => { if (document.visibilityState === 'hidden') handleViolation(); };
    const onBlur       = () => handleViolation();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
    };
  }, [examData, status]);

  // ── Submit ───────────────────────────────────────────────
  async function submitExam(auto: boolean, reason?: string) {
    if (!examDataRef.current || submitLockRef.current) return;
    setSubmitLocked(true);

    const currentAnswers = answersRef.current;

    if (!auto) {
      const unanswered = examDataRef.current.questions.filter(q => !currentAnswers[q.id]?.trim());
      if (unanswered.length > 0) {
        const proceed = confirm(`You have ${unanswered.length} unanswered question(s). Submit anyway?`);
        if (!proceed) { setSubmitLocked(false); return; }
      }
    }

    setStatus('submitting');

    try {
      const res  = await fetch('/api/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId: examDataRef.current.exam.id, answers: currentAnswers }),
      });
      const data = await res.json();

      if (!res.ok) { setErrorMsg(data.error || 'Submission failed.'); setStatus('error'); return; }

      // Clear saved answers from sessionStorage on successful submit
      if (examDataRef.current) {
        try { sessionStorage.removeItem(`exam_answers_${examDataRef.current.exam.id}`); } catch {}
      }

      if (data.mockMode) {
        setMockResult({ score: data.score, totalPoints: data.totalPoints, breakdown: data.breakdown });
        setStatus('submitted');
        return;
      }
      if (reason === 'timeout' || data.expired) setExpired(true);
      setStatus('submitted');
    } catch {
      setErrorMsg('Network error during submission.');
      setStatus('error');
    }
  }

  submitExamRef.current = submitExam;

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
  }

  // ── Derived display values ───────────────────────────────
  const minutesLeft  = timeLeft !== null ? Math.floor(timeLeft / 60) : 0;
  const secondsLeft  = timeLeft !== null ? timeLeft % 60 : 0;
  // Only show the bar once timeLeft has been computed by the first tick.
  // endsAt alone is not enough — there's a ~1s gap before the first tick fires
  // which causes the display to show 99999 or 00:00 briefly.
  const timerDisplay = (endsAt && !examData?.mockMode && timeLeft !== null)
    ? `${String(minutesLeft).padStart(2,'0')}:${String(secondsLeft).padStart(2,'0')}`
    : null;
  const urgent = timeLeft !== null && timeLeft <= 5 * 60;

  // ── Schedule countdown (polls every second while waiting for exam to open) ─
  useEffect(() => {
    if (status !== 'scheduled' || !scheduleOpenAt) return;
    function tick() {
      const diff = Math.max(0, new Date(scheduleOpenAt!).getTime() - Date.now());
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      const pad = (n: number) => String(n).padStart(2, '0');
      setScheduleCountdown(h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`);
      if (diff === 0) {
        // Window just opened — reload the exam automatically
        loadExam();
      }
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [status, scheduleOpenAt, loadExam]);

  // ════════════════════════════════════════════════════════
  // RENDER STATES
  // ════════════════════════════════════════════════════════

  if (status === 'loading') return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center space-y-3">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-gray-500 text-sm">Loading your exam…</p>
      </div>
    </div>
  );

  if (status === 'scheduled') return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-md border border-gray-100 p-8 max-w-sm w-full text-center">
        <div className="w-14 h-14 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h2 className="text-lg font-bold text-gray-900 mb-2">Exam Not Open Yet</h2>
        <p className="text-gray-500 text-sm mb-4">Your exam will open at:</p>
        <div className="bg-blue-50 rounded-xl px-4 py-3 mb-4">
          <p className="text-blue-800 font-semibold text-sm">
            {scheduleOpenAt
              ? new Date(scheduleOpenAt).toLocaleString('en-PH', {
                  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
                  hour: '2-digit', minute: '2-digit',
                })
              : '—'}
          </p>
        </div>
        {scheduleCountdown && (
          <div className="mb-6">
            <p className="text-xs text-gray-400 mb-1">Opens in</p>
            <div className="font-mono text-3xl font-bold text-blue-600 tabular-nums">{scheduleCountdown}</div>
          </div>
        )}
        {scheduleCloseAt && (
          <p className="text-xs text-gray-400 mb-6">
            Closes: {new Date(scheduleCloseAt).toLocaleString('en-PH', {
              month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
            })}
          </p>
        )}
        <p className="text-xs text-gray-400">This page will open the exam automatically when the time comes.</p>
        <button onClick={handleLogout} className="mt-6 text-xs text-gray-400 hover:text-gray-600 underline">
          Log out
        </button>
      </div>
    </div>
  );

  if (status === 'closed') return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-sm border border-red-200 p-8 max-w-sm w-full text-center">
        <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m0-6v2m9 3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h2 className="text-lg font-semibold text-gray-900 mb-2">Exam Window Closed</h2>
        <p className="text-gray-500 text-sm mb-4">The exam window has ended.</p>
        {scheduleCloseAt && (
          <p className="text-xs text-gray-400 mb-6">
            Closed at: {new Date(scheduleCloseAt).toLocaleString('en-PH', {
              month: 'short', day: 'numeric', year: 'numeric',
              hour: '2-digit', minute: '2-digit',
            })}
          </p>
        )}
        <p className="text-xs text-gray-400 mb-6">Please contact your instructor for assistance.</p>
        <button onClick={handleLogout} className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg">
          Log out
        </button>
      </div>
    </div>
  );

  if (status === 'error') return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-sm border border-red-200 p-8 max-w-sm w-full text-center">
        <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </div>
        <h2 className="text-lg font-semibold text-gray-900 mb-2">Something went wrong</h2>
        <p className="text-gray-500 text-sm mb-6">{errorMsg}</p>
        <button onClick={() => router.push('/')} className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg">Back to Home</button>
      </div>
    </div>
  );

  if (status === 'done') return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 max-w-sm w-full text-center">
        <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h2 className="text-lg font-semibold text-gray-900 mb-2">Exam already completed</h2>
        <p className="text-gray-500 text-sm mb-6">{errorMsg || 'You have already taken this exam. Your submission has been recorded.'}</p>
        <p className="text-xs text-gray-400 mb-6">Retakes are not allowed. Scores are handled by the administrator.</p>
        <button onClick={handleLogout} className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg">Log out</button>
      </div>
    </div>
  );

  if (status === 'submitted') {
    // Mock: show score + breakdown + retake
    if (mockResult) {
      const pct    = Math.round((mockResult.score / mockResult.totalPoints) * 100);
      const passed = pct >= 75;
      return (
        <main className="min-h-screen bg-gray-50 py-10 px-4">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-amber-50 border border-amber-300 rounded-2xl px-5 py-3 flex items-center gap-3">
              <svg className="w-5 h-5 text-amber-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 3a9 9 0 110 18A9 9 0 0112 3z" />
              </svg>
              <p className="text-sm text-amber-700 font-medium">Mock Exam Mode — scores and answers are visible. You can retake this exam.</p>
            </div>
            <div className={`rounded-2xl p-8 text-center text-white ${passed ? 'bg-green-600' : 'bg-red-500'}`}>
              <div className="text-5xl font-bold mb-1">{pct}%</div>
              <div className="text-lg font-medium opacity-90">{mockResult.score} / {mockResult.totalPoints} points</div>
              <div className="text-sm opacity-75 mt-2">{passed ? '🎉 Passed' : '📝 Keep practicing'}</div>
            </div>
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100"><h2 className="font-semibold text-gray-900">Answer Review</h2></div>
              <div className="divide-y divide-gray-100">
                {mockResult.breakdown.map((item, idx) => (
                  <div key={item.questionId} className="px-6 py-4">
                    <div className="flex items-start gap-3">
                      <span className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mt-0.5 ${item.correct ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {item.correct ? '✓' : '✗'}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-gray-800 font-medium mb-1">{idx + 1}. {item.questionText}</p>
                        <div className="text-xs space-y-0.5">
                          <p className="text-gray-500">Your answer: <span className={item.correct ? 'text-green-700 font-medium' : 'text-red-600 font-medium'}>{item.studentAnswer || '(no answer)'}</span></p>
                          {!item.correct && <p className="text-gray-500">Correct answer: <span className="text-green-700 font-medium">{item.correctAnswer}</span></p>}
                        </div>
                        <p className="text-xs text-gray-400 mt-1">{item.earned}/{item.points} pt{item.points !== 1 ? 's' : ''}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => { 
                if (examData) { try { sessionStorage.removeItem(`exam_answers_${examData.exam.id}`); } catch {} }
                setMockResult(null); setAnswers({}); setSubmitLocked(false); timerStarted.current = false; setStatus('loading'); }}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 rounded-xl text-sm transition-colors">Retake Exam</button>
              <button onClick={handleLogout} className="px-6 border border-gray-200 hover:border-gray-300 text-gray-600 font-medium py-3 rounded-xl text-sm transition-colors">Log out</button>
            </div>
          </div>
        </main>
      );
    }

    // Normal: score hidden
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 max-w-sm w-full text-center">
          <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4 ${expired ? 'bg-amber-100' : 'bg-green-100'}`}>
            {expired
              ? <svg className="w-8 h-8 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              : <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
            }
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">{expired ? 'Time is up' : 'Exam submitted'}</h2>
          <p className="text-gray-500 text-sm mb-6">
            {expired
              ? 'Your time ran out and your exam was submitted automatically.'
              : 'Thank you, your answers have been recorded. Your score will be released by the administrator.'}
          </p>
          <p className="text-xs text-gray-400 mb-6">This exam can only be taken once.</p>
          <button onClick={handleLogout} className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg">Log out</button>
        </div>
      </div>
    );
  }

  if (!examData) return null;

  const answeredCount = examData.questions.filter(q => answers[q.id]?.trim()).length;
  const totalQ        = examData.questions.length;

  return (
    <main className="min-h-screen bg-gray-50 py-8 px-4">

      {/* ── Idle warning overlay ─────────────────────────── */}
      {showIdleWarn && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl p-8 max-w-sm w-full text-center">
            <div className="w-14 h-14 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-gray-900 mb-2">Still there?</h2>
            <p className="text-gray-600 text-sm mb-2">You&apos;ve been inactive for {IDLE_MINUTES} minutes.</p>
            <p className="text-amber-600 text-sm font-semibold mb-6">
              You will be logged out in <span className="tabular-nums">{idleCountdown}</span>s.
            </p>
            <button
              onClick={() => setShowIdleWarn(false)}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-xl text-sm"
            >
              I&apos;m still here
            </button>
          </div>
        </div>
      )}

      {/* ── Violation warning overlay ────────────────────── */}
      {showWarning && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl p-8 max-w-sm w-full text-center">
            <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-gray-900 mb-2">Warning — Tab Switch Detected</h2>
            <p className="text-gray-600 text-sm mb-2">You left the exam window. This has been recorded.</p>
            <p className="text-red-600 text-sm font-semibold mb-6">
              {MAX_VIOLATIONS - violations} more violation{MAX_VIOLATIONS - violations !== 1 ? 's' : ''} will auto-submit your exam.
            </p>
            <p className="text-xs text-gray-400 mb-6">Violation {violations} of {MAX_VIOLATIONS}</p>
            <button onClick={() => setShowWarning(false)}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold py-3 rounded-xl text-sm">
              I understand — resume exam
            </button>
          </div>
        </div>
      )}

      <div className="max-w-2xl mx-auto space-y-6">

        {/* Mock mode banner */}
        {examData.mockMode && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl px-5 py-3 flex items-center gap-3">
            <svg className="w-5 h-5 text-amber-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 3a9 9 0 110 18A9 9 0 0112 3z" />
            </svg>
            <p className="text-sm text-amber-700 font-medium">
              Mock Exam Mode — correct answers will be shown after submission. Retakes are allowed. No time limit.
            </p>
          </div>
        )}

        {/* Sticky timer bar (hidden in mock mode and before first answer) */}
        {timerDisplay !== null && (
          <div className={`sticky top-0 z-10 rounded-2xl px-6 py-3 shadow-md flex items-center justify-between ${urgent ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'}`}>
            <div className="flex items-center gap-2 text-sm">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="font-medium">Time remaining</span>
            </div>
            <div className="flex items-center gap-4">
              {violations > 0 && (
                <span className="text-xs font-semibold bg-white/20 px-2 py-0.5 rounded-full">
                  ⚠ {violations}/{MAX_VIOLATIONS} violation{violations !== 1 ? 's' : ''}
                </span>
              )}
              <div className="font-mono text-2xl font-bold tabular-nums">{timerDisplay}</div>
            </div>
          </div>
        )}

        {/* "Timer starts on first answer" notice — only in normal mode before first answer */}
        {!examData.mockMode && !timerDisplay && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl px-5 py-3 flex items-center gap-3">
            <svg className="w-5 h-5 text-blue-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-sm text-blue-700 font-medium">
              You have <strong>{examData.durationMinutes} minutes</strong>. The timer starts when you answer your first question.
            </p>
          </div>
        )}

        {/* Header */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold text-gray-900">{examData.exam.title}</h1>
              {examData.exam.description && <p className="text-sm text-gray-500 mt-0.5">{examData.exam.description}</p>}
              <p className="text-sm text-gray-500 mt-1">Section <strong>{examData.section}</strong> · {examData.studentName}</p>
              <p className="text-xs text-gray-400 mt-1">
                {examData.mockMode
                  ? 'Mock mode — retakes allowed, no time limit.'
                  : `${examData.durationMinutes}-minute exam. Do not switch tabs or windows.`}
              </p>
            </div>
            <div className="text-right flex-shrink-0">
              <div className="text-2xl font-bold text-blue-600">{answeredCount}</div>
              <div className="text-xs text-gray-400">of {totalQ} answered</div>
            </div>
          </div>
          <div className="mt-4 bg-gray-100 rounded-full h-1.5">
            <div className="bg-blue-600 h-1.5 rounded-full transition-all"
              style={{ width: `${totalQ > 0 ? (answeredCount / totalQ) * 100 : 0}%` }} />
          </div>
        </div>

        {/* Questions */}
        {examData.questions.map((q, idx) => (
          <div key={q.id} className="bg-white rounded-2xl shadow-sm border border-gray-200 px-6 py-5">
            <div className="flex items-start gap-3 mb-4">
              <span className="flex-shrink-0 w-7 h-7 bg-blue-50 text-blue-700 text-xs font-bold rounded-full flex items-center justify-center">{idx + 1}</span>
              <p className="text-sm text-gray-800 font-medium leading-relaxed">{q.question_text}</p>
            </div>

            {q.question_type === 'mc' && q.choices && (
              <div className="space-y-2 ml-10">
                {q.choices.map(choice => (
                  <label key={choice}
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${answers[q.id] === choice ? 'bg-blue-50 border-blue-400' : 'bg-gray-50 border-gray-200 hover:border-gray-300'}`}>
                    <input type="radio" name={q.id} value={choice} checked={answers[q.id] === choice}
                      onChange={() => setAnswer(q.id, choice)} className="accent-blue-600" />
                    <span className="text-sm text-gray-700">{choice}</span>
                  </label>
                ))}
              </div>
            )}

            {q.question_type === 'tf' && (
              <div className="flex gap-3 ml-10">
                {['True','False'].map(opt => (
                  <label key={opt}
                    className={`flex items-center gap-2 px-5 py-2.5 rounded-xl border cursor-pointer transition-colors ${answers[q.id] === opt ? 'bg-blue-50 border-blue-400 text-blue-700' : 'bg-gray-50 border-gray-200 hover:border-gray-300 text-gray-700'}`}>
                    <input type="radio" name={q.id} value={opt} checked={answers[q.id] === opt}
                      onChange={() => setAnswer(q.id, opt)} className="accent-blue-600" />
                    <span className="text-sm font-medium">{opt}</span>
                  </label>
                ))}
              </div>
            )}

            {q.question_type === 'sa' && (
              <div className="ml-10">
                <input type="text" value={answers[q.id] ?? ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Type your answer here…"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
              </div>
            )}

            <div className="ml-10 mt-2 text-xs text-gray-400">{q.points} pt{q.points !== 1 ? 's' : ''}</div>
          </div>
        ))}

        {/* Submit */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 px-6 py-5">
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm text-gray-600">
              {answeredCount === totalQ ? 'All questions answered!' : `${totalQ - answeredCount} question(s) unanswered`}
            </span>
          </div>
          <button onClick={() => submitExam(false)} disabled={status === 'submitting'}
            className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl text-sm transition-colors">
            {status === 'submitting' ? 'Submitting…' : 'Submit Exam'}
          </button>
          <p className="text-xs text-gray-400 mt-3 text-center">
            {examData.mockMode ? 'Mock mode — you can retake after submitting.' : 'Once submitted, you cannot retake this exam.'}
          </p>
        </div>

      </div>
    </main>
  );
}
