'use client';

import { useState, useEffect, FormEvent } from 'react';
import { useRouter } from 'next/navigation';

interface Settings {
  site_title: string;
  site_description: string;
}

interface Section {
  id: string;
  name: string;
}

type Mode = 'register' | 'login';

export default function LandingPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('register');
  const [success, setSuccess] = useState('');
  const [settings, setSettings] = useState<Settings>({
    site_title: 'Examination System',
    site_description: 'Register with your name and section to take your exam.',
  });
  const [sections, setSections] = useState<Section[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedSection, setSelectedSection] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        // If a student is already logged in, go straight to their exam.
        const meRes = await fetch('/api/auth/me');
        if (meRes.ok) {
          const me = await meRes.json();
          if (me.role === 'student') {
            router.replace('/exam');
            return;
          }
        }

        const [settingsRes, sectionsRes] = await Promise.all([
          fetch('/api/settings'),
          fetch('/api/sections'),
        ]);
        const settingsData = await settingsRes.json();
        const sectionsData = await sectionsRes.json();
        if (settingsRes.ok) setSettings(settingsData);
        if (sectionsRes.ok) setSections(sectionsData);
      } catch {
        // fallback to defaults
      } finally {
        setDataLoading(false);
      }
    }
    loadData();
  }, [router]);

  function switchMode(next: Mode) {
    setMode(next);
    setError('');
    setSuccess('');
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!username.trim()) {
      setError('Please choose a username.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!selectedSection) {
      setError('Please select your section.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          username,
          password,
          sectionId: selectedSection,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Registration failed.');
        setLoading(false);
        return;
      }
      // Registered — but do NOT start the exam. The countdown starts at login.
      setPassword('');
      setConfirmPassword('');
      setSuccess(
        `You're registered, ${data.username}! Your section is ${data.section}. ` +
        'Log in below when you are ready — the 65-minute timer starts the moment you log in.'
      );
      setMode('login');
      setLoading(false);
    } catch {
      setError('Network error. Please try again.');
      setLoading(false);
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!username.trim() || !password) {
      setError('Please enter your username and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Login failed.');
        setLoading(false);
        return;
      }
      if (data.role === 'student') {
        router.push('/exam');
      } else {
        // Staff accounts use the staff login page
        setError('This is a staff account. Please use the staff sign-in page.');
        setLoading(false);
      }
    } catch {
      setError('Network error. Please try again.');
      setLoading(false);
    }
  }

  const inputClass =
    'w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Card */}
        <div className="bg-white rounded-2xl shadow-md border border-gray-100 overflow-hidden">
          {/* Top banner */}
          <div className="bg-blue-600 px-8 py-8 text-white text-center">
            <div className="inline-flex items-center justify-center w-14 h-14 bg-white/20 rounded-2xl mb-4">
              <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 2 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            {dataLoading ? (
              <div className="space-y-2">
                <div className="h-6 bg-white/20 rounded animate-pulse mx-auto w-48" />
                <div className="h-4 bg-white/20 rounded animate-pulse mx-auto w-64" />
              </div>
            ) : (
              <>
                <h1 className="text-2xl font-bold">{settings.site_title}</h1>
                <p className="text-blue-100 text-sm mt-2">{settings.site_description}</p>
              </>
            )}
          </div>

          {/* Mode tabs */}
          <div className="grid grid-cols-2 border-b border-gray-100">
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-3 text-sm font-medium transition-colors ${
                mode === 'register' ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50/50' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-3 text-sm font-medium transition-colors ${
                mode === 'login' ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50/50' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Student Login
            </button>
          </div>

          {/* Forms */}
          <div className="px-8 py-8">
            {mode === 'register' ? (
              <form onSubmit={handleRegister} className="space-y-5">
                <div>
                  <label htmlFor="fullName" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="fullName"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Juan Dela Cruz"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="regUsername" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Username
                  </label>
                  <input
                    id="regUsername"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Choose a username"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="regPassword" className="block text-sm font-medium text-gray-700 mb-1.5">
                      Password
                    </label>
                    <input
                      id="regPassword"
                      type="password"
                      required
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min. 6 characters"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="regConfirm" className="block text-sm font-medium text-gray-700 mb-1.5">
                      Confirm
                    </label>
                    <input
                      id="regConfirm"
                      type="password"
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="section" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Section
                  </label>
                  <select
                    id="section"
                    required
                    value={selectedSection}
                    onChange={(e) => setSelectedSection(e.target.value)}
                    className={`${inputClass} bg-white`}
                  >
                    <option value="">— Select your section —</option>
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  {sections.length === 0 && !dataLoading && (
                    <p className="text-xs text-gray-400 mt-1">No sections available yet.</p>
                  )}
                  <p className="text-xs text-gray-400 mt-1">
                    You can only take the exam assigned to your section, once.
                  </p>
                </div>

                {error && (
                  <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || dataLoading}
                  className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-3 px-4 rounded-lg text-sm transition-colors"
                >
                  {loading ? 'Registering…' : 'Register & Start Exam'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-5">
                <div>
                  <label htmlFor="loginUsername" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Username
                  </label>
                  <input
                    id="loginUsername"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Your username"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="loginPassword" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Password
                  </label>
                  <input
                    id="loginPassword"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Your password"
                    className={inputClass}
                  />
                </div>

                {success && (
                  <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-2.5 rounded-lg">
                    {success}
                  </div>
                )}

                {error && (
                  <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-3 px-4 rounded-lg text-sm transition-colors"
                >
                  {loading ? 'Signing in…' : 'Log in & Start Exam'}
                </button>

                <p className="text-center text-xs text-gray-400">
                  Already registered? Log in to take your exam. No account yet?{' '}
                  <button type="button" onClick={() => switchMode('register')} className="text-blue-600 hover:underline">
                    Register
                  </button>
                </p>
              </form>
            )}

            <p className="text-center text-xs text-gray-400 mt-6">
              Staff?{' '}
              <a href="/login" className="text-blue-600 hover:underline">
                Sign in here
              </a>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
