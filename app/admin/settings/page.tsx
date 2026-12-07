'use client';

import { useState, useEffect } from 'react';

export default function SettingsPage() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mockMode, setMockMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingMock, setTogglingMock] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/settings').then((r) => r.json()).then((d) => {
      setTitle(d.site_title ?? '');
      setDescription(d.site_description ?? '');
      setMockMode(d.mock_exam_mode ?? false);
    });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site_title: title, site_description: description, mock_exam_mode: mockMode }),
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

  async function toggleMockMode() {
    setTogglingMock(true);
    const next = !mockMode;
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mock_exam_mode: next }),
    });
    if (res.ok) {
      setMockMode(next);
      setSuccess(next ? 'Mock Exam Mode enabled.' : 'Mock Exam Mode disabled.');
      setTimeout(() => setSuccess(''), 4000);
    }
    setTogglingMock(false);
  }

  return (
    <div className="max-w-lg space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Site Settings</h1>

      {success && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-2 rounded-lg">{success}</div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2 rounded-lg">{error}</div>
      )}

      {/* ── Mock Exam Mode toggle ──────────────────────────── */}
      <div className={`rounded-2xl border shadow-sm p-6 ${mockMode ? 'bg-amber-50 border-amber-300' : 'bg-white border-gray-200'}`}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold text-gray-800 mb-1 flex items-center gap-2">
              Mock Exam Mode
              {mockMode && (
                <span className="text-xs font-semibold bg-amber-200 text-amber-800 px-2 py-0.5 rounded-full">
                  ON
                </span>
              )}
            </h2>
            <p className="text-sm text-gray-500 leading-relaxed">
              When enabled, students can retake the exam as many times as they want and will see their score
              and correct answers immediately after submitting. Turn this off for the actual exam.
            </p>
          </div>
          {/* Toggle switch */}
          <button
            type="button"
            onClick={toggleMockMode}
            disabled={togglingMock}
            aria-pressed={mockMode}
            className={`flex-shrink-0 relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-60 ${
              mockMode ? 'bg-amber-500' : 'bg-gray-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                mockMode ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {mockMode && (
          <div className="mt-4 bg-amber-100 rounded-xl px-4 py-3 text-sm text-amber-800">
            <strong>Active:</strong> Students are currently in mock exam mode. They can retake freely and see correct answers.
            Remember to turn this off before the real exam.
          </div>
        )}
      </div>

      {/* ── Landing page content ───────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
        <h2 className="font-semibold text-gray-800 mb-4">Landing Page Content</h2>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">System Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g. Grade 3 Examination System"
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
              placeholder="e.g. Please select your section and enter your name to begin."
            />
            <p className="text-xs text-gray-400 mt-1">Shown as a subtitle under the system title.</p>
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
