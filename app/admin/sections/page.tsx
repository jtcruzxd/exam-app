'use client';

import { useState, useEffect, useCallback } from 'react';

interface Section {
  id: string;
  name: string;
  mock_exam_mode: boolean;
  exam_duration_minutes: number | null;
  assigned_exam?: { exam_id: string; exams: { id: string; title: string } } | null;
  scheduled_open_at:  string | null;
  scheduled_close_at: string | null;
}

interface Exam {
  id: string;
  title: string;
}

/** Convert UTC ISO string from DB into local datetime-local input value (YYYY-MM-DDTHH:mm) */
function isoToLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Convert local datetime-local value to ISO string (treat as local time → UTC) */
function localInputToIso(value: string): string | null {
  if (!value) return null;
  return new Date(value).toISOString();
}

function formatSchedule(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function windowStatus(openAt: string | null, closeAt: string | null): React.ReactNode {
  const now = Date.now();
  if (!openAt && !closeAt) return <span className="text-xs text-gray-400">No schedule</span>;
  const open  = openAt  ? new Date(openAt).getTime()  : null;
  const close = closeAt ? new Date(closeAt).getTime() : null;

  if (open && now < open)
    return <span className="text-xs font-semibold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">⏳ Upcoming</span>;
  if (close && now > close)
    return <span className="text-xs font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">🔒 Closed</span>;
  return <span className="text-xs font-semibold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">🟢 Open</span>;
}

export default function SectionsPage() {
  const [sections, setSections]           = useState<Section[]>([]);
  const [exams, setExams]                 = useState<Exam[]>([]);
  const [globalDuration, setGlobalDuration] = useState(65);
  const [newName, setNewName]             = useState('');
  const [loading, setLoading]             = useState(false);
  const [error, setError]                 = useState('');
  const [success, setSuccess]             = useState('');

  // Which section's schedule panel is expanded
  const [expandedSchedule, setExpandedSchedule] = useState<string | null>(null);
  // Local draft schedule values keyed by sectionId
  const [scheduleDrafts, setScheduleDrafts] = useState<
    Record<string, { openAt: string; closeAt: string }>
  >({});

  const load = useCallback(async () => {
    const [secRes, examRes, settingsRes] = await Promise.all([
      fetch('/api/admin/sections'),
      fetch('/api/admin/exams'),
      fetch('/api/settings'),
    ]);
    if (secRes.ok)      setSections(await secRes.json());
    if (examRes.ok)     setExams(await examRes.json());
    if (settingsRes.ok) {
      const s = await settingsRes.json();
      setGlobalDuration(s.exam_duration_minutes ?? 65);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Seed schedule drafts whenever section data loads
  useEffect(() => {
    setScheduleDrafts((prev) => {
      const next = { ...prev };
      for (const s of sections) {
        if (!next[s.id]) {
          next[s.id] = {
            openAt:  isoToLocalInput(s.scheduled_open_at),
            closeAt: isoToLocalInput(s.scheduled_close_at),
          };
        }
      }
      return next;
    });
  }, [sections]);

  function flash(msg: string) {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 3000);
  }

  async function addSection(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const res  = await fetch('/api/sections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName }),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error); } else { setNewName(''); flash('Section added.'); load(); }
    setLoading(false);
  }

  async function deleteSection(id: string, name: string) {
    if (!confirm(`Delete section "${name}"? This will also remove its exam assignment and results.`)) return;
    await fetch(`/api/sections/${id}`, { method: 'DELETE' });
    flash('Section deleted.');
    load();
  }

  async function assignExam(sectionId: string, examId: string) {
    const draft = scheduleDrafts[sectionId] ?? { openAt: '', closeAt: '' };
    await fetch('/api/admin/section-exam', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sectionId,
        examId: examId || null,
        scheduledOpenAt:  localInputToIso(draft.openAt),
        scheduledCloseAt: localInputToIso(draft.closeAt),
      }),
    });
    flash('Assignment saved.');
    load();
  }

  async function saveSchedule(sectionId: string) {
    const draft = scheduleDrafts[sectionId] ?? { openAt: '', closeAt: '' };
    const openIso  = localInputToIso(draft.openAt);
    const closeIso = localInputToIso(draft.closeAt);

    if (openIso && closeIso && new Date(closeIso) <= new Date(openIso)) {
      setError('Close time must be after open time.');
      return;
    }

    const res = await fetch('/api/admin/section-exam', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sectionId,
        scheduledOpenAt:  openIso,
        scheduledCloseAt: closeIso,
      }),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error || 'Failed to save schedule.'); return; }
    flash('Schedule saved.');
    setExpandedSchedule(null);
    load();
  }

  async function clearSchedule(sectionId: string) {
    setScheduleDrafts((prev) => ({ ...prev, [sectionId]: { openAt: '', closeAt: '' } }));
    await fetch('/api/admin/section-exam', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sectionId, scheduledOpenAt: null, scheduledCloseAt: null }),
    });
    flash('Schedule cleared — exam is always open.');
    load();
  }

  async function toggleMock(sectionId: string, current: boolean) {
    await fetch(`/api/sections/${sectionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mock_exam_mode: !current }),
    });
    flash(`Mock mode ${!current ? 'enabled' : 'disabled'}.`);
    load();
  }

  async function saveDuration(sectionId: string, value: string) {
    const dur = value.trim() === '' ? null : Number(value);
    if (dur !== null && (isNaN(dur) || dur < 1 || dur > 480)) {
      setError('Duration must be between 1 and 480 minutes.');
      return;
    }
    await fetch(`/api/sections/${sectionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exam_duration_minutes: dur }),
    });
    flash('Duration saved.');
    load();
  }

  function updateDraft(sectionId: string, field: 'openAt' | 'closeAt', value: string) {
    setScheduleDrafts((prev) => ({
      ...prev,
      [sectionId]: { ...(prev[sectionId] ?? { openAt: '', closeAt: '' }), [field]: value },
    }));
  }

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Sections</h1>

      {/* Add section */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 mb-6">
        <h2 className="font-semibold text-gray-800 mb-3">Add Section</h2>
        <form onSubmit={addSection} className="flex gap-3">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. BSDC 1A"
            required
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button type="submit" disabled={loading}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50">
            Add
          </button>
        </form>
        {error && <p className="text-red-600 text-sm mt-2">{error}</p>}
      </div>

      {success && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-2 rounded-lg mb-4">{success}</div>
      )}

      {/* Sections list */}
      <div className="space-y-4">
        {sections.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm px-6 py-10 text-center text-gray-400 text-sm">
            No sections yet.
          </div>
        ) : (
          sections.map((s) => {
            const draft = scheduleDrafts[s.id] ?? { openAt: '', closeAt: '' };
            const isScheduleOpen = expandedSchedule === s.id;

            return (
              <div key={s.id} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                {/* Main row */}
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 px-5 py-4">
                  {/* Left: section info */}
                  <div className="space-y-3">
                    {/* Name + mock mode */}
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-semibold text-gray-900 text-base">{s.name}</span>
                      {s.mock_exam_mode && (
                        <span className="text-xs font-semibold text-amber-600 bg-amber-100 px-2 py-0.5 rounded-full">MOCK</span>
                      )}
                      {windowStatus(s.scheduled_open_at, s.scheduled_close_at)}
                    </div>

                    {/* Exam + duration row */}
                    <div className="flex flex-wrap items-center gap-4">
                      {/* Exam assignment */}
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-gray-500 font-medium">Exam</label>
                        <select
                          value={s.assigned_exam?.exam_id ?? ''}
                          onChange={(e) => assignExam(s.id, e.target.value)}
                          className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white max-w-[200px]"
                        >
                          <option value="">— No exam —</option>
                          {exams.map((ex) => (
                            <option key={ex.id} value={ex.id}>{ex.title}</option>
                          ))}
                        </select>
                      </div>

                      {/* Duration */}
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-gray-500 font-medium">Duration</label>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={1}
                            max={480}
                            defaultValue={s.exam_duration_minutes ?? ''}
                            placeholder={`${globalDuration}`}
                            onBlur={(e) => saveDuration(s.id, e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            className="w-20 border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <span className="text-xs text-gray-400">min</span>
                          {s.exam_duration_minutes !== null && (
                            <button
                              onClick={() => saveDuration(s.id, '')}
                              title="Reset to global default"
                              className="text-xs text-gray-400 hover:text-gray-600"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Mock mode toggle */}
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-gray-500 font-medium">Mock</label>
                        <button
                          type="button"
                          onClick={() => toggleMock(s.id, s.mock_exam_mode)}
                          aria-pressed={s.mock_exam_mode}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-blue-500 ${
                            s.mock_exam_mode ? 'bg-amber-500' : 'bg-gray-300'
                          }`}
                        >
                          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            s.mock_exam_mode ? 'translate-x-6' : 'translate-x-1'
                          }`} />
                        </button>
                      </div>
                    </div>

                    {/* Schedule summary */}
                    {(s.scheduled_open_at || s.scheduled_close_at) && (
                      <div className="text-xs text-gray-500 flex flex-wrap gap-3">
                        {s.scheduled_open_at && (
                          <span>🕐 Opens: <strong>{formatSchedule(s.scheduled_open_at)}</strong></span>
                        )}
                        {s.scheduled_close_at && (
                          <span>🔒 Closes: <strong>{formatSchedule(s.scheduled_close_at)}</strong></span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right: action buttons */}
                  <div className="flex items-start gap-2 flex-wrap md:flex-col md:items-end">
                    <button
                      onClick={() => setExpandedSchedule(isScheduleOpen ? null : s.id)}
                      disabled={!s.assigned_exam}
                      title={!s.assigned_exam ? 'Assign an exam first' : 'Set open/close schedule'}
                      className={`text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors ${
                        !s.assigned_exam
                          ? 'border-gray-200 text-gray-300 cursor-not-allowed'
                          : isScheduleOpen
                          ? 'border-blue-400 bg-blue-50 text-blue-700'
                          : 'border-gray-300 text-gray-600 hover:border-blue-400 hover:text-blue-600'
                      }`}
                    >
                      📅 {isScheduleOpen ? 'Close' : 'Set Schedule'}
                    </button>
                    <button
                      onClick={() => deleteSection(s.id, s.name)}
                      className="text-xs font-medium text-red-500 hover:text-red-700 px-3 py-1.5 rounded-lg border border-transparent hover:border-red-200 transition-colors"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* Schedule panel */}
                {isScheduleOpen && (
                  <div className="border-t border-gray-100 bg-blue-50/40 px-5 py-4">
                    <h3 className="text-sm font-semibold text-gray-800 mb-3">
                      📅 Exam Schedule — <span className="text-blue-700">{s.name}</span>
                    </h3>
                    <p className="text-xs text-gray-500 mb-4">
                      Set when the exam window opens and closes. Students outside this window will see a
                      countdown or a &ldquo;closed&rdquo; message. Leave both blank to keep the exam always open.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">
                          Open Date &amp; Time
                        </label>
                        <input
                          type="datetime-local"
                          value={draft.openAt}
                          onChange={(e) => updateDraft(s.id, 'openAt', e.target.value)}
                          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                        />
                        <p className="text-xs text-gray-400 mt-1">When students can first access the exam.</p>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">
                          Close Date &amp; Time
                        </label>
                        <input
                          type="datetime-local"
                          value={draft.closeAt}
                          onChange={(e) => updateDraft(s.id, 'closeAt', e.target.value)}
                          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                        />
                        <p className="text-xs text-gray-400 mt-1">After this, the exam locks automatically.</p>
                      </div>
                    </div>
                    <div className="flex gap-3 flex-wrap">
                      <button
                        onClick={() => saveSchedule(s.id)}
                        className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium px-4 py-2 rounded-lg"
                      >
                        Save Schedule
                      </button>
                      {(s.scheduled_open_at || s.scheduled_close_at) && (
                        <button
                          onClick={() => clearSchedule(s.id)}
                          className="text-xs font-medium text-gray-500 hover:text-gray-700 px-4 py-2 rounded-lg border border-gray-300 hover:border-gray-400"
                        >
                          Clear Schedule
                        </button>
                      )}
                      <button
                        onClick={() => setExpandedSchedule(null)}
                        className="text-xs text-gray-400 hover:text-gray-600 px-4 py-2"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
