import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Award,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  GraduationCap,
  LogOut,
  Moon,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

export default function StudentDashboardShell() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const profile = user?.student_profile;

  return (
    <div className="min-h-screen bg-alabaster-100 dark:bg-obsidian-950 transition-colors duration-300">
      <header className="border-b border-obsidian-700/70 bg-obsidian-900 text-alabaster-50">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amberburn-500 to-amberburn-700 shadow-glowAmber">
              <GraduationCap className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="font-display text-lg font-extrabold text-white">
                QUIZZ<span className="text-amberburn-400">HUB</span>
              </span>
              <span className="ml-2.5 rounded-full bg-amberburn-500/20 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amberburn-400">
                Student Portal
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-white">{user?.full_name}</p>
              <p className="tabular-timer text-xs text-alabaster-300/75">
                {profile?.registration_number || user?.email}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-obsidian-700 bg-obsidian-800 text-alabaster-200 hover:border-amberburn-400"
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

      <main className="mx-auto max-w-5xl px-6 py-10">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-alabaster-300 bg-white p-7 shadow-editorial dark:border-obsidian-700 dark:bg-obsidian-900"
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-jade-100 px-3 py-1 text-xs font-semibold text-jade-800 dark:bg-jade-500/20 dark:text-jade-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Phase 4 Verified — Authenticated Student Session
          </div>

          <h1 className="mt-4 font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
            Hello, {user?.full_name}
          </h1>

          <div className="mt-4 flex flex-wrap gap-2.5 text-xs font-medium">
            {profile?.registration_number && (
              <span className="tabular-timer rounded-lg border border-alabaster-300 bg-alabaster-50 px-3 py-1.5 text-obsidian-800 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200">
                Reg #: {profile.registration_number}
              </span>
            )}
            {profile?.department && (
              <span className="rounded-lg border border-alabaster-300 bg-alabaster-50 px-3 py-1.5 text-obsidian-800 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200">
                Department: {profile.department}
              </span>
            )}
            {profile?.batch && (
              <span className="rounded-lg border border-alabaster-300 bg-alabaster-50 px-3 py-1.5 text-obsidian-800 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200">
                Batch: {profile.batch}
              </span>
            )}
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {[
              { icon: BookOpenCheck, title: 'Assigned Quizzes', note: 'Available in Phase 10' },
              { icon: Clock, title: 'Exam Room & Auto-Save', note: 'Available in Phases 10–11' },
              { icon: Award, title: 'Released Results & Warnings', note: 'Available in Phases 14–15' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-alabaster-200 bg-alabaster-50 p-4 dark:border-obsidian-800 dark:bg-obsidian-800/60"
                >
                  <Icon className="h-5 w-5 text-jade-700 dark:text-jade-400" />
                  <p className="mt-2.5 text-sm font-bold text-obsidian-900 dark:text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs text-obsidian-600 dark:text-alabaster-300">{item.note}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex items-center gap-2 rounded-xl border border-amberburn-500/30 bg-amberburn-50 px-4 py-3 text-xs text-amberburn-700 dark:bg-amberburn-500/10 dark:text-amberburn-400">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Student accounts are strictly isolated from Admin controls at both the UI and FastAPI backend levels.
          </div>
        </motion.div>
      </main>
    </div>
  );
}
