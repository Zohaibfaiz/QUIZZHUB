import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileEdit,
  Loader2,
  PauseCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchAdminDashboard } from '../../api/admin';
import StatCard from '../../components/StatCard';
import { useToast } from '../../context/ToastContext';

const STATUS_BADGES = {
  active: 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400',
  published: 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400',
  submitted: 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400',
  in_progress: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
  draft: 'bg-alabaster-200 text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-300',
  suspended: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500',
  disqualified: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500',
  inactive: 'bg-alabaster-200 text-obsidian-600 dark:bg-obsidian-800 dark:text-alabaster-300',
};

export default function AdminDashboardPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetchAdminDashboard();
      setData(res);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load dashboard analytics.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2.5 text-sm font-medium text-obsidian-700 dark:text-alabaster-300">
        <Loader2 className="h-5 w-5 animate-spin text-jade-600 dark:text-jade-400" />
        Loading real-time dashboard metrics...
      </div>
    );
  }

  const stats = data?.stats || {};
  const hasAttempts = (data?.attempt_status_breakdown || []).some((x) => x.value > 0);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 rounded-2xl border border-obsidian-700/60 bg-obsidian-900 p-6 text-alabaster-100 shadow-editorial sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-jade-400">
            Examination Command Center
          </p>
          <h2 className="mt-1 font-display text-2xl font-extrabold text-white">
            Live Institutional Snapshot
          </h2>
          <p className="mt-1 text-xs text-alabaster-300/80">
            Real-time metrics synced directly from PostgreSQL across students, quizzes, attempts, and proctoring alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/admin/students"
            className="inline-flex items-center gap-2 rounded-xl bg-jade-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-jade-500"
          >
            <UserPlus className="h-4 w-4" />
            Manage Students
          </Link>
          <button
            type="button"
            onClick={() => loadDashboard(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-xl border border-obsidian-700 bg-obsidian-800 px-4 py-2.5 text-xs font-semibold text-alabaster-100 transition hover:border-jade-500"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* 8 KPI Cards (Required by Section 4) */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Students"
          value={stats.total_students ?? 0}
          hint={`${stats.active_students ?? 0} active accounts`}
          icon={Users}
          tone="jade"
          delay={0.02}
        />
        <StatCard
          label="Total Quizzes"
          value={stats.total_quizzes ?? 0}
          hint="All assessment blueprints"
          icon={ClipboardList}
          tone="obsidian"
          delay={0.05}
        />
        <StatCard
          label="Published Quizzes"
          value={stats.published_quizzes ?? 0}
          hint="Scheduled, published, or live"
          icon={Send}
          tone="jade"
          delay={0.08}
        />
        <StatCard
          label="Draft Quizzes"
          value={stats.draft_quizzes ?? 0}
          hint="Awaiting review & publish"
          icon={FileEdit}
          tone="amber"
          delay={0.11}
        />
        <StatCard
          label="Active Attempts"
          value={stats.active_attempts ?? 0}
          hint="Students taking exams right now"
          icon={Activity}
          tone="jade"
          delay={0.14}
        />
        <StatCard
          label="Completed Attempts"
          value={stats.completed_attempts ?? 0}
          hint="Evaluated / submitted exams"
          icon={CheckCircle2}
          tone="obsidian"
          delay={0.17}
        />
        <StatCard
          label="Suspended Attempts"
          value={stats.suspended_attempts ?? 0}
          hint="Paused pending resolution"
          icon={PauseCircle}
          tone="crimson"
          delay={0.2}
        />
        <StatCard
          label="Pending Reapprovals"
          value={stats.pending_reapprovals ?? 0}
          hint="Student resume requests"
          icon={ShieldAlert}
          tone="amber"
          delay={0.23}
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Quiz Performance Bar Chart */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-8">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-obsidian-900 dark:text-white">
                Quiz Performance Overview
              </h3>
              <p className="text-xs text-obsidian-600 dark:text-alabaster-300/75">
                Average score (%) vs pass rate (%) across completed quizzes
              </p>
            </div>
          </div>

          <div className="mt-5 h-64">
            {data?.quiz_performance_chart?.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.quiz_performance_chart} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D8" opacity={0.45} />
                  <XAxis dataKey="quiz_title" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip />
                  <Bar dataKey="average_percentage" name="Avg Score %" fill="#0F766E" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="pass_rate" name="Pass Rate %" fill="#D97706" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-alabaster-300 bg-alabaster-50 px-6 text-center dark:border-obsidian-700 dark:bg-obsidian-800/40">
                <ClipboardList className="h-8 w-8 text-jade-600/70 dark:text-jade-400/70" />
                <p className="mt-2.5 text-sm font-semibold text-obsidian-800 dark:text-alabaster-100">
                  No graded quiz attempts yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-obsidian-600 dark:text-alabaster-300/75">
                  As soon as quizzes are published and submitted by students, average scores and pass rates will chart here automatically.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Attempt Distribution Pie Chart */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-4">
          <h3 className="font-display text-base font-bold text-obsidian-900 dark:text-white">
            Attempt Distribution
          </h3>
          <p className="text-xs text-obsidian-600 dark:text-alabaster-300/75">
            Live ratio of active, completed, suspended &amp; disqualified runs
          </p>

          <div className="mt-4 h-52">
            {hasAttempts ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.attempt_status_breakdown.filter((x) => x.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={4}
                  >
                    {data.attempt_status_breakdown
                      .filter((x) => x.value > 0)
                      .map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-alabaster-300 bg-alabaster-50 px-4 text-center dark:border-obsidian-700 dark:bg-obsidian-800/40">
                <Clock className="h-7 w-7 text-amberburn-600/70 dark:text-amberburn-400/70" />
                <p className="mt-2 text-xs font-semibold text-obsidian-700 dark:text-alabaster-200">
                  Zero exam attempts recorded
                </p>
              </div>
            )}
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2">
            {(data?.attempt_status_breakdown || []).map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between rounded-lg bg-alabaster-50 px-2.5 py-1.5 text-xs dark:bg-obsidian-800/70"
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.name}
                </span>
                <span className="tabular-timer font-bold">{item.value}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Operational Feeds Grid: Recent Quizzes, Recent Activity, Active Exams */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recent Quizzes */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-obsidian-900 dark:text-white">
              Recent Quizzes
            </h3>
            <Link to="/admin/quizzes" className="inline-flex items-center gap-1 text-xs font-semibold text-jade-700 hover:underline dark:text-jade-400">
              All <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {data?.recent_quizzes?.length > 0 ? (
              data.recent_quizzes.map((q) => (
                <div
                  key={q.id}
                  className="flex items-center justify-between rounded-xl border border-alabaster-200 bg-alabaster-50 px-3.5 py-2.5 dark:border-obsidian-800 dark:bg-obsidian-800/50"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-sm font-semibold text-obsidian-900 dark:text-white">{q.title}</p>
                    <p className="text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                      {q.subject} • {q.questions_count} Qs • {q.duration_minutes}m
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGES[q.status] || STATUS_BADGES.draft}`}>
                    {q.status}
                  </span>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-dashed border-alabaster-300 py-8 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
                No quizzes created yet. Open Quiz Studio to create your first assessment.
              </p>
            )}
          </div>
        </section>

        {/* Recent Student Activity */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-obsidian-900 dark:text-white">
              Recent Student Activity
            </h3>
            <Link to="/admin/students" className="inline-flex items-center gap-1 text-xs font-semibold text-jade-700 hover:underline dark:text-jade-400">
              Directory <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {data?.recent_activity?.length > 0 ? (
              data.recent_activity.map((item) => (
                <div
                  key={`${item.id}-${item.timestamp}`}
                  className="flex items-start justify-between gap-2 rounded-xl border border-alabaster-200 bg-alabaster-50 px-3.5 py-2.5 dark:border-obsidian-800 dark:bg-obsidian-800/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-obsidian-900 dark:text-white">
                      {item.student_name}
                    </p>
                    <p className="truncate text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                      {item.action} • {item.target_title}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGES[item.status] || STATUS_BADGES.draft}`}>
                    {item.status.replace('_', ' ')}
                  </span>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-dashed border-alabaster-300 py-8 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
                No recent student activity recorded.
              </p>
            )}
          </div>
        </section>

        {/* Active Examinations */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-obsidian-900 dark:text-white">
              Active Examinations
            </h3>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-jade-700 dark:text-jade-400">
              <span className="h-2 w-2 rounded-full bg-jade-500 animate-pulse" />
              Live
            </span>
          </div>
          <div className="mt-4 space-y-2.5">
            {data?.active_examinations?.length > 0 ? (
              data.active_examinations.map((exam) => (
                <div
                  key={exam.quiz_id}
                  className="rounded-xl border border-alabaster-200 bg-alabaster-50 p-3.5 dark:border-obsidian-800 dark:bg-obsidian-800/50"
                >
                  <p className="text-sm font-semibold text-obsidian-900 dark:text-white">{exam.title}</p>
                  <div className="mt-2 flex items-center gap-3 text-xs">
                    <span className="font-semibold text-jade-700 dark:text-jade-400">
                      {exam.active_students} in progress
                    </span>
                    <span className="font-semibold text-crimson-600 dark:text-crimson-500">
                      {exam.suspended_students} suspended
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-dashed border-alabaster-300 py-8 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
                No active examinations running right now.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Security Alerts, Pending Reapprovals & Student Performance Table */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Suspicious Activity Alerts */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amberburn-600 dark:text-amberburn-400" />
            <h3 className="font-display text-sm font-bold text-obsidian-900 dark:text-white">
              Suspicious Activity Alerts
            </h3>
          </div>
          <div className="mt-4 space-y-2.5">
            {data?.suspicious_alerts?.length > 0 ? (
              data.suspicious_alerts.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-amberburn-500/30 bg-amberburn-50/70 p-3 dark:bg-amberburn-500/10"
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{ev.student_name}</span>
                    <span className="uppercase text-amberburn-700 dark:text-amberburn-400">
                      {ev.event_type.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-obsidian-700 dark:text-alabaster-300">
                    {ev.quiz_title} {ev.details ? `— ${ev.details}` : ''}
                  </p>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-dashed border-alabaster-300 py-7 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
                No suspicious activity indicators flagged.
              </p>
            )}
          </div>
        </section>

        {/* Pending Reapproval Requests */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-crimson-600 dark:text-crimson-500" />
            <h3 className="font-display text-sm font-bold text-obsidian-900 dark:text-white">
              Pending Approval Requests
            </h3>
          </div>
          <div className="mt-4 space-y-2.5">
            {data?.pending_reapprovals?.length > 0 ? (
              data.pending_reapprovals.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl border border-crimson-500/30 bg-crimson-50/60 p-3 dark:bg-crimson-500/10"
                >
                  <p className="text-xs font-bold text-obsidian-900 dark:text-white">
                    {req.student_name} • {req.quiz_title}
                  </p>
                  <p className="mt-1 text-[11px] text-obsidian-700 dark:text-alabaster-300">
                    {req.student_explanation || req.suspension_reason || 'Requested exam resume.'}
                  </p>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-dashed border-alabaster-300 py-7 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
                No pending reapproval requests.
              </p>
            )}
          </div>
        </section>

        {/* Student Performance Overview */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-obsidian-900 dark:text-white">
              Student Performance
            </h3>
            <Link to="/admin/students" className="text-xs font-semibold text-jade-700 hover:underline dark:text-jade-400">
              View All
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {data?.student_performance_overview?.length > 0 ? (
              data.student_performance_overview.map((stu) => (
                <div
                  key={stu.student_id}
                  className="flex items-center justify-between rounded-xl border border-alabaster-200 bg-alabaster-50 px-3.5 py-2.5 dark:border-obsidian-800 dark:bg-obsidian-800/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-obsidian-900 dark:text-white">
                      {stu.full_name}
                    </p>
                    <p className="tabular-timer text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                      {stu.registration_number} • {stu.completed_quizzes} quizzes
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="tabular-timer text-sm font-extrabold text-jade-700 dark:text-jade-400">
                      {stu.completed_quizzes > 0 ? `${stu.average_percentage}%` : '—'}
                    </p>
                    <p className="text-[10px] text-obsidian-600 dark:text-alabaster-300/70">
                      {stu.warnings_count} warn
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-dashed border-alabaster-300 py-7 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
                Add students to view performance stats.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
