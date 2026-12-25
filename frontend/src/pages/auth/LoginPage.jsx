import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BrainCircuit,
  Building2,
  Eye,
  EyeOff,
  GraduationCap,
  Hash,
  Info,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  Timer,
  User as UserIcon,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { fetchSystemHealth } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

const PORTALS = [
  { id: 'admin', label: 'Admin Portal', icon: UserCog },
  { id: 'student', label: 'Student Portal', icon: GraduationCap },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { theme, toggleTheme } = useTheme();
  const { login, registerStudent, isAuthenticated, user, sessionNotice, clearSessionNotice } = useAuth();

  const rawRedirect = searchParams.get('redirect') || location.state?.from?.pathname || '';
  const safeRedirect =
    rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') && rawRedirect !== '/login'
      ? rawRedirect
      : '';
  const isQuizLinkRedirect = safeRedirect.startsWith('/quiz/');
  const prefersStudentPortal = isQuizLinkRedirect || safeRedirect.startsWith('/student/');

  const [portal, setPortal] = useState(prefersStudentPortal ? 'student' : 'admin');
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup' (student only)
  const [fullName, setFullName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [stackOnline, setStackOnline] = useState(null);

  const resolveDestination = (role) => {
    if (safeRedirect) {
      if (role === 'student' && (safeRedirect.startsWith('/quiz/') || safeRedirect.startsWith('/student/'))) {
        return safeRedirect;
      }
      if (role === 'admin' && safeRedirect.startsWith('/admin/')) {
        return safeRedirect;
      }
    }
    return role === 'admin' ? '/admin/dashboard' : '/student/dashboard';
  };

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(resolveDestination(user.role), { replace: true });
    }
  }, [isAuthenticated, user, navigate, safeRedirect]);

  useEffect(() => {
    let mounted = true;
    fetchSystemHealth()
      .then((res) => {
        if (mounted) setStackOnline(Boolean(res?.database_connected));
      })
      .catch(() => {
        if (mounted) setStackOnline(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const isStudentSignup = portal === 'student' && authMode === 'signup';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    clearSessionNotice();

    if (isStudentSignup) {
      if (!fullName.trim() || !registrationNumber.trim() || !email.trim() || password.length < 6) {
        setError('Please fill in your full name, roll/registration number, email, and a password (min 6 characters).');
        return;
      }
      setSubmitting(true);
      try {
        const createdStudent = await registerStudent({
          fullName: fullName.trim(),
          email: email.trim(),
          registrationNumber: registrationNumber.trim(),
          department: department.trim() || null,
          password,
        });
        navigate(resolveDestination(createdStudent.role), { replace: true });
      } catch (err) {
        const detail = err?.response?.data?.detail;
        setError(
          typeof detail === 'string'
            ? detail
            : Array.isArray(detail) && detail[0]?.msg
              ? detail[0].msg
              : 'Unable to create student account. Please check your details.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const signedInUser = await login({
        email: email.trim(),
        password,
        expectedRole: portal,
      });
      navigate(resolveDestination(signedInUser.role), {
        replace: true,
      });
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Unable to sign in. Please verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDevAccount = (role) => {
    setPortal(role);
    setError('');
    if (role === 'admin') {
      setEmail('admin@quizzhub.edu');
      setPassword('Admin@1234');
    } else {
      setEmail('ayesha.khan@quizzhub.edu');
      setPassword('Student@1234');
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-12 bg-alabaster-100 dark:bg-obsidian-950 transition-colors duration-300">
      {/* Left Institutional Showcase Panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-obsidian-900 p-10 text-alabaster-100 lg:col-span-5 lg:flex xl:p-14">
        {/* Ambient Jade & Amber glows */}
        <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-jade-500/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-10 -right-24 h-80 w-80 rounded-full bg-amberburn-500/15 blur-3xl" />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-jade-500 to-jade-700 shadow-glowJade">
              <ShieldCheck className="h-6 w-6 text-white" />
            </div>
            <div>
              <p className="font-display text-xl font-extrabold tracking-tight text-white">
                QUIZZ<span className="text-jade-400">HUB</span>
              </p>
              <p className="text-[11px] font-medium uppercase tracking-widest text-alabaster-300/75">
                AI Examination Suite
              </p>
            </div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="mt-14"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full border border-jade-500/30 bg-jade-500/10 px-3 py-1 text-xs font-semibold text-jade-400">
              <Lock className="h-3.5 w-3.5" />
              Role-Isolated Assessment Platform
            </span>
            <h1 className="mt-5 font-display text-3xl font-extrabold leading-tight text-white xl:text-4xl">
              Integrity-First Online{' '}
              <span className="text-amberburn-400">Testing &amp; Proctoring</span>
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-alabaster-300/85">
              Author assessments manually, via validated spreadsheets, or with Google Gemini AI.
              Protect active exam sessions with server-controlled timers, real-time answer saving,
              and exact-state reapproval resume.
            </p>
          </motion.div>

          <div className="mt-10 space-y-4">
            <div className="flex items-start gap-3.5 rounded-xl border border-obsidian-700/80 bg-obsidian-800/60 p-4">
              <BrainCircuit className="mt-0.5 h-5 w-5 shrink-0 text-amberburn-400" />
              <div>
                <p className="text-sm font-semibold text-white">Human-Reviewed AI Authoring</p>
                <p className="mt-0.5 text-xs text-alabaster-300/80">
                  Gemini generates structured questions into an editable review gate — never published blindly.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-xl border border-obsidian-700/80 bg-obsidian-800/60 p-4">
              <Timer className="mt-0.5 h-5 w-5 shrink-0 text-jade-400" />
              <div>
                <p className="text-sm font-semibold text-white">Exact-Point Suspension &amp; Resume</p>
                <p className="mt-0.5 text-xs text-alabaster-300/80">
                  Approved reapprovals preserve every answer, question index, and remaining second.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-obsidian-700/80 pt-5 text-xs text-alabaster-300/80">
          <span className="inline-flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                stackOnline === null
                  ? 'bg-amberburn-400 animate-pulse'
                  : stackOnline
                    ? 'bg-jade-400 animate-pulse'
                    : 'bg-crimson-500'
              }`}
            />
            {stackOnline === null
              ? 'Checking PostgreSQL...'
              : stackOnline
                ? 'API & PostgreSQL Online'
                : 'Backend Offline'}
          </span>
          <Link to="/status" className="inline-flex items-center gap-1 font-medium text-jade-400 hover:underline">
            <Activity className="h-3.5 w-3.5" />
            Telemetry
          </Link>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="relative flex flex-col justify-between bg-atelier-grid px-6 py-8 sm:px-10 lg:col-span-7">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-obsidian-900 text-jade-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-extrabold text-obsidian-900 dark:text-white">
              QUIZZ<span className="text-jade-600 dark:text-jade-400">HUB</span>
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2.5">
            <Link
              to="/status"
              className="rounded-lg border border-alabaster-300 bg-white px-3 py-1.5 text-xs font-semibold text-obsidian-700 transition hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-alabaster-200"
            >
              System Status
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-alabaster-300 bg-white text-obsidian-800 transition hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-alabaster-200"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amberburn-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-8">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="rounded-2xl border border-alabaster-300 bg-white p-7 shadow-editorial dark:border-obsidian-700 dark:bg-obsidian-900 sm:p-8"
          >
            <div>
              <h2 className="font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
                {isStudentSignup ? 'Create student account' : 'Sign in to your account'}
              </h2>
              <p className="mt-1 text-sm text-obsidian-600 dark:text-alabaster-300">
                {isStudentSignup
                  ? 'Register in seconds to enter your assigned exam and track results.'
                  : 'Select your assigned portal and enter your verified credentials.'}
              </p>
            </div>

            {/* Animated Role Portal Switcher */}
            <div className="mt-6 grid grid-cols-2 gap-1.5 rounded-xl bg-alabaster-200/80 p-1.5 dark:bg-obsidian-800">
              {PORTALS.map((item) => {
                const Icon = item.icon;
                const active = portal === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPortal(item.id);
                      if (item.id === 'admin') setAuthMode('signin');
                      setError('');
                    }}
                    className={`relative flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${
                      active
                        ? 'text-white'
                        : 'text-obsidian-700 hover:text-obsidian-900 dark:text-alabaster-300 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="portal-pill"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        className={`absolute inset-0 rounded-lg ${
                          portal === 'admin' ? 'bg-obsidian-900 dark:bg-jade-700' : 'bg-jade-700 dark:bg-amberburn-600'
                        }`}
                      />
                    )}
                    <Icon className="relative z-10 h-4 w-4" />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Direct Shared Quiz Link Banner */}
            {isQuizLinkRedirect && (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-jade-500/40 bg-jade-50 px-4 py-3 text-xs font-medium text-jade-800 dark:bg-jade-500/10 dark:text-jade-400">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>Direct Exam Link Detected:</strong> Sign in or{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setPortal('student');
                      setAuthMode('signup');
                      setError('');
                    }}
                    className="font-bold underline hover:text-jade-900 dark:hover:text-jade-300"
                  >
                    create a new student account
                  </button>{' '}
                  to enter your monitored quiz automatically.
                </span>
              </div>
            )}

            {/* Session Expired Banner */}
            {sessionNotice && (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amberburn-500/40 bg-amberburn-50 px-4 py-3 text-xs font-medium text-amberburn-700 dark:bg-amberburn-500/10 dark:text-amberburn-400">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{sessionNotice}</span>
              </div>
            )}

            {/* Error Banner */}
            {error && (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-crimson-500/35 bg-crimson-50 px-4 py-3 text-xs font-medium text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {isStudentSignup && (
                <>
                  <div>
                    <label
                      htmlFor="signup-name"
                      className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300"
                    >
                      Full Name *
                    </label>
                    <div className="relative mt-1.5">
                      <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60 dark:text-alabaster-300/60" />
                      <input
                        id="signup-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Ali Raza"
                        className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2.5 pl-10 pr-4 text-sm text-obsidian-900 outline-none transition focus:border-jade-600 focus:bg-white focus:ring-2 focus:ring-jade-500/20 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white dark:focus:border-jade-400"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="signup-reg"
                        className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300"
                      >
                        Roll / Reg No. *
                      </label>
                      <div className="relative mt-1.5">
                        <Hash className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60 dark:text-alabaster-300/60" />
                        <input
                          id="signup-reg"
                          type="text"
                          required
                          value={registrationNumber}
                          onChange={(e) => setRegistrationNumber(e.target.value)}
                          placeholder="e.g. BSCS-2026-042"
                          className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2.5 pl-10 pr-3 text-sm text-obsidian-900 outline-none transition focus:border-jade-600 focus:bg-white focus:ring-2 focus:ring-jade-500/20 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white dark:focus:border-jade-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="signup-dept"
                        className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300"
                      >
                        Department
                      </label>
                      <div className="relative mt-1.5">
                        <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60 dark:text-alabaster-300/60" />
                        <input
                          id="signup-dept"
                          type="text"
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          placeholder="e.g. Computer Science"
                          className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2.5 pl-10 pr-3 text-sm text-obsidian-900 outline-none transition focus:border-jade-600 focus:bg-white focus:ring-2 focus:ring-jade-500/20 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white dark:focus:border-jade-400"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300"
                >
                  Email Address
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60 dark:text-alabaster-300/60" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={portal === 'admin' ? 'admin@quizzhub.edu' : 'student@quizzhub.edu'}
                    className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2.5 pl-10 pr-4 text-sm text-obsidian-900 outline-none transition focus:border-jade-600 focus:bg-white focus:ring-2 focus:ring-jade-500/20 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white dark:focus:border-jade-400"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60 dark:text-alabaster-300/60" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2.5 pl-10 pr-11 text-sm text-obsidian-900 outline-none transition focus:border-jade-600 focus:bg-white focus:ring-2 focus:ring-jade-500/20 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white dark:focus:border-jade-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-obsidian-600/70 hover:text-obsidian-900 dark:text-alabaster-300/70 dark:hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-jade-700 px-5 py-3 text-sm font-semibold text-white shadow-editorial transition hover:bg-jade-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {isStudentSignup ? 'Creating Account...' : 'Authenticating...'}
                  </>
                ) : isStudentSignup ? (
                  <>
                    <UserPlus className="h-4 w-4" />
                    Create Student Account &amp; Continue
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    Sign in as {portal === 'admin' ? 'Administrator' : 'Student'}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            {/* Student Sign Up Toggle OR Admin Security Notice */}
            {portal === 'student' ? (
              <div className="mt-5 flex items-center justify-between rounded-xl border border-alabaster-200 bg-alabaster-50 px-4 py-3 text-xs dark:border-obsidian-800 dark:bg-obsidian-800/60">
                <span className="text-obsidian-700 dark:text-alabaster-300">
                  {isStudentSignup ? 'Already have a student account?' : 'New student taking a quiz?'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(isStudentSignup ? 'signin' : 'signup');
                    setError('');
                  }}
                  className="font-bold text-jade-700 hover:underline dark:text-amberburn-400"
                >
                  {isStudentSignup ? 'Sign In' : 'Create Account'}
                </button>
              </div>
            ) : (
              <p className="mt-5 rounded-xl border border-alabaster-200 bg-alabaster-50 px-3.5 py-2.5 text-center text-xs text-obsidian-600 dark:border-obsidian-800 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                Administrator accounts are strictly controlled. Public admin registration is disabled.
              </p>
            )}

            {/* Dev-only quick demo helper */}
            {import.meta.env.DEV && (
              <div className="mt-4 border-t border-alabaster-200 pt-4 dark:border-obsidian-800">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-obsidian-600 dark:text-alabaster-300/80">
                  Local Dev Quick-Fill (Seed Accounts)
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fillDevAccount('admin')}
                    className="rounded-lg border border-alabaster-300 bg-alabaster-50 px-3 py-1.5 text-xs font-semibold text-obsidian-800 transition hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200"
                  >
                    Fill Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => fillDevAccount('student')}
                    className="rounded-lg border border-alabaster-300 bg-alabaster-50 px-3 py-1.5 text-xs font-semibold text-obsidian-800 transition hover:border-amberburn-500 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200"
                  >
                    Fill Student
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>

        <p className="text-center text-xs text-obsidian-600/80 dark:text-alabaster-300/60">
          QUIZZHUB Examination Platform • JWT Protected &amp; Role-Enforced
        </p>
      </main>
    </div>
  );
}
