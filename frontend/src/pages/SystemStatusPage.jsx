import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  BrainCircuit,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  XCircle,
} from 'lucide-react';
import { fetchSystemHealth } from '../api/client';
import { useTheme } from '../context/ThemeContext';

const PILLARS = [
  {
    icon: BrainCircuit,
    title: 'AI-Assisted Authoring',
    badge: 'Gemini Structured Output',
    description:
      'Generate MCQ, True/False, and Multi-Select assessments with mandatory Admin review before saving or publishing.',
    accent: 'text-amberburn-600 dark:text-amberburn-400 bg-amberburn-100/80 dark:bg-amberburn-500/15',
  },
  {
    icon: FileSpreadsheet,
    title: 'Validated Bulk Import',
    badge: 'Excel & CSV Engine',
    description:
      'Download official templates, validate every row and answer key before commit, and edit previews without silent failures.',
    accent: 'text-jade-700 dark:text-jade-400 bg-jade-100/80 dark:bg-jade-500/15',
  },
  {
    icon: Timer,
    title: 'Server-Owned Exam Clock',
    badge: 'Exact-State Resume',
    description:
      'Backend-validated countdown, real-time answer auto-save, and exact resume after suspension & admin reapproval.',
    accent: 'text-obsidian-800 dark:text-alabaster-200 bg-alabaster-200 dark:bg-obsidian-700',
  },
];

export default function SystemStatusPage() {
  const { theme, toggleTheme } = useTheme();
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHealth = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchSystemHealth();
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setError(err?.message || 'Unable to reach FastAPI backend');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHealth();
  }, []);

  const isHealthy = health?.status === 'healthy' && health?.database_connected;

  return (
    <div className="min-h-screen bg-alabaster-100 dark:bg-obsidian-950 transition-colors duration-300">
      {/* Top Navigation Shell */}
      <header className="sticky top-0 z-30 border-b border-obsidian-700/60 bg-obsidian-900 text-alabaster-50 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-jade-500 to-jade-700 shadow-glowJade">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="font-display text-lg font-extrabold tracking-tight text-white">
                QUIZZ<span className="text-jade-400">HUB</span>
              </span>
              <p className="text-[11px] font-medium uppercase tracking-widest text-alabaster-300/80">
                Examination & Assessment Suite
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-jade-500/30 bg-jade-500/10 px-3 py-1 text-xs font-semibold text-jade-400 sm:inline-flex">
              <Sparkles className="h-3.5 w-3.5" />
              Phase 2 Environment Active
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-obsidian-700 bg-obsidian-800 text-alabaster-200 transition hover:border-jade-500/60 hover:text-white"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amberburn-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Hero + Live Diagnostics */}
      <main className="bg-atelier-grid">
        <div className="mx-auto max-w-6xl px-6 py-12 lg:py-16">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="lg:col-span-7"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-amberburn-600/25 bg-amberburn-50 px-3.5 py-1 text-xs font-semibold text-amberburn-700 dark:border-amberburn-400/25 dark:bg-amberburn-500/10 dark:text-amberburn-400">
                <Lock className="h-3.5 w-3.5" />
                Role-Based Access Control • Proctoring Signals • Auto-Grading
              </div>

              <h1 className="mt-5 font-display text-4xl font-extrabold leading-tight tracking-tight text-obsidian-900 dark:text-white sm:text-5xl">
                Modern AI-Powered{' '}
                <span className="bg-gradient-to-r from-jade-700 via-jade-500 to-amberburn-600 bg-clip-text text-transparent dark:from-jade-400 dark:to-amberburn-400">
                  Examination Control
                </span>
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-obsidian-700 dark:text-alabaster-300">
                Create quizzes manually, via validated Excel/CSV spreadsheets, or with Google Gemini AI.
                Monitor live sessions, manage suspicious-activity reapprovals, and resume suspended attempts
                from the exact saved question and remaining second.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={loadHealth}
                  className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-5 py-3 text-sm font-semibold text-white shadow-editorial transition hover:bg-jade-800 active:scale-[0.99]"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                  Re-Verify System Stack
                </button>
                <a
                  href="http://127.0.0.1:8000/docs"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-alabaster-300 bg-white px-5 py-3 text-sm font-semibold text-obsidian-900 transition hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-alabaster-100"
                >
                  Open FastAPI Swagger Docs
                </a>
              </div>
            </motion.div>

            {/* Live Connectivity Card */}
            <motion.div
              initial={{ opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="lg:col-span-5"
            >
              <div className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-editorial dark:border-obsidian-700 dark:bg-obsidian-900">
                <div className="flex items-center justify-between border-b border-alabaster-200 pb-4 dark:border-obsidian-800">
                  <div className="flex items-center gap-2.5">
                    <Activity className="h-5 w-5 text-jade-600 dark:text-jade-400" />
                    <h2 className="font-display text-base font-bold text-obsidian-900 dark:text-white">
                      Live Stack Telemetry
                    </h2>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      loading
                        ? 'bg-alabaster-200 text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-300'
                        : isHealthy
                          ? 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400'
                          : 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        loading ? 'bg-amberburn-500 animate-pulse' : isHealthy ? 'bg-jade-500 animate-pulse' : 'bg-crimson-600'
                      }`}
                    />
                    {loading ? 'Checking...' : isHealthy ? 'All Systems Online' : 'Action Required'}
                  </span>
                </div>

                <div className="mt-5 space-y-3.5">
                  <div className="flex items-center justify-between rounded-xl border border-alabaster-200 bg-alabaster-50 px-4 py-3 dark:border-obsidian-800 dark:bg-obsidian-800/60">
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="h-4 w-4 text-jade-600 dark:text-jade-400" />
                      <div>
                        <p className="text-xs font-medium text-obsidian-600 dark:text-alabaster-300">FastAPI Backend</p>
                        <p className="tabular-timer text-sm font-semibold text-obsidian-900 dark:text-white">
                          {health ? `v${health.version} (${health.environment})` : error || 'Connecting...'}
                        </p>
                      </div>
                    </div>
                    {health ? (
                      <CheckCircle2 className="h-5 w-5 text-jade-600 dark:text-jade-400" />
                    ) : (
                      <XCircle className="h-5 w-5 text-crimson-600" />
                    )}
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-alabaster-200 bg-alabaster-50 px-4 py-3 dark:border-obsidian-800 dark:bg-obsidian-800/60">
                    <div className="flex items-center gap-3">
                      <Database className="h-4 w-4 text-amberburn-600 dark:text-amberburn-400" />
                      <div>
                        <p className="text-xs font-medium text-obsidian-600 dark:text-alabaster-300">PostgreSQL Database</p>
                        <p className="tabular-timer text-sm font-semibold text-obsidian-900 dark:text-white">
                          {health?.database_info || 'Awaiting API response'}
                        </p>
                      </div>
                    </div>
                    {health?.database_connected ? (
                      <CheckCircle2 className="h-5 w-5 text-jade-600 dark:text-jade-400" />
                    ) : (
                      <XCircle className="h-5 w-5 text-crimson-600" />
                    )}
                  </div>

                  {health?.server_time_utc && (
                    <div className="rounded-xl bg-obsidian-900 px-4 py-3 text-alabaster-100 dark:bg-obsidian-950">
                      <p className="text-[11px] uppercase tracking-wider text-alabaster-300/70">
                        Authoritative Server Clock (UTC)
                      </p>
                      <p className="tabular-timer mt-1 text-sm font-semibold text-jade-400">
                        {new Date(health.server_time_utc).toUTCString()}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>

          {/* Architecture Pillars */}
          <section className="mt-14 grid gap-6 md:grid-cols-3">
            {PILLARS.map((pillar, idx) => {
              const Icon = pillar.icon;
              return (
                <motion.article
                  key={pillar.title}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.15 + idx * 0.08 }}
                  className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-jade-500/50 hover:shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900"
                >
                  <div className="flex items-center justify-between">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${pillar.accent}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full border border-alabaster-300 px-2.5 py-0.5 text-[11px] font-semibold text-obsidian-700 dark:border-obsidian-700 dark:text-alabaster-300">
                      {pillar.badge}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-lg font-bold text-obsidian-900 dark:text-white">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-obsidian-700 dark:text-alabaster-300">
                    {pillar.description}
                  </p>
                </motion.article>
              );
            })}
          </section>
        </div>
      </main>
    </div>
  );
}
