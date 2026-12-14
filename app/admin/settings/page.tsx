'use client';

import { useState, useEffect, useCallback } from 'react';

interface MigrationStatus {
  name: string;
  applied: boolean;
}

export default function SettingsPage() {
  const [title, setTitle]           = useState('');
  const [description, setDescription] = useState('');
  const [duration, setDuration]     = useState(65);
  const [saving, setSaving]         = useState(false);
  const [success, setSuccess]       = useState('');
  const [error, setError]           = useState('');

  // Migrations
  const [migrations, setMigrations]       = useState<MigrationStatus[]>([]);
  const [migrating, setMigrating]         = useState(false);
  const [migrateResult, setMigrateResult] = useState<string[]>([]);
  const [migrateError, setMigrateError]   = useState('');

  useEffect(() => {
    fetch('/api/settings').then((r) => r.json()).then((d) => {
      setTitle(d.site_title ?? '');
      setDescription(d.site_description ?? '');
      setDuration(d.exam_duration_minutes ?? 65);
    });
  }, []);

  const loadMigrations = useCallback(async () => {
    const res = await fetch('/api/admin/migrate');
    if (res.ok) {
      const data = await res.json();
      setMigrations(data.migrations ?? []);
    }
  }, []);

  useEffect(() => { loadMigrations(); }, [loadMigrations]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        site_title: title,
        site_description: description,
        exam_duration_minutes: duration,
      }),
    });
    if (res.ok) {
      setSuccess('Settings saved.');
      setTimeout(() => setSuccess(''), 4000);
    } else {
      const d = await res.json();
      setError(d.error);
    }
    setSaving(false);
  }

  async function runMigrations() {
    setMigrating(true);
    setMigrateResult([]);
    setMigrateError('');
    const res = await fetch('/api/admin/migrate', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) { setMigrateError(data.error || 'Migration failed.'); }
    else { setMigrateResult(data.applied); loadMigrations(); }
    setMigrating(false);
  }

  const allApplied = migrations.length > 0 && migrations.every((m) => m.applied);

  return (
    <div className="max-w-lg space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Site Settings</h1>

      {success && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-2 rounded-lg">{success}</div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2 rounded-lg">{error}</div>
      )}

      {/* ── Database Migrations ───────────────────────────── */}
      <div className={`rounded-2xl border p-5 ${allApplied ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-300'}`}>
        <h2 className={`font-semibold mb-3 flex items-center gap-2 ${allApplied ? 'text-green-800' : 'text-amber-800'}`}>
          {allApplied ? '✅' : '⚠️'} Database Migrations
        </h2>
        <div className="space-y-1.5 mb-4">
          {migrations.map((m) => (
            <div key={m.name} className="flex items-center gap-2 text-sm">
              <span className={m.applied ? 'text-green-600' : 'text-amber-600'}>
                {m.applied ? '●' : '○'}
              </span>
              <span className={m.applied ? 'text-green-700' : 'text-amber-700 font-medium'}>
                {m.name}
              </span>
              <span className={`text-xs px-1.5 py-0.5 rounded-full ${m.applied ? 'bg-green-100 text-green-600' : 'bg-amber-100 text-amber-600'}`}>
                {m.applied ? 'applied' : 'pending'}
              </span>
            </div>
          ))}
        </div>

        {migrateResult.length > 0 && (
          <div className="bg-green-100 border border-green-200 rounded-lg px-3 py-2 mb-3">
            {migrateResult.map((r, i) => (
              <p key={i} className="text-xs text-green-700">✓ {r}</p>
            ))}
          </div>
        )}
        {migrateError && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">
            <p className="text-xs text-red-600">{migrateError}</p>
          </div>
        )}

        {!allApplied && (
          <button
            onClick={runMigrations}
            disabled={migrating}
            className="bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
          >
            {migrating ? 'Applying…' : 'Apply Pending Migrations'}
          </button>
        )}
        {allApplied && (
          <p className="text-xs text-green-600">All migrations are up to date.</p>
        )}
      </div>

      {/* Info box about mock mode */}
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5">
        <h2 className="font-semibold text-blue-800 mb-1 flex items-center gap-2">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 110 20A10 10 0 0112 2z" />
          </svg>
          Mock Exam Mode is now per section
        </h2>
        <p className="text-sm text-blue-700">
          Go to <strong>Sections</strong> to enable mock mode and set a custom duration for each section individually.
          This lets different sections take practice or real exams at the same time.
        </p>
      </div>

      {/* Landing page + global defaults */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
        <h2 className="font-semibold text-gray-800 mb-4">Landing Page &amp; Global Defaults</h2>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">System Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g. Final Examination System"
            />
            <p className="text-xs text-gray-400 mt-1">Shown as the main heading on the student portal.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Exam Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              rows={3}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              placeholder="e.g. Register with your section to begin."
            />
            <p className="text-xs text-gray-400 mt-1">Shown as a subtitle on the student portal.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Default Exam Duration (minutes)
            </label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                min={1}
                max={480}
                required
                className="w-28 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-500">minutes</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">
              Applied to all sections unless a custom duration is set on the Sections page.
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-5 py-2.5 rounded-lg disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </form>
      </div>
    </div>
  );
}
