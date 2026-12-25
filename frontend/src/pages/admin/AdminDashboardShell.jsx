import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  ClipboardList,
  LogOut,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

const UPCOMING_MODULES = [
  { icon: Users, label: 'Student Management', phase: 'Phase 5' },
  { icon: ClipboardList, label: 'Manual & Excel Quiz Builder', phase: 'Phases 6–7' },
  { icon: BrainCircuit, label: 'Gemini AI Quiz Studio', phase: 'Phase 8' },
  { icon: ShieldAlert, label: 'Live Monitoring & Reapprovals', phase: 'Phases 12–14' },
  { icon: BarChart3, label: 'Results & Analytics', phase: 'Phases 15–16' },
];

export default function AdminDashboardShell() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-alabaster-100 dark:bg-obsidian-950 transition-colors duration-300">
      <header className="border-b border-obsidian-700/70 bg-obsidian-900 text-alabaster-50">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-jade-500 to-jade-700 shadow-glowJade">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="font-display text-lg font-extrabold text-white">
                QUIZZ<span className="text-jade-400">HUB</span>
              </span>
              <span className="ml-2.5 rounded-full bg-jade-500/20 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-jade-400">
                Admin Portal
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-white">{user?.full_name}</p>
              <p className="text-xs text-alabaster-300/75">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-obsidian-700 bg-obsidian-800 text-alabaster-200 hover:border-jade-500"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amberburn-400" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-crimson-500/40 bg-crimson-500/15 px-3.5 py-2 text-xs font-semibold text-crimson-500 transition hover:bg-crimson-600 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-alabaster-300 bg-white p-7 shadow-editorial dark:border-obsidian-700 dark:bg-obsidian-900"
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-jade-100 px-3 py-1 text-xs font-semibold text-jade-800 dark:bg-jade-500/20 dark:text-jade-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Phase 4 Verified — Authenticated Admin Session
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
            Welcome back, {user?.full_name}
          </h1>
          <p className="mt-1.5 text-sm text-obsidian-600 dark:text-alabaster-300">
            Your JWT session and backend Admin RBAC guard are active. Students cannot access any route under{' '}
            <code className="rounded bg-alabaster-200 px-1.5 py-0.5 font-mono text-xs dark:bg-obsidian-800">/admin/*</code>.
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {UPCOMING_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.label}
                  className="flex items-center justify-between rounded-xl border border-alabaster-200 bg-alabaster-50 px-4 py-3.5 dark:border-obsidian-800 dark:bg-obsidian-800/60"
                >
                  <div className="flex items-center gap-3">
                    <Icon className="h-4 w-4 text-jade-700 dark:text-jade-400" />
                    <span className="text-sm font-semibold text-obsidian-900 dark:text-alabaster-100">
                      {mod.label}
                    </span>
                  </div>
                  <span className="rounded-md bg-amberburn-100 px-2 py-0.5 text-[11px] font-semibold text-amberburn-700 dark:bg-amberburn-500/15 dark:text-amberburn-400">
                    {mod.phase}
                  </span>
                </div>
              );
            })}
          </div>
        </motion.div>
      </main>
    </div>
  );
}
