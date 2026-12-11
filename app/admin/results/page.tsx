'use client';

import { useState, useEffect, useCallback } from 'react';
import { printReport, printStudentPaper, printAllPapers, StudentPaperData } from '@/lib/print-report';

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

export default function ResultsPage() {
  const [results, setResults] = useState<Result[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [filterSection, setFilterSection] = useState('');
  const [filterExam, setFilterExam] = useState('');
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [printing, setPrinting] = useState<string | null>(null);
  const [printingAll, setPrintingAll] = useState(false);
  const [flash, setFlash] = useState('');
  const [siteTitle, setSiteTitle] = useState('Examination System');

  const showFlash = (msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash(''), 3000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    const url = filterSection ? `/api/results?sectionId=${filterSection}` : '/api/results';
    const res = await fetch(url);
    if (res.ok) setResults(await res.json());
    setLoading(false);
  }, [filterSection]);

  useEffect(() => {
    fetch('/api/sections').then((r) => r.json()).then(setSections);
    fetch('/api/settings').then((r) => r.json()).then((d) => {
      if (d.site_title) setSiteTitle(d.site_title);
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  // Reset exam filter whenever the section changes so stale titles disappear
  useEffect(() => { setFilterExam(''); }, [filterSection]);

  // Unique exams from currently loaded results
  const examOptions = Array.from(
    new Map(
      results
        .filter((r) => r.exams?.title)
        .map((r) => [r.exams!.title, r.exams!.title])
    ).values()
  ).sort();

  // Apply exam filter on top of the section-filtered results
  const displayed = filterExam
    ? results.filter((r) => r.exams?.title === filterExam)
    : results;

  // Stats computed from the displayed (filtered) set
  const avgScore = displayed.length > 0
    ? (displayed.reduce((s, r) => s + (r.score / r.total_points) * 100, 0) / displayed.length).toFixed(1)
    : null;

  async function printOne(id: string) {
    setPrinting(id);
    try {
      const res = await fetch(`/api/results/${id}`);
      if (!res.ok) { showFlash('Could not load answer paper.'); return; }
      const data = await res.json();
      printStudentPaper(data, siteTitle);
    } finally {
      setPrinting(null);
    }
  }

  async function handlePrintAll() {
    if (displayed.length === 0) return;
    setPrintingAll(true);
    try {
      const papers: StudentPaperData[] = [];
      for (const r of displayed) {
        const res = await fetch(`/api/results/${r.id}`);
        if (res.ok) papers.push(await res.json());
      }
      printAllPapers(papers, siteTitle);
    } finally {
      setPrintingAll(false);
    }
  }

  async function deleteOne(id: string, name: string) {
    if (!confirm(`Delete result for "${name}"? This also resets their attempt so they could retake if needed.`)) return;
    setDeleting(id);
    const res = await fetch(`/api/results/${id}`, { method: 'DELETE' });
    if (res.ok) { showFlash('Result deleted.'); load(); }
    setDeleting(null);
  }

  async function clearSection() {
    const section = sections.find((s) => s.id === filterSection);
    if (!confirm(`Clear ALL results for section "${section?.name}"? This cannot be undone.`)) return;
    const res = await fetch(`/api/results?sectionId=${filterSection}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) { showFlash(`Cleared ${data.deleted} result(s) for ${section?.name}.`); load(); }
  }

  async function clearAll() {
    if (!confirm('Clear ALL results for every section? This cannot be undone.')) return;
    const res = await fetch('/api/results', { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) { showFlash(`Cleared ${data.deleted} result(s).`); load(); }
  }

  function handlePrint() {
    const sectionName = filterSection
      ? (sections.find((s) => s.id === filterSection)?.name ?? null)
      : null;
    printReport({ results: displayed, sectionName, siteTitle });
  }

  const PrintIcon = () => (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
    </svg>
  );

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Results</h1>
        <div className="flex items-center gap-3">
          {displayed.length > 0 && (
            <>
              <button
                onClick={handlePrintAll}
                disabled={printingAll}
                className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
              >
                <PrintIcon />
                {printingAll ? `Loading ${displayed.length} papers…` : 'Print All Papers'}
              </button>
              <button
                onClick={handlePrint}
                className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
              >
                <PrintIcon />
                Print Record
              </button>
            </>
          )}
          <button
            onClick={clearAll}
            className="border border-red-300 text-red-600 hover:bg-red-50 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            Clear all results
          </button>
        </div>
      </div>

      {flash && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-2.5 rounded-lg mb-5">
          {flash}
        </div>
      )}

      {/* Stats — computed from the filtered display set */}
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
            {displayed.filter((r) => (r.score / r.total_points) >= 0.75).length}
          </div>
          <div className="text-sm text-gray-500">Passed (≥75%)</div>
        </div>
      </div>

      {/* Filters row */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        {/* Section filter */}
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-gray-700">Section:</label>
          <select
            value={filterSection}
            onChange={(e) => setFilterSection(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="">All sections</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        {/* Exam filter — built from whatever is currently loaded */}
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-gray-700">Exam:</label>
          <select
            value={filterExam}
            onChange={(e) => setFilterExam(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            disabled={examOptions.length === 0}
          >
            <option value="">All exams</option>
            {examOptions.map((title) => (
              <option key={title} value={title}>{title}</option>
            ))}
          </select>
        </div>

        {/* Active filter badges + per-filter actions */}
        {(filterSection || filterExam) && displayed.length > 0 && (
          <div className="flex items-center gap-2 ml-1">
            <button
              onClick={handlePrintAll}
              disabled={printingAll}
              className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:text-indigo-800 font-medium border border-indigo-200 hover:border-indigo-400 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-60"
            >
              <PrintIcon />
              {printingAll ? 'Loading…' : 'Print all papers'}
            </button>
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-800 font-medium border border-blue-200 hover:border-blue-400 px-3 py-1.5 rounded-lg transition-colors"
            >
              <PrintIcon />
              Print record
            </button>
            {filterSection && !filterExam && (
              <button
                onClick={clearSection}
                className="text-sm text-red-500 hover:text-red-700 font-medium border border-red-200 hover:border-red-400 px-3 py-1.5 rounded-lg transition-colors"
              >
                Clear this section
              </button>
            )}
          </div>
        )}

        {/* Result count badge */}
        <span className="ml-auto text-xs text-gray-400">
          {displayed.length} result{displayed.length !== 1 ? 's' : ''}
          {(filterSection || filterExam) && results.length !== displayed.length
            ? ` of ${results.length}` : ''}
        </span>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="px-6 py-10 text-center text-gray-400 text-sm">Loading…</div>
        ) : displayed.length === 0 ? (
          <div className="px-6 py-10 text-center text-gray-400 text-sm">
            {results.length === 0 ? 'No results yet.' : 'No results match the selected filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[700px]">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-5 py-3 font-medium text-gray-600">Student</th>
                <th className="text-left px-5 py-3 font-medium text-gray-600">Username</th>
                <th className="text-left px-5 py-3 font-medium text-gray-600">Section</th>
                <th className="text-left px-5 py-3 font-medium text-gray-600">Exam</th>
                <th className="text-left px-5 py-3 font-medium text-gray-600">Score</th>
                <th className="text-left px-5 py-3 font-medium text-gray-600">%</th>
                <th className="text-left px-5 py-3 font-medium text-gray-600">Date</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {displayed.map((r) => {
                const pct = Math.round((r.score / r.total_points) * 100);
                return (
                  <tr key={r.id} className={deleting === r.id ? 'opacity-40' : ''}>
                    <td className="px-5 py-3 font-medium text-gray-900">{r.student_name}</td>
                    <td className="px-5 py-3 text-gray-500 text-xs">{r.student_username ?? '—'}</td>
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
                    <td className="px-5 py-3 text-gray-400 text-xs">
                      {new Date(r.submitted_at).toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-3">
                        <button
                          onClick={() => printOne(r.id)}
                          disabled={printing === r.id}
                          title="Print answer paper"
                          className="text-blue-500 hover:text-blue-700 disabled:opacity-40 text-xs font-medium"
                        >
                          {printing === r.id ? 'Loading…' : 'Print'}
                        </button>
                        <button
                          onClick={() => deleteOne(r.id, r.student_name)}
                          disabled={deleting === r.id}
                          className="text-red-500 hover:text-red-700 disabled:opacity-40 text-xs font-medium"
                        >
                          Delete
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
    </div>
  );
}
