'use client';

import { useState, useEffect, useCallback } from 'react';
import { printReport, printStudentPaper, StudentPaperData } from '@/lib/print-report';

interface Result {
  id: string;
  student_name: string;
  student_username: string | null;
  score: number;
  total_points: number;
  submitted_at: string;
  sections: { name: string } | null;
  exams: { title: string } | null;
}

interface BreakdownItem {
  number: number;
  questionId: string;
  questionText: string;
  questionType: string;
  correctAnswer: string;
  studentAnswer: string;
  correct: boolean;
  points: number;
  earned: number;
  aiGraded: boolean;
  rationale: string | null;
}

interface ResultDetail {
  id: string;
  studentName: string;
  sectionName: string;
  examTitle: string;
  score: number;
  totalPoints: number;
  submittedAt: string;
  breakdown: BreakdownItem[];
}

interface Section {
  id: string;
  name: string;
}

export default function ExaminerDashboard() {
  const [results, setResults]             = useState<Result[]>([]);
  const [sections, setSections]           = useState<Section[]>([]);
  const [filterSection, setFilterSection] = useState('');
  const [filterExam, setFilterExam]       = useState('');
  const [loading, setLoading]             = useState(true);
  const [printing, setPrinting]           = useState<string | null>(null);
  const [siteTitle, setSiteTitle]         = useState('Examination System');
  const [flash, setFlash]                 = useState('');

  // Review modal
  const [detailResult, setDetailResult]     = useState<ResultDetail | null>(null);
  const [detailLoading, setDetailLoading]   = useState(false);
  const [overriding, setOverriding]         = useState<string | null>(null);
  const [overrideValues, setOverrideValues] = useState<Record<string, string>>({});

  const showFlash = (msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash(''), 3000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    const url = filterSection ? `/api/results?sectionId=${filterSection}` : '/api/results';
    const [resData, secData, settingsData] = await Promise.all([
      fetch(url).then(r => r.json()),
      fetch('/api/sections').then(r => r.json()),
      fetch('/api/settings').then(r => r.json()),
    ]);
    setResults(Array.isArray(resData) ? resData : []);
    setSections(Array.isArray(secData) ? secData : []);
    if (settingsData?.site_title) setSiteTitle(settingsData.site_title);
    setLoading(false);
  }, [filterSection]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setFilterExam(''); }, [filterSection]);

  const examOptions = Array.from(
    new Map(results.filter(r => r.exams?.title).map(r => [r.exams!.title, r.exams!.title])).values()
  ).sort();

  const displayed = filterExam ? results.filter(r => r.exams?.title === filterExam) : results;

  const avgScore = displayed.length > 0
    ? (displayed.reduce((s, r) => s + (r.score / r.total_points) * 100, 0) / displayed.length).toFixed(1)
    : null;

  // Count results with essay questions pending review
  const essayPending = displayed.filter(r => {
    const pct = r.score / r.total_points;
    return pct >= 0; // we can't tell from the list view — show all
  }).length;
  void essayPending;

  function handlePrint() {
    const sectionName = filterSection
      ? (sections.find(s => s.id === filterSection)?.name ?? null)
      : null;
    printReport({ results: displayed, sectionName, siteTitle });
  }

  async function printPaper(id: string) {
    setPrinting(id);
    try {
      const res = await fetch(`/api/results/${id}`);
      if (!res.ok) { showFlash('Could not load answer paper.'); return; }
      const data: StudentPaperData = await res.json();
      printStudentPaper(data, siteTitle);
    } finally {
      setPrinting(null);
    }
  }

  async function openDetail(id: string) {
    setDetailLoading(true);
    setDetailResult(null);
    setOverrideValues({});
    const res = await fetch(`/api/results/${id}`);
    if (res.ok) {
      const data: ResultDetail = await res.json();
      setDetailResult(data);
      const seeds: Record<string, string> = {};
      data.breakdown.forEach((item) => {
        if (item.questionType === 'sa') seeds[item.questionId] = String(item.earned);
      });
      setOverrideValues(seeds);
    }
    setDetailLoading(false);
  }

  async function saveOverride(resultId: string, questionId: string) {
    setOverriding(questionId);
    const score = Number(overrideValues[questionId] ?? 0);
    const res = await fetch(`/api/results/${resultId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId, score }),
    });
    const data = await res.json();
    if (res.ok) {
      showFlash('Score updated.');
      setDetailResult((prev) => {
        if (!prev) return prev;
        const updated = prev.breakdown.map((item) =>
          item.questionId === questionId
            ? { ...item, earned: data.newScore, rationale: `Manually set to ${data.newScore}/${item.points} by examiner.`, aiGraded: false }
            : item
        );
        return { ...prev, score: data.newTotal ?? prev.score, breakdown: updated };
      });
      setResults((prev) => prev.map((r) => r.id === resultId ? { ...r, score: data.newTotal ?? r.score } : r));
    } else {
      showFlash(data.error || 'Failed to update score.');
    }
    setOverriding(null);
  }

  const PrintIcon = () => (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
    </svg>
  );

  return (
    <div className="max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Student Results</h1>
        {displayed.length > 0 && (
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            <PrintIcon />
            Print Record
          </button>
        )}
      </div>

      {flash && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-2.5 rounded-lg mb-5">{flash}</div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
          <div className="text-2xl font-bold text-gray-900">{displayed.length}</div>
          <div className="text-sm text-gray-500">Total Submissions</div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
          <div className="text-2xl font-bold text-gray-900">{avgScore ? `${avgScore}%` : '—'}</div>
          <div className="text-sm text-gray-500">Average Score</div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
          <div className="text-2xl font-bold text-gray-900">
            {displayed.filter(r => (r.score / r.total_points) >= 0.75).length}
          </div>
          <div className="text-sm text-gray-500">Passed (≥75%)</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-gray-700">Section:</label>
          <select
            value={filterSection}
            onChange={e => setFilterSection(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="">All my sections</option>
            {sections.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-gray-700">Exam:</label>
          <select
            value={filterExam}
            onChange={e => setFilterExam(e.target.value)}
            disabled={examOptions.length === 0}
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="">All exams</option>
            {examOptions.map(title => (
              <option key={title} value={title}>{title}</option>
            ))}
          </select>
        </div>

        {(filterSection || filterExam) && displayed.length > 0 && (
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-800 font-medium border border-blue-200 hover:border-blue-400 px-3 py-1.5 rounded-lg transition-colors"
          >
            <PrintIcon />
            Print this view
          </button>
        )}

        <span className="ml-auto text-xs text-gray-400">
          {displayed.length} result{displayed.length !== 1 ? 's' : ''}
          {(filterSection || filterExam) && results.length !== displayed.length ? ` of ${results.length}` : ''}
        </span>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="px-6 py-10 text-center text-gray-400 text-sm">Loading...</div>
        ) : displayed.length === 0 ? (
          <div className="px-6 py-10 text-center text-gray-400 text-sm">
            {results.length === 0 ? 'No results yet for your assigned sections.' : 'No results match the selected filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-5 py-3 font-medium text-gray-600">Student</th>
                  <th className="text-left px-5 py-3 font-medium text-gray-600">Section</th>
                  <th className="text-left px-5 py-3 font-medium text-gray-600">Exam</th>
                  <th className="text-left px-5 py-3 font-medium text-gray-600">Score</th>
                  <th className="text-left px-5 py-3 font-medium text-gray-600">%</th>
                  <th className="text-left px-5 py-3 font-medium text-gray-600">Date</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {displayed.map(r => {
                  const pct = Math.round((r.score / r.total_points) * 100);
                  return (
                    <tr key={r.id} className="hover:bg-gray-50">
                      <td className="px-5 py-3 font-medium text-gray-900">{r.student_name}</td>
                      <td className="px-5 py-3 text-gray-600">{r.sections?.name ?? '—'}</td>
                      <td className="px-5 py-3 text-gray-600">{r.exams?.title ?? '—'}</td>
                      <td className="px-5 py-3 text-gray-600">{r.score}/{r.total_points}</td>
                      <td className="px-5 py-3">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                          pct >= 75 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                        }`}>
                          {pct}%
                        </span>
                      </td>
                      <td className="px-5 py-3 text-gray-400 text-xs whitespace-nowrap">
                        {new Date(r.submitted_at).toLocaleString()}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="flex items-center justify-end gap-3">
                          <button
                            onClick={() => openDetail(r.id)}
                            className="text-indigo-600 hover:text-indigo-800 text-xs font-semibold border border-indigo-300 hover:border-indigo-500 px-2 py-0.5 rounded-lg transition-colors"
                          >
                            Review
                          </button>
                          <button
                            onClick={() => printPaper(r.id)}
                            disabled={printing === r.id}
                            title="Print answer paper"
                            className="inline-flex items-center gap-1 text-blue-500 hover:text-blue-700 disabled:opacity-40 text-xs font-medium"
                          >
                            <PrintIcon />
                            {printing === r.id ? 'Loading…' : 'Paper'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Review Modal ───────────────────────────────────── */}
      {(detailLoading || detailResult) && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl my-8">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div>
                <h2 className="font-bold text-gray-900 text-lg">
                  {detailResult ? `${detailResult.studentName} — ${detailResult.examTitle}` : 'Loading…'}
                </h2>
                {detailResult && (
                  <p className="text-sm text-gray-500 mt-0.5">
                    Section: {detailResult.sectionName} · Score:{' '}
                    <strong>{detailResult.score}/{detailResult.totalPoints}</strong>{' '}
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                      (detailResult.score / detailResult.totalPoints) >= 0.75
                        ? 'bg-green-100 text-green-700'
                        : 'bg-red-100 text-red-700'
                    }`}>
                      {Math.round((detailResult.score / detailResult.totalPoints) * 100)}%
                    </span>
                  </p>
                )}
              </div>
              <button
                onClick={() => setDetailResult(null)}
                className="text-gray-400 hover:text-gray-600 text-2xl leading-none px-2"
              >
                ×
              </button>
            </div>

            {detailLoading && (
              <div className="px-6 py-12 text-center text-gray-400 text-sm">Loading answers…</div>
            )}

            {detailResult && (
              <>
                <div className="divide-y divide-gray-100 max-h-[65vh] overflow-y-auto">
                  {detailResult.breakdown.map((item) => (
                    <div
                      key={item.questionId}
                      className={`px-6 py-4 ${item.questionType === 'sa' ? 'bg-indigo-50/40' : ''}`}
                    >
                      <div className="flex items-start gap-3">
                        {/* Status indicator */}
                        <span className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mt-0.5 ${
                          item.earned === item.points
                            ? 'bg-green-100 text-green-700'
                            : item.earned > 0
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-red-100 text-red-700'
                        }`}>
                          {item.earned === item.points ? '✓' : item.earned > 0 ? '~' : '✗'}
                        </span>

                        <div className="flex-1 min-w-0">
                          {/* Question text + badges */}
                          <p className="text-sm font-medium text-gray-800 mb-1">
                            {item.number}. {item.questionText}
                            {item.questionType === 'sa' && (
                              <span className="ml-2 text-xs text-indigo-600 bg-indigo-100 px-1.5 py-0.5 rounded-full">Essay</span>
                            )}
                            {item.aiGraded && (
                              <span className="ml-1 text-xs text-purple-600 bg-purple-100 px-1.5 py-0.5 rounded-full">🤖 AI graded</span>
                            )}
                          </p>

                          {/* Student's answer */}
                          <div className="text-xs mb-1">
                            <span className="text-gray-500">Student: </span>
                            <span className={`font-medium ${
                              item.earned === item.points ? 'text-green-700'
                              : item.earned > 0 ? 'text-amber-700'
                              : 'text-red-600'
                            }`}>
                              {item.studentAnswer || <em className="text-gray-400">no answer</em>}
                            </span>
                          </div>

                          {/* Expected answer (show for wrong/partial) */}
                          {(item.questionType !== 'sa' || item.earned < item.points) && (
                            <div className="text-xs mb-1">
                              <span className="text-gray-500">Expected: </span>
                              <span className="text-green-700 font-medium">{item.correctAnswer}</span>
                            </div>
                          )}

                          {/* AI rationale */}
                          {item.rationale && (
                            <div className="text-xs text-purple-700 bg-purple-50 border border-purple-200 rounded-lg px-3 py-2 mt-2 mb-2">
                              💬 {item.rationale}
                            </div>
                          )}

                          {/* Essay score input */}
                          {item.questionType === 'sa' ? (
                            <div className="flex items-center gap-2 mt-2">
                              <span className="text-xs text-gray-500 font-medium">Score:</span>
                              <input
                                type="number"
                                min={0}
                                max={item.points}
                                value={overrideValues[item.questionId] ?? item.earned}
                                onChange={(e) =>
                                  setOverrideValues((prev) => ({ ...prev, [item.questionId]: e.target.value }))
                                }
                                className="w-16 border border-gray-300 rounded px-2 py-0.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                              <span className="text-xs text-gray-400">/ {item.points}</span>
                              <button
                                onClick={() => saveOverride(detailResult.id, item.questionId)}
                                disabled={overriding === item.questionId}
                                className="text-xs font-medium text-indigo-600 hover:text-indigo-800 border border-indigo-300 hover:border-indigo-500 px-2 py-0.5 rounded disabled:opacity-50"
                              >
                                {overriding === item.questionId ? 'Saving…' : 'Save'}
                              </button>
                            </div>
                          ) : (
                            <p className="text-xs text-gray-400 mt-1">
                              {item.earned}/{item.points} pt{item.points !== 1 ? 's' : ''}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between">
                  <p className="text-xs text-gray-400">
                    {detailResult.breakdown.filter(i => i.questionType === 'sa').length} essay question(s) —
                    adjust scores then click Save on each one.
                  </p>
                  <button
                    onClick={() => printPaper(detailResult.id)}
                    className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium"
                  >
                    <PrintIcon /> Print paper
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
