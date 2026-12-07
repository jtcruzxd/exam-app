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
}

export default function ExamPage() {
  const router = useRouter();
  const [examData, setExamData] = useState<ExamData | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<'loading' | 'taking' | 'submitting' | 'submitted' | 'done' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [expired, setExpired] = useState(false); // true if auto-submitted by timer
  const [timeLeft, setTimeLeft] = useState<number | null>(null); // seconds remaining
  const [submitLocked, setSubmitLocked] = useState(false);

  // Always-current refs so the timer interval never fires with stale state.
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const submitExamRef = useRef<(auto: boolean) => Promise<void>>(async () => {});

  const loadExam = useCallback(async () => {
    try {
      const res = await fetch('/api/exam');
      const data = await res.json();

      if (res.status === 401) {
        // Not logged in (or session expired) — back to registration
        router.replace('/');
        return;
      }

      if (res.status === 409) {
        // Already taken the exam — one attempt only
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

  useEffect(() => {
    loadExam();
  }, [loadExam]);

  function setAnswer(questionId: string, value: string) {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  }

  // ── Countdown timer (server-backed: endsAt comes from the DB attempt row,
  //    so refreshing or re-logging-in does not add time)
  useEffect(() => {
    if (!examData || status !== 'taking') return;
    const endsAtMs = new Date(examData.endsAt).getTime();

    const tick = () => {
      const remaining = Math.max(0, Math.round((endsAtMs - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        // Time is up — auto-submit whatever has been answered.
        submitExamRef.current(true);
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [examData, status]);

  async function submitExam(auto: boolean) {
    if (!examData || submitLocked) return;
    setSubmitLocked(true);

    const currentAnswers = answersRef.current;

    if (!auto) {
      const unanswered = examData.questions.filter((q) => !currentAnswers[q.id]?.trim());
      if (unanswered.length > 0) {
        const proceed = confirm(
          `You have ${unanswered.length} unanswered question(s). Submit anyway? You cannot retake this exam.`
        );
        if (!proceed) {
          setSubmitLocked(false);
          return;
        }
      }
    }

    setStatus('submitting');

    try {
      const res = await fetch('/api/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: examData.exam.id,
          answers: currentAnswers,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || 'Submission failed.');
        setStatus('error');
        return;
      }

      // Score is intentionally NOT shown to students.
      if (auto || data.expired) setExpired(true);
      setStatus('submitted');
    } catch {
      setErrorMsg('Network error during submission.');
      setStatus('error');
    }
  }

  async function handleSubmit() {
    await submitExam(false);
  }

  // Keep the timer's handle to the latest version of submitExam.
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
          <button
            onClick={() => router.push('/')}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // ── Already taken (no retakes, no score shown)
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
          <button
            onClick={handleLogout}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg"
          >
            Log out
          </button>
        </div>
      </div>
    );
  }

  // ── Submitted (score hidden from student)
  if (status === 'submitted') {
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
              ? 'The 65 minutes ran out, so your exam was submitted automatically with the answers you had entered. It has been recorded.'
              : 'Thank you, your answers have been recorded. Your score will be released by the administrator.'}
          </p>
          <p className="text-xs text-gray-400 mb-6">This exam can only be taken once.</p>
          <button
            onClick={handleLogout}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-6 py-2.5 rounded-lg"
          >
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
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Sticky countdown */}
        <div
          className={`sticky top-0 z-10 rounded-2xl px-6 py-3 shadow-md flex items-center justify-between ${
            urgent ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'
          }`}
        >
          <div className="flex items-center gap-2 text-sm">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="font-medium">Time remaining</span>
          </div>
          <div className="font-mono text-2xl font-bold tabular-nums">{timerDisplay}</div>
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
              <p className="text-xs text-gray-400 mt-1">You have {examData.durationMinutes} minutes. You can only take this exam once. Answer carefully.</p>
            </div>
            <div className="text-right flex-shrink-0">
              <div className="text-2xl font-bold text-blue-600">{answeredCount}</div>
              <div className="text-xs text-gray-400">of {totalQ} answered</div>
            </div>
          </div>
          {/* Progress bar */}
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

            {/* Multiple Choice */}
            {q.question_type === 'mc' && q.choices && (
              <div className="space-y-2 ml-10">
                {q.choices.map((choice) => (
                  <label
                    key={choice}
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                      answers[q.id] === choice
                        ? 'bg-blue-50 border-blue-400'
                        : 'bg-gray-50 border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name={q.id}
                      value={choice}
                      checked={answers[q.id] === choice}
                      onChange={() => setAnswer(q.id, choice)}
                      className="accent-blue-600"
                    />
                    <span className="text-sm text-gray-700">{choice}</span>
                  </label>
                ))}
              </div>
            )}

            {/* True / False */}
            {q.question_type === 'tf' && (
              <div className="flex gap-3 ml-10">
                {['True', 'False'].map((opt) => (
                  <label
                    key={opt}
                    className={`flex items-center gap-2 px-5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                      answers[q.id] === opt
                        ? 'bg-blue-50 border-blue-400 text-blue-700'
                        : 'bg-gray-50 border-gray-200 hover:border-gray-300 text-gray-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name={q.id}
                      value={opt}
                      checked={answers[q.id] === opt}
                      onChange={() => setAnswer(q.id, opt)}
                      className="accent-blue-600"
                    />
                    <span className="text-sm font-medium">{opt}</span>
                  </label>
                ))}
              </div>
            )}

            {/* Short Answer */}
            {q.question_type === 'sa' && (
              <div className="ml-10">
                <input
                  type="text"
                  value={answers[q.id] ?? ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Type your answer here…"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            )}

            <div className="ml-10 mt-2 text-xs text-gray-400">{q.points} pt{q.points !== 1 ? 's' : ''}</div>
          </div>
        ))}

        {/* Submit */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 px-6 py-5">
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm text-gray-600">
              {answeredCount === totalQ
                ? 'All questions answered!'
                : `${totalQ - answeredCount} question(s) unanswered`}
            </span>
          </div>
          <button
            onClick={handleSubmit}
            disabled={status === 'submitting'}
            className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl text-sm transition-colors"
          >
            {status === 'submitting' ? 'Submitting…' : 'Submit Exam'}
          </button>
          <p className="text-xs text-gray-400 mt-3 text-center">
            Once submitted, you cannot retake this exam.
          </p>
        </div>
      </div>
    </main>
  );
}
