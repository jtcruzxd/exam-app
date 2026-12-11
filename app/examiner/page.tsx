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

  // Reset exam filter when section changes
  useEffect(() => { setFilterExam(''); }, [filterSection]);

  // Unique exam titles from loaded results
  const examOptions = Array.from(
    new Map(results.filter(r => r.exams?.title).map(r => [r.exams!.title, r.exams!.title])).values()
  ).sort();

  // Apply exam filter client-side
  const displayed = filterExam ? results.filter(r => r.exams?.title === filterExam) : results;

  const avgScore = displayed.length > 0
    ? (displayed.reduce((s, r) => s + (r.score / r.total_points) * 100, 0) / displayed.length).toFixed(1)
    : null;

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
      if (!res.ok) { alert('Could not load answer paper.'); return; }
      const data: StudentPaperData = await res.json();
      printStudentPaper(data, siteTitle);
    } finally {
      setPrinting(null);
    }
  }

  const PrintIcon = () => (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
    </svg>
  );

  return (
    <div className="max-w-4xl">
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
        {/* Section filter */}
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

        {/* Exam (subject) filter */}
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

        {/* Per-filter print button */}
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
            <table className="w-full text-sm min-w-[640px]">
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
                        <button
                          onClick={() => printPaper(r.id)}
                          disabled={printing === r.id}
                          title="Print answer paper"
                          className="inline-flex items-center gap-1 text-blue-500 hover:text-blue-700 disabled:opacity-40 text-xs font-medium"
                        >
                          <PrintIcon />
                          {printing === r.id ? 'Loading…' : 'Paper'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
