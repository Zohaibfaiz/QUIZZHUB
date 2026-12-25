import { Link, Outlet, useNavigate } from 'react-router-dom';
import { GraduationCap, LogOut, Moon, Sun } from 'lucide-react';
import NotificationBell from '../components/NotificationBell';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function StudentLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const profile = user?.student_profile;

  return (
    <div className="min-h-screen overflow-x-clip bg-alabaster-100 text-obsidian-900 dark:bg-obsidian-950 dark:text-alabaster-100 transition-colors duration-300">
      <header className="sticky top-0 z-30 border-b border-obsidian-700/70 bg-obsidian-900 text-alabaster-50 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:px-6 sm:py-3.5">
          <Link to="/student/dashboard" className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amberburn-500 to-amberburn-700 shadow-glowAmber sm:h-10 sm:w-10">
              <GraduationCap className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <span className="block truncate font-display text-base font-extrabold tracking-tight text-white sm:text-lg">
                QUIZZ<span className="text-amberburn-400">HUB</span>
              </span>
              <p className="truncate text-[9px] font-semibold uppercase tracking-widest text-alabaster-300/75 sm:text-[10px]">
                Student Exam Portal
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-bold text-white">{user?.full_name}</p>
              <p className="tabular-timer text-[11px] text-amberburn-400">
                {profile?.registration_number || user?.email}
              </p>
            </div>

            <NotificationBell variant="student" />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-obsidian-700 bg-obsidian-800 text-alabaster-200 transition hover:border-amberburn-400"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amberburn-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-crimson-500/40 bg-crimson-500/15 px-3.5 py-2 text-xs font-semibold text-crimson-500 transition hover:bg-crimson-600 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:py-9">
        <Outlet />
      </main>
    </div>
  );
}
