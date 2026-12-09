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
  endsAt: string;
  durationMinutes: number;
  mockMode: boolean;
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

const MAX_VIOLATIONS = 4; // auto-submit after this many

export default function ExamPage() {
  const router = useRouter();
  const [examData, setExamData] = useState<ExamData | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<'loading' | 'taking' | 'submitting' | 'submitted' | 'done' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [expired, setExpired] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [submitLocked, setSubmitLocked] = useState(false);
  const [mockResult, setMockResult] = useState<MockResult | null>(null);

  // ── Proctoring state
  const [violations, setViolations] = useState(0);
  const [showWarning, setShowWarning] = useState(false);
  // Prevent double-firing from visibility + blur both triggering at once
  const violationCooldown = useRef(false);

  // Always-current refs so callbacks never close over stale state
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const submitExamRef = useRef<(auto: boolean, reason?: string) => Promise<void>>(async () => {});
  const violationsRef = useRef(violations);
  violationsRef.current = violations;
  const examDataRef = useRef(examData);
  examDataRef.current = examData;

  // ── Load exam
  const loadExam = useCallback(async () => {
    setSubmitLocked(false);
    setViolations(0);
    setShowWarning(false);
    try {
      const res = await fetch('/api/exam');
      const data = await res.json();

      if (res.status === 401) { router.replace('/'); return; }
      if (res.status === 409) {
        setErrorMsg(data.error || 'You have already taken this exam.');
        setStatus('done');
        return;
      }
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not load exam.');
        setStatus('error');
        return;
      }
      setExamData(data);
      setStatus('taking');
    } catch {
      setErrorMsg('Network error. Please refresh.');
      setStatus('error');
    }
  }, [router]);

  useEffect(() => { loadExam(); }, [loadExam]);

  function setAnswer(questionId: string, value: string) {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  }

  // ── Countdown timer
  useEffect(() => {
    if (!examData || status !== 'taking') return;
    const endsAtMs = new Date(examData.endsAt).getTime();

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
  }, [examData, status]);

  // ── Proctoring: tab-switch / window blur detection
  // Skipped entirely in mock mode.
  useEffect(() => {
    if (!examData || examData.mockMode || status !== 'taking') return;

    async function handleViolation() {
      // Cooldown prevents double-fire from visibility+blur both triggering
      if (violationCooldown.current) return;
      violationCooldown.current = true;
      setTimeout(() => { violationCooldown.current = false; }, 1500);

      // Record server-side
      let serverViolations = violationsRef.current + 1;
      try {
        const res = await fetch('/api/exam/violation', { method: 'POST' });
        if (res.ok) {
          const d = await res.json();
          if (!d.mockMode) serverViolations = d.violations;
        }
      } catch { /* network error — use local count */ }

      setViolations(serverViolations);

      if (serverViolations >= MAX_VIOLATIONS) {
        // 2nd violation → auto-submit immediately
        submitExamRef.current(true, 'proctoring');
      } else {
        // 1st violation → show warning overlay, freeze exam
        setShowWarning(true);
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') handleViolation();
    }
    function onBlur() { handleViolation(); }

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
    };
  }, [examData, status]);

  // ── Submit
  async function submitExam(auto: boolean, reason?: string) {
    if (!examDataRef.current || submitLocked) return;
    setSubmitLocked(true);

    const currentAnswers = answersRef.current;

    if (!auto) {
      const unanswered = examDataRef.current.questions.filter((q) => !currentAnswers[q.id]?.trim());
      if (unanswered.length > 0) {
        const proceed = confirm(
          `You have ${unanswered.length} unanswered question(s). Submit anyway? You cannot retake this exam.`
        );
        if (!proceed) { setSubmitLocked(false); return; }
      }
    }

    setStatus('submitting');

    try {
      const res = await fetch('/api/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId: examDataRef.current.exam.id, answers: currentAnswers }),
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || 'Submission failed.');
        setStatus('error');
        return;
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

  // ── Loading
  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-gray-500 text-sm">Loading your exam…</p>
        </div>
      </div>
    );
  }

  // ── Error
  if (status === 'error') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-red-200 p-8 max-w-sm w-full text-center">
          <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Something went wrong</h2>
          <p className="text-gray-500 text-sm mb-6">{errorMsg}</p>
          <button onClick={() => router.push('/')}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg">
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // ── Already taken
  if (status === 'done') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 max-w-sm w-full text-center">
          <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Exam already completed</h2>
          <p className="text-gray-500 text-sm mb-6">
            {errorMsg || 'You have already taken this exam. Your submission has been recorded.'}
          </p>
          <p className="text-xs text-gray-400 mb-6">Retakes are not allowed. Scores are handled by the administrator.</p>
          <button onClick={handleLogout}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg">
            Log out
          </button>
        </div>
      </div>
    );
  }

  // ── Submitted
  if (status === 'submitted') {
    // Mock mode: show score + breakdown + retake
    if (mockResult) {
      const pct = Math.round((mockResult.score / mockResult.totalPoints) * 100);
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
              <div className="px-6 py-4 border-b border-gray-100">
                <h2 className="font-semibold text-gray-900">Answer Review</h2>
              </div>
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
                          <p className="text-gray-500">Your answer:{' '}
                            <span className={item.correct ? 'text-green-700 font-medium' : 'text-red-600 font-medium'}>
                              {item.studentAnswer || '(no answer)'}
                            </span>
                          </p>
                          {!item.correct && (
                            <p className="text-gray-500">Correct answer:{' '}
                              <span className="text-green-700 font-medium">{item.correctAnswer}</span>
                            </p>
                          )}
                        </div>
                        <p className="text-xs text-gray-400 mt-1">{item.earned}/{item.points} pt{item.points !== 1 ? 's' : ''}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setMockResult(null); setAnswers({}); setSubmitLocked(false); setStatus('loading'); }}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 rounded-xl text-sm transition-colors">
                Retake Exam
              </button>
              <button onClick={handleLogout}
                className="px-6 border border-gray-200 hover:border-gray-300 text-gray-600 font-medium py-3 rounded-xl text-sm transition-colors">
                Log out
              </button>
            </div>
          </div>
        </main>
      );
    }

    // Normal mode: score hidden
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 max-w-sm w-full text-center">
          <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4 ${expired ? 'bg-amber-100' : 'bg-green-100'}`}>
            {expired ? (
              <svg className="w-8 h-8 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            ) : (
              <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">
            {expired ? 'Time is up' : 'Exam submitted'}
          </h2>
          <p className="text-gray-500 text-sm mb-6">
            {expired
              ? 'The 65 minutes ran out, so your exam was submitted automatically.'
              : 'Thank you, your answers have been recorded. Your score will be released by the administrator.'}
          </p>
          <p className="text-xs text-gray-400 mb-6">This exam can only be taken once.</p>
          <button onClick={handleLogout}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg">
            Log out
          </button>
        </div>
      </div>
    );
  }

  // ── Exam taking
  if (!examData) return null;

  const answeredCount = examData.questions.filter((q) => answers[q.id]?.trim()).length;
  const totalQ = examData.questions.length;
  const minutesLeft = timeLeft !== null ? Math.floor(timeLeft / 60) : 0;
  const secondsLeft = timeLeft !== null ? timeLeft % 60 : 0;
  const timerDisplay = timeLeft !== null
    ? `${String(minutesLeft).padStart(2, '0')}:${String(secondsLeft).padStart(2, '0')}`
    : '--:--';
  const urgent = timeLeft !== null && timeLeft <= 5 * 60;

  return (
    <main className="min-h-screen bg-gray-50 py-8 px-4">
      {/* ── Violation warning overlay — freezes the exam ───── */}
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
            <p className="text-gray-600 text-sm mb-2">
              You left the exam window. This has been recorded.
            </p>
            <p className="text-red-600 text-sm font-semibold mb-6">
              If you leave {MAX_VIOLATIONS - 1} more time{MAX_VIOLATIONS - 1 !== 1 ? 's' : ''}, your exam will be <span className="underline">automatically submitted</span> immediately.
            </p>
            <p className="text-xs text-gray-400 mb-6">Violation 1 of {MAX_VIOLATIONS}</p>
            <button
              onClick={() => setShowWarning(false)}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold py-3 rounded-xl text-sm transition-colors"
            >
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
              Mock Exam Mode — correct answers will be shown after submission. Retakes are allowed.
            </p>
          </div>
        )}

        {/* Sticky countdown */}
        <div className={`sticky top-0 z-10 rounded-2xl px-6 py-3 shadow-md flex items-center justify-between ${urgent ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'}`}>
          <div className="flex items-center gap-2 text-sm">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="font-medium">Time remaining</span>
          </div>
          <div className="flex items-center gap-4">
            {/* Violation indicator — only shown in real exam mode after a warning */}
            {!examData.mockMode && violations > 0 && (
              <span className="text-xs font-semibold bg-white/20 px-2 py-0.5 rounded-full">
                ⚠ {violations}/{MAX_VIOLATIONS} violation{violations !== 1 ? 's' : ''}
              </span>
            )}
            <div className="font-mono text-2xl font-bold tabular-nums">{timerDisplay}</div>
          </div>
        </div>

        {/* Header */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold text-gray-900">{examData.exam.title}</h1>
              {examData.exam.description && (
                <p className="text-sm text-gray-500 mt-0.5">{examData.exam.description}</p>
              )}
              <p className="text-sm text-gray-500 mt-1">
                Section <strong>{examData.section}</strong> · {examData.studentName}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                You have {examData.durationMinutes} minutes.
                {!examData.mockMode && ' Do not switch tabs or windows — your exam will be auto-submitted.'}
              </p>
            </div>
            <div className="text-right flex-shrink-0">
              <div className="text-2xl font-bold text-blue-600">{answeredCount}</div>
              <div className="text-xs text-gray-400">of {totalQ} answered</div>
            </div>
          </div>
          <div className="mt-4 bg-gray-100 rounded-full h-1.5">
            <div
              className="bg-blue-600 h-1.5 rounded-full transition-all"
              style={{ width: `${totalQ > 0 ? (answeredCount / totalQ) * 100 : 0}%` }}
            />
          </div>
        </div>

        {/* Questions */}
        {examData.questions.map((q, idx) => (
          <div key={q.id} className="bg-white rounded-2xl shadow-sm border border-gray-200 px-6 py-5">
            <div className="flex items-start gap-3 mb-4">
              <span className="flex-shrink-0 w-7 h-7 bg-blue-50 text-blue-700 text-xs font-bold rounded-full flex items-center justify-center">
                {idx + 1}
              </span>
              <p className="text-sm text-gray-800 font-medium leading-relaxed">{q.question_text}</p>
            </div>

            {q.question_type === 'mc' && q.choices && (
              <div className="space-y-2 ml-10">
                {q.choices.map((choice) => (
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
                {['True', 'False'].map((opt) => (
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
          <button
            onClick={() => submitExam(false)}
            disabled={status === 'submitting'}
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
