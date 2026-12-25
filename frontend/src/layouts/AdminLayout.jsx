import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const NAV_ITEMS = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard, live: true },
  { to: '/admin/students', label: 'Students', icon: Users, live: true },
  { to: '/admin/quizzes', label: 'Quizzes', icon: ClipboardList, phase: 'Ph 6–9' },
  { to: '/admin/monitoring', label: 'Live Monitor', icon: Activity, phase: 'Ph 12' },
  { to: '/admin/reapprovals', label: 'Reapprovals', icon: ShieldAlert, phase: 'Ph 13' },
  { to: '/admin/warnings', label: 'Warnings', icon: AlertTriangle, phase: 'Ph 14' },
  { to: '/admin/results', label: 'Results', icon: Award, phase: 'Ph 15' },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3, phase: 'Ph 16' },
];

const PAGE_TITLES = {
  '/admin/dashboard': 'Executive Overview',
  '/admin/students': 'Student Management',
  '/admin/quizzes': 'Quiz Studio',
  '/admin/monitoring': 'Live Exam Monitor',
  '/admin/reapprovals': 'Reapproval Queue',
  '/admin/warnings': 'Warning Management',
  '/admin/results': 'Results & Grading',
  '/admin/analytics': 'Analytics & Reports',
};

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const pageTitle = PAGE_TITLES[location.pathname] || 'Admin Control Center';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const renderNavLinks = (isCollapsed = false, onNavigate = () => {}) => (
    <nav className="mt-6 flex-1 space-y-1 px-3">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                isActive
                  ? 'bg-jade-700 text-white shadow-glowJade'
                  : 'text-alabaster-300/80 hover:bg-obsidian-800 hover:text-white'
              }`
            }
          >
            <div className="flex items-center gap-3 overflow-hidden">
              <Icon className="h-4 w-4 shrink-0" />
              {!isCollapsed && <span className="truncate">{item.label}</span>}
            </div>
            {!isCollapsed && !item.live && (
              <span className="rounded-md bg-obsidian-800 px-1.5 py-0.5 text-[10px] font-semibold text-amberburn-400 group-hover:bg-obsidian-700">
                {item.phase}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-alabaster-100 text-obsidian-900 dark:bg-obsidian-950 dark:text-alabaster-100 transition-colors duration-300">
      {/* Desktop Obsidian Sidebar */}
      <aside
        className={`hidden flex-col border-r border-obsidian-700/70 bg-obsidian-900 text-alabaster-100 transition-all duration-300 lg:flex ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-obsidian-800 px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-jade-500 to-jade-700 shadow-glowJade">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            {!collapsed && (
              <div className="truncate">
                <p className="font-display text-base font-extrabold tracking-tight text-white">
                  QUIZZ<span className="text-jade-400">HUB</span>
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-alabaster-300/70">
                  Admin Console
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar width"
            className="rounded-lg p-1.5 text-alabaster-300/75 hover:bg-obsidian-800 hover:text-white"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavLinks(collapsed)}

        <div className="border-t border-obsidian-800 p-3">
          <button
            type="button"
            onClick={handleLogout}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-crimson-500 transition hover:bg-crimson-500/15 ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-obsidian-950/75 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="relative z-10 flex h-full w-64 flex-col bg-obsidian-900 text-alabaster-100 shadow-2xl"
            >
              <div className="flex h-16 items-center justify-between border-b border-obsidian-800 px-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-jade-600">
                    <ShieldCheck className="h-5 w-5 text-white" />
                  </div>
                  <span className="font-display text-base font-extrabold text-white">
                    QUIZZ<span className="text-jade-400">HUB</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg p-1.5 text-alabaster-300 hover:bg-obsidian-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {renderNavLinks(false, () => setMobileOpen(false))}
              <div className="border-t border-obsidian-800 p-3">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-crimson-500 hover:bg-crimson-500/15"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-alabaster-300 bg-white/90 px-4 backdrop-blur dark:border-obsidian-800 dark:bg-obsidian-900/90 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-alabaster-300 p-2 text-obsidian-800 lg:hidden dark:border-obsidian-700 dark:text-alabaster-200"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-extrabold text-obsidian-900 dark:text-white">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-alabaster-300 bg-alabaster-50 text-obsidian-800 transition hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amberburn-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              title="Notifications (Full live feed in Phase 17)"
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-alabaster-300 bg-alabaster-50 text-obsidian-700 transition hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200"
            >
              <Bell className="h-4 w-4" />
            </button>

            <div className="hidden items-center gap-2.5 rounded-xl border border-alabaster-300 bg-alabaster-50 py-1 pl-1.5 pr-3 sm:flex dark:border-obsidian-700 dark:bg-obsidian-800">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-obsidian-900 text-xs font-bold text-jade-400 dark:bg-jade-700 dark:text-white">
                {user?.full_name?.slice(0, 2).toUpperCase() || 'AD'}
              </div>
              <div className="leading-tight">
                <p className="text-xs font-bold text-obsidian-900 dark:text-white">{user?.full_name}</p>
                <p className="text-[10px] font-medium text-obsidian-600 dark:text-alabaster-300/75">
                  Administrator
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Active Page Outlet */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
