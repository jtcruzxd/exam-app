'use client';

import { useState, useEffect, useCallback } from 'react';

// ── Examiners ────────────────────────────────────────────────
interface ExaminerSection {
  section_id: string;
  sections: { id: string; name: string } | null;
}
interface Examiner {
  id: string;
  username: string;
  created_at: string;
  examiner_sections: ExaminerSection[];
}

// ── Students ─────────────────────────────────────────────────
interface Student {
  id: string;
  username: string;
  full_name: string | null;
  created_at: string;
  section_id: string | null;
  section_name: string | null;
  override_exam_id: string | null;
  override_exam_title: string | null;
  result_id: string | null;
  score: number | null;
  total_points: number | null;
  submitted_at: string | null;
  exam_started_at: string | null;
  exam_title: string | null;
  violations: number | null;
  violation_submitted: boolean | null;
  allow_retake: boolean | null;
}

interface Exam {
  id: string;
  title: string;
}

interface Section {
  id: string;
  name: string;
}

type Tab = 'examiners' | 'students';

export default function UsersPage() {
  const [tab, setTab] = useState<Tab>('students');

  // ── Examiners state ───────────────────────────────────────
  const [examiners, setExaminers] = useState<Examiner[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [exUsername, setExUsername] = useState('');
  const [exPassword, setExPassword] = useState('');
  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // ── Students state ────────────────────────────────────────
  const [students, setStudents] = useState<Student[]>([]);
  const [exams, setExams]       = useState<Exam[]>([]);
  const [studentFilter, setStudentFilter] = useState('');
  const [resetting, setResetting] = useState<string | null>(null);
  const [resuming, setResuming]   = useState<string | null>(null);
  const [retaking, setRetaking]   = useState<string | null>(null);

  // ── Shared ────────────────────────────────────────────────
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [usersRes, secRes, studRes, examRes] = await Promise.all([
      fetch('/api/admin/users'),
      fetch('/api/sections'),
      fetch('/api/admin/students'),
      fetch('/api/admin/exams'),
    ]);
    if (usersRes.ok) setExaminers(await usersRes.json());
    if (secRes.ok) setSections(await secRes.json());
    if (studRes.ok) setStudents(await studRes.json());
    if (examRes.ok) setExams(await examRes.json());
  }, []);

  useEffect(() => { load(); }, [load]);

  function flash(msg: string, isError = false) {
    if (isError) { setError(msg); setTimeout(() => setError(''), 4000); }
    else { setSuccess(msg); setTimeout(() => setSuccess(''), 3000); }
  }

  // ── Examiners logic ───────────────────────────────────────
  function toggleSection(id: string) {
    setSelectedSections((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  }

  async function createExaminer(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const res = await fetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: exUsername, password: exPassword, sectionIds: selectedSections }),
    });
    const data = await res.json();
    if (!res.ok) { flash(data.error, true); }
    else {
      setExUsername(''); setExPassword(''); setSelectedSections([]); setShowForm(false);
      flash('Examiner created.');
      load();
    }
    setSaving(false);
  }

  async function deleteExaminer(id: string, name: string) {
    if (!confirm(`Delete examiner "${name}"?`)) return;
    await fetch(`/api/admin/users/${id}`, { method: 'DELETE' });
    flash('Examiner deleted.');
    load();
  }

  // ── Students logic ────────────────────────────────────────
  async function deleteStudent(id: string, name: string) {
    if (!confirm(`Delete student "${name}"? This will also remove their exam result and attempt record.`)) return;
    await fetch(`/api/admin/students/${id}`, { method: 'DELETE' });
    flash('Student deleted.');
    load();
  }

  async function resetAttempt(id: string, name: string) {
    if (!confirm(`Reset attempt for "${name}"? This clears their result and allows them to retake the exam from scratch.`)) return;
    setResetting(id);
    const res = await fetch(`/api/admin/students/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset-attempt' }),
    });
    const data = await res.json();
    if (!res.ok) { flash(data.error || 'Reset failed.', true); }
    else { flash(`Attempt reset for ${name}. They can now retake the exam.`); load(); }
    setResetting(null);
  }

  async function resumeAfterViolation(id: string, name: string) {
    if (!confirm(`Resume exam for "${name}"? Their violations will be cleared and they will continue from where they left off.`)) return;
    setResuming(id);
    const res = await fetch(`/api/admin/students/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset-violations' }),
    });
    const data = await res.json();
    if (!res.ok) { flash(data.error || 'Resume failed.', true); }
    else { flash(`${name} can now continue their exam from where they left off.`); load(); }
    setResuming(null);
  }

  async function allowRetake(id: string, name: string) {
    if (!confirm(`Allow retake for "${name}"? They will be able to take the exam again. Their current result will be cleared once they start.`)) return;
    setRetaking(id);
    const res = await fetch(`/api/admin/students/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'allow-retake' }),
    });
    const data = await res.json();
    if (!res.ok) { flash(data.error || 'Failed.', true); }
    else { flash(`Retake granted for ${name}. Their old result will clear automatically when they log in.`); load(); }
    setRetaking(null);
  }

  async function assignExam(studentId: string, examId: string | null) {
    const res = await fetch(`/api/admin/students/${studentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'assign-exam', examId: examId || null }),
    });
    const data = await res.json();
    if (!res.ok) { flash(data.error || 'Failed to assign exam.', true); }
    else { flash(examId ? 'Exam assigned to student.' : 'Exam override cleared.'); load(); }
  }

  const filteredStudents = students.filter((s) => {
    if (!studentFilter) return true;
    const q = studentFilter.toLowerCase();
    return (
      s.username.toLowerCase().includes(q) ||
      (s.full_name ?? '').toLowerCase().includes(q) ||
      (s.section_name ?? '').toLowerCase().includes(q)
    );
  });

  const studentsWithResult = students.filter((s) => s.submitted_at !== null).length;
  const studentsPending = students.filter((s) => s.submitted_at === null && s.exam_started_at !== null).length;
  const studentsWithViolations = students.filter((s) => (s.violations ?? 0) > 0).length;

  return (
    <div className="w-full">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Users</h1>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 bg-gray-100 rounded-xl p-1 w-fit">
        <button
          onClick={() => setTab('students')}
          className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
            tab === 'students' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Students
          {students.length > 0 && (
            <span className="ml-2 bg-blue-100 text-blue-700 text-xs font-semibold px-1.5 py-0.5 rounded-full">
              {students.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setTab('examiners')}
          className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
            tab === 'examiners' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Examiners
          {examiners.length > 0 && (
            <span className="ml-2 bg-gray-200 text-gray-600 text-xs font-semibold px-1.5 py-0.5 rounded-full">
              {examiners.length}
            </span>
          )}
        </button>
      </div>

      {/* Flash messages */}
      {success && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-2 rounded-lg mb-4">{success}</div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-2 rounded-lg mb-4">{error}</div>
      )}

      {/* ── STUDENTS TAB ─────────────────────────────────── */}
      {tab === 'students' && (
        <div className="space-y-5">
          {/* Stats */}
          <div className="grid grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
              <div className="text-2xl font-bold text-gray-900">{students.length}</div>
              <div className="text-sm text-gray-500">Registered</div>
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
              <div className="text-2xl font-bold text-green-600">{studentsWithResult}</div>
              <div className="text-sm text-gray-500">Submitted</div>
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
              <div className="text-2xl font-bold text-amber-500">{studentsPending}</div>
              <div className="text-sm text-gray-500">In progress</div>
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
              <div className="text-2xl font-bold text-red-500">{studentsWithViolations}</div>
              <div className="text-sm text-gray-500">With violations</div>
            </div>
          </div>

          {/* Search */}
          <div className="flex items-center gap-3">
            <input
              type="search"
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
              placeholder="Search by name, username, or section…"
              className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-72 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {studentFilter && (
              <button onClick={() => setStudentFilter('')} className="text-xs text-gray-400 hover:text-gray-600">
                Clear
              </button>
            )}
            <span className="text-xs text-gray-400 ml-auto">{filteredStudents.length} shown</span>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            {filteredStudents.length === 0 ? (
              <div className="px-6 py-10 text-center text-gray-400 text-sm">
                {students.length === 0 ? 'No students have registered yet.' : 'No students match your search.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[900px]">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Full Name</th>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Username</th>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Section</th>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Exam</th>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Status</th>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Score</th>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Registered</th>
                    <th className="px-5 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredStudents.map((s) => {
                    const hasResult = s.submitted_at !== null;
                    const inProgress = !hasResult && s.exam_started_at !== null;
                    const pct = hasResult && s.total_points
                      ? Math.round((s.score! / s.total_points) * 100)
                      : null;
                    const passed = pct !== null && pct >= 75;
                    const vCount = s.violations ?? 0;
                    const isResetting = resetting === s.id;
                    const isResuming  = resuming  === s.id;
                    const isRetaking  = retaking  === s.id;
                    // Violation-stopped: has a result from auto-submit AND violation_submitted flag
                    const violationStopped = s.violation_submitted === true;
                    // Retake pending: admin already marked allow_retake but student hasn't logged in yet
                    const retakePending = s.allow_retake === true;
                    // Can reset (full retake) if they have a result or active attempt (and not violation-stopped)
                    const canReset = (hasResult || inProgress) && !violationStopped && !retakePending;
                    const canResume = violationStopped;
                    // Can grant retake if they finished normally (not violation-stopped, not already pending)
                    const canRetake = hasResult && !violationStopped && !retakePending;

                    return (
                      <tr key={s.id} className="hover:bg-gray-50">
                        <td className="px-5 py-3 font-medium text-gray-900">
                          {s.full_name || '—'}
                        </td>
                        <td className="px-5 py-3 text-gray-500 text-xs">{s.username}</td>
                        <td className="px-5 py-3">
                          {s.section_name ? (
                            <span className="bg-blue-100 text-blue-700 text-xs font-medium px-2 py-0.5 rounded-full">
                              {s.section_name}
                            </span>
                          ) : (
                            <span className="text-gray-300 text-xs">—</span>
                          )}
                        </td>
                        {/* Per-student exam override */}
                        <td className="px-5 py-3">
                          <select
                            value={s.override_exam_id ?? ''}
                            onChange={(e) => assignExam(s.id, e.target.value || null)}
                            className="border border-gray-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white max-w-[180px]"
                            title="Override the section exam for this student"
                          >
                            <option value="">— Section default —</option>
                            {exams.map((ex) => (
                              <option key={ex.id} value={ex.id}>{ex.title}</option>
                            ))}
                          </select>
                          {s.override_exam_id && (
                            <p className="text-xs text-blue-600 mt-0.5 font-medium">▲ Override active</p>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex flex-col gap-1">
                            {hasResult ? (
                              <span className="inline-flex items-center gap-1 bg-green-100 text-green-700 text-xs font-semibold px-2 py-0.5 rounded-full w-fit">
                                <span className="w-1.5 h-1.5 bg-green-500 rounded-full" />
                                Submitted
                              </span>
                            ) : inProgress ? (
                              <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-700 text-xs font-semibold px-2 py-0.5 rounded-full w-fit">
                                <span className="w-1.5 h-1.5 bg-amber-400 rounded-full animate-pulse" />
                                In progress
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 bg-gray-100 text-gray-500 text-xs font-semibold px-2 py-0.5 rounded-full w-fit">
                                <span className="w-1.5 h-1.5 bg-gray-400 rounded-full" />
                                Not started
                              </span>
                            )}
                            {/* Violation badge */}
                            {vCount > 0 && (
                              <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full w-fit ${
                                violationStopped
                                  ? 'bg-red-200 text-red-700'
                                  : 'bg-red-100 text-red-600'
                              }`}>
                                {violationStopped ? '🚫' : '⚠'} {vCount} violation{vCount !== 1 ? 's' : ''}
                                {violationStopped && ' — stopped'}
                              </span>
                            )}
                            {/* Retake pending badge */}
                            {retakePending && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full w-fit bg-purple-100 text-purple-700">
                                🔄 Retake granted
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          {hasResult ? (
                            <div className="flex items-center gap-2">
                              <span className="text-gray-900 font-medium">
                                {s.score}/{s.total_points}
                              </span>
                              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                                passed ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                              }`}>
                                {pct}%
                              </span>
                            </div>
                          ) : (
                            <span className="text-gray-300 text-xs">—</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-gray-400 text-xs">
                          {new Date(s.created_at).toLocaleDateString()}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="flex items-center justify-end gap-3">
                            {/* Resume — violation-stopped student continues where they left off */}
                            {canResume && (
                              <button
                                onClick={() => resumeAfterViolation(s.id, s.full_name || s.username)}
                                disabled={isResuming}
                                title="Clear violations and let student continue their exam"
                                className="text-orange-500 hover:text-orange-700 disabled:opacity-40 text-xs font-semibold border border-orange-300 hover:border-orange-500 px-2 py-0.5 rounded-lg transition-colors"
                              >
                                {isResuming ? 'Resuming…' : '▶ Resume'}
                              </button>
                            )}
                            {/* Allow Retake — student who finished normally can take exam again */}
                            {canRetake && (
                              <button
                                onClick={() => allowRetake(s.id, s.full_name || s.username)}
                                disabled={isRetaking}
                                title="Allow this student to retake the exam (failed / missed)"
                                className="text-purple-600 hover:text-purple-800 disabled:opacity-40 text-xs font-semibold border border-purple-300 hover:border-purple-500 px-2 py-0.5 rounded-lg transition-colors"
                              >
                                {isRetaking ? 'Granting…' : '🔄 Retake'}
                              </button>
                            )}
                            {/* Reset — full retake from scratch */}
                            {canReset && (
                              <button
                                onClick={() => resetAttempt(s.id, s.full_name || s.username)}
                                disabled={isResetting}
                                title="Clear result and allow full retake"
                                className="text-blue-500 hover:text-blue-700 disabled:opacity-40 text-xs font-medium"
                              >
                                {isResetting ? 'Resetting…' : 'Reset'}
                              </button>
                            )}
                            <button
                              onClick={() => deleteStudent(s.id, s.full_name || s.username)}
                              className="text-red-500 hover:text-red-700 text-xs font-medium"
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
      )}

      {/* ── EXAMINERS TAB ────────────────────────────────── */}
      {tab === 'examiners' && (
        <div className="space-y-5">
          <div className="flex justify-end">
            <button
              onClick={() => setShowForm(!showForm)}
              className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg"
            >
              + Add Examiner
            </button>
          </div>

          {showForm && (
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
              <h2 className="font-semibold text-gray-800 mb-4">New Examiner Account</h2>
              <form onSubmit={createExaminer} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Username</label>
                    <input type="text" value={exUsername} onChange={(e) => setExUsername(e.target.value)}
                      required placeholder="e.g. teacher_santos"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
                    <input type="password" value={exPassword} onChange={(e) => setExPassword(e.target.value)}
                      required minLength={8} placeholder="Min. 8 characters"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Assign Sections</label>
                  <div className="flex flex-wrap gap-2">
                    {sections.map((s) => (
                      <button key={s.id} type="button" onClick={() => toggleSection(s.id)}
                        className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                          selectedSections.includes(s.id)
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-gray-700 border-gray-300 hover:border-blue-400'
                        }`}>
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-3">
                  <button type="submit" disabled={saving}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50">
                    {saving ? 'Creating...' : 'Create Examiner'}
                  </button>
                  <button type="button" onClick={() => setShowForm(false)}
                    className="text-sm text-gray-600 hover:text-gray-900 px-4 py-2">Cancel</button>
                </div>
              </form>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            {examiners.length === 0 ? (
              <div className="px-6 py-10 text-center text-gray-400 text-sm">No examiners yet.</div>
            ) : (
              <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[500px]">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Username</th>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Sections</th>
                    <th className="text-left px-5 py-3 font-medium text-gray-600">Created</th>
                    <th className="px-5 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {examiners.map((ex) => (
                    <tr key={ex.id}>
                      <td className="px-5 py-3 font-medium text-gray-900">{ex.username}</td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-1">
                          {ex.examiner_sections.length === 0 ? (
                            <span className="text-gray-400 text-xs">None assigned</span>
                          ) : (
                            ex.examiner_sections.map((es) => (
                              <span key={es.section_id}
                                className="bg-blue-100 text-blue-700 text-xs font-medium px-2 py-0.5 rounded-full">
                                {es.sections?.name}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-gray-400 text-xs">
                        {new Date(ex.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button onClick={() => deleteExaminer(ex.id, ex.username)}
                          className="text-red-500 hover:text-red-700 text-xs font-medium">
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
