import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Filter,
  HelpCircle,
  Loader2,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchAdminAnalytics } from '../../api/analytics';
import StatCard from '../../components/StatCard';
import { useToast } from '../../context/ToastContext';

const SOURCE_BADGES = {
  manual: 'bg-alabaster-200 text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200',
  import: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300',
  ai: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
};

const TYPE_LABELS = {
  mcq: 'MCQ',
  true_false: 'True / False',
  multi_select: 'Multi-Select',
};

function getAccuracyTone(pct) {
  if (pct < 50) {
    return {
      badge: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-400',
      bar: 'bg-crimson-500',
      label: 'Hard',
    };
  }
  if (pct < 80) {
    return {
      badge: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
      bar: 'bg-amberburn-500',
      label: 'Moderate',
    };
  }
  return {
    badge: 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400',
    bar: 'bg-jade-600',
    label: 'Strong',
  };
}

export default function AnalyticsPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [selectedQuizId, setSelectedQuizId] = useState('');
  const [activeTab, setActiveTab] = useState('quizzes');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAnalytics = async (quizId = selectedQuizId, silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetchAdminAnalytics(quizId);
      setData(res);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load analytics report.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAnalytics(selectedQuizId);
  }, [selectedQuizId]);

  if (loading && !data) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2.5 text-sm font-medium text-obsidian-700 dark:text-alabaster-300">
        <Loader2 className="h-5 w-5 animate-spin text-jade-600 dark:text-jade-400" />
        Computing quiz, student, question &amp; integrity analytics...
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const quizOptions = data?.quiz_options || [];
  const quizWise = data?.quiz_wise || [];
  const studentWise = data?.student_wise || [];
  const questionWise = data?.question_wise || [];
  const suspiciousByType = data?.suspicious_by_type || [];
  const passFailChart = data?.pass_fail_chart || [];
  const hasPassFail = passFailChart.some((entry) => entry.value > 0);

  const q = searchQuery.trim().toLowerCase();
  const filteredQuizzes = q
    ? quizWise.filter(
        (item) =>
          item.title.toLowerCase().includes(q) || item.subject.toLowerCase().includes(q),
      )
    : quizWise;
  const filteredStudents = q
    ? studentWise.filter(
        (item) =>
          item.full_name.toLowerCase().includes(q) ||
          item.registration_number.toLowerCase().includes(q) ||
          (item.department || '').toLowerCase().includes(q),
      )
    : studentWise;
  const filteredQuestions = q
    ? questionWise.filter(
        (item) =>
          item.statement.toLowerCase().includes(q) ||
          item.quiz_title.toLowerCase().includes(q) ||
          item.source.toLowerCase().includes(q),
      )
    : questionWise;

  const selectedQuizTitle = selectedQuizId
    ? quizOptions.find((opt) => String(opt.quiz_id) === String(selectedQuizId))?.title
    : null;

  return (
    <div className="space-y-6">
      {/* Header Control Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-obsidian-700/60 bg-obsidian-900 p-6 text-alabaster-100 shadow-editorial lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-jade-400">
            Institutional Performance &amp; Item Intelligence
          </p>
          <h2 className="mt-1 font-display text-2xl font-extrabold text-white">
            Analytics &amp; Examination Reports
          </h2>
          <p className="mt-1 text-xs text-alabaster-300/80">
            {selectedQuizTitle
              ? `Filtered scope: ${selectedQuizTitle}`
              : 'Aggregated across all evaluated examinations, students, questions, and monitoring events.'}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 lg:w-auto">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-obsidian-700 bg-obsidian-800 px-3 py-2 sm:flex-initial">
            <Filter className="h-3.5 w-3.5 shrink-0 text-jade-400" />
            <select
              aria-label="Filter analytics by quiz"
              value={selectedQuizId}
              onChange={(e) => setSelectedQuizId(e.target.value)}
              className="w-full min-w-0 max-w-full truncate bg-transparent text-xs font-semibold text-white outline-none sm:max-w-[220px]"
            >
              <option value="" className="bg-obsidian-900 text-white">
                All Quizzes (Global)
              </option>
              {quizOptions.map((opt) => (
                <option key={opt.quiz_id} value={opt.quiz_id} className="bg-obsidian-900 text-white">
                  {opt.title}
                </option>
              ))}
            </select>
          </div>

          {selectedQuizId && (
            <button
              type="button"
              onClick={() => setSelectedQuizId('')}
              className="rounded-xl border border-amberburn-500/40 bg-amberburn-500/15 px-3 py-2 text-xs font-semibold text-amberburn-300 transition hover:bg-amberburn-500/25"
            >
              Clear Filter
            </button>
          )}

          <button
            type="button"
            onClick={() => loadAnalytics(selectedQuizId, true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-xl bg-jade-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-jade-500 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* 8 Global KPI Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Average Score"
          value={`${kpis.average_score_pct ?? 0}%`}
          hint={`Across ${kpis.total_evaluated ?? 0} evaluated attempts`}
          icon={BarChart3}
          tone="jade"
          delay={0.02}
        />
        <StatCard
          label="Highest Score"
          value={`${kpis.highest_score_pct ?? 0}%`}
          hint="Peak achieved score"
          icon={TrendingUp}
          tone="jade"
          delay={0.05}
        />
        <StatCard
          label="Lowest Score"
          value={`${kpis.lowest_score_pct ?? 0}%`}
          hint="Minimum achieved score"
          icon={TrendingDown}
          tone="amber"
          delay={0.08}
        />
        <StatCard
          label="Pass Percentage"
          value={`${kpis.pass_percentage ?? 0}%`}
          hint="Met or exceeded passing marks"
          icon={CheckCircle2}
          tone="jade"
          delay={0.11}
        />
        <StatCard
          label="Failure Percentage"
          value={`${kpis.failure_percentage ?? 0}%`}
          hint="Below passing threshold"
          icon={XCircle}
          tone="crimson"
          delay={0.14}
        />
        <StatCard
          label="Evaluated Attempts"
          value={kpis.total_evaluated ?? 0}
          hint="Graded exam submissions"
          icon={Award}
          tone="obsidian"
          delay={0.17}
        />
        <StatCard
          label="Suspicious Events"
          value={kpis.total_security_events ?? 0}
          hint="Recorded monitoring indicators"
          icon={AlertTriangle}
          tone="amber"
          delay={0.2}
        />
        <StatCard
          label="Suspended Runs"
          value={kpis.total_suspensions ?? 0}
          hint="Active or historical suspensions"
          icon={PauseCircle}
          tone="crimson"
          delay={0.23}
        />
      </div>

      {/* Charts Row: Quiz Performance + Pass/Fail Donut */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-8">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-obsidian-900 dark:text-white">
                Quiz-Wise Score Comparison
              </h3>
              <p className="text-xs text-obsidian-600 dark:text-alabaster-300/75">
                Average, highest, and lowest percentage scores across quizzes
              </p>
            </div>
          </div>

          <div className="mt-5 h-72">
            {quizWise.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={quizWise} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D8" opacity={0.4} />
                  <XAxis dataKey="title" tick={{ fontSize: 11 }} interval={0} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="average_score_pct" name="Avg %" fill="#0F766E" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="highest_score_pct" name="High %" fill="#10B981" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="lowest_score_pct" name="Low %" fill="#D97706" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-alabaster-300 bg-alabaster-50 px-6 text-center dark:border-obsidian-700 dark:bg-obsidian-800/40">
                <ClipboardList className="h-8 w-8 text-jade-600/70 dark:text-jade-400/70" />
                <p className="mt-2.5 text-sm font-semibold text-obsidian-800 dark:text-alabaster-100">
                  No graded quiz submissions yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-obsidian-600 dark:text-alabaster-300/75">
                  Once students submit attempts, quiz score distributions will appear here automatically.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Pass vs Failure Donut */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-4">
          <h3 className="font-display text-base font-bold text-obsidian-900 dark:text-white">
            Pass vs. Failure Ratio
          </h3>
          <p className="text-xs text-obsidian-600 dark:text-alabaster-300/75">
            Outcome distribution for evaluated attempts
          </p>

          <div className="mt-4 h-52">
            {hasPassFail ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={passFailChart.filter((entry) => entry.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={4}
                  >
                    {passFailChart
                      .filter((entry) => entry.value > 0)
                      .map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-alabaster-300 bg-alabaster-50 px-4 text-center dark:border-obsidian-700 dark:bg-obsidian-800/40">
                <Award className="h-7 w-7 text-jade-600/70 dark:text-jade-400/70" />
                <p className="mt-2 text-xs font-semibold text-obsidian-700 dark:text-alabaster-200">
                  No pass/fail records yet
                </p>
              </div>
            )}
          </div>

          <div className="mt-3 space-y-2">
            {passFailChart.map((entry) => (
              <div
                key={entry.name}
                className="flex items-center justify-between rounded-xl bg-alabaster-50 px-3 py-2 text-xs dark:bg-obsidian-800/70"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                  {entry.name}
                </span>
                <span className="tabular-timer font-bold">
                  {entry.value} (
                  {entry.name === 'Passed' ? kpis.pass_percentage ?? 0 : kpis.failure_percentage ?? 0}%)
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Suspicious Activity Statistics Chart */}
      <section className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amberburn-600 dark:text-amberburn-400" />
              <h3 className="font-display text-base font-bold text-obsidian-900 dark:text-white">
                Suspicious Activity Statistics
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-obsidian-600 dark:text-alabaster-300/75">
              Frequency of recorded browser events by category. Events are indicators for human review, not definitive proof of misconduct.
            </p>
          </div>
          <span className="tabular-timer inline-flex items-center rounded-full bg-amberburn-100 px-3 py-1 text-xs font-bold text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400">
            {kpis.total_security_events ?? 0} total events
          </span>
        </div>

        <div className="mt-5 h-56">
          {suspiciousByType.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={suspiciousByType} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D8" opacity={0.4} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis dataKey="label" type="category" width={140} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Events Recorded" fill="#D97706" radius={[0, 6, 6, 0]} barSize={22} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-alabaster-300 bg-alabaster-50 px-6 text-center dark:border-obsidian-700 dark:bg-obsidian-800/40">
              <CheckCircle2 className="h-7 w-7 text-jade-600/70 dark:text-jade-400/70" />
              <p className="mt-2 text-xs font-semibold text-obsidian-700 dark:text-alabaster-200">
                Zero suspicious security indicators recorded in this scope.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Detailed Breakdown Tables with Tab Switcher + Search */}
      <section className="rounded-2xl border border-alabaster-300 bg-white shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
        <div className="flex flex-col gap-3 border-b border-alabaster-200 p-4 dark:border-obsidian-800 sm:p-5 md:flex-row md:items-center md:justify-between">
          <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto sm:flex-wrap">
            {[
              { id: 'quizzes', label: 'Quiz-Wise Performance', count: quizWise.length, icon: ClipboardList },
              { id: 'students', label: 'Student-Wise Performance', count: studentWise.length, icon: Users },
              { id: 'questions', label: 'Question-Wise Item Analysis', count: questionWise.length, icon: HelpCircle },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    isActive
                      ? 'bg-obsidian-900 text-white shadow-sm dark:bg-jade-700'
                      : 'bg-alabaster-100 text-obsidian-700 hover:bg-alabaster-200 dark:bg-obsidian-800 dark:text-alabaster-300 dark:hover:bg-obsidian-700'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white text-obsidian-700 dark:bg-obsidian-900 dark:text-alabaster-200'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-obsidian-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeTab}...`}
              className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2 pl-9 pr-3 text-xs text-obsidian-900 outline-none focus:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
            />
          </div>
        </div>

        {/* Tab 1: Quiz-Wise Performance */}
        {activeTab === 'quizzes' && (
          <div className="overflow-x-auto">
            {filteredQuizzes.length > 0 ? (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-alabaster-200 bg-alabaster-50 text-[11px] uppercase tracking-wider text-obsidian-600 dark:border-obsidian-800 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Quiz &amp; Subject</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Evaluated</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Avg %</th>
                    <th className="px-4 py-3.5 font-semibold text-right">High / Low %</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Pass %</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Fail %</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Security Events</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Drill Down</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                  {filteredQuizzes.map((qz) => (
                    <tr key={qz.quiz_id} className="hover:bg-alabaster-50/70 dark:hover:bg-obsidian-800/40">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-obsidian-900 dark:text-white">{qz.title}</p>
                        <p className="text-[11px] text-obsidian-600 dark:text-alabaster-300/75">{qz.subject}</p>
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right font-semibold">
                        {qz.attempts_evaluated}
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right font-bold text-jade-700 dark:text-jade-400">
                        {qz.average_score_pct}%
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right text-obsidian-700 dark:text-alabaster-200">
                        {qz.highest_score_pct}% / {qz.lowest_score_pct}%
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                        {qz.pass_percentage}%
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right font-semibold text-crimson-600 dark:text-crimson-400">
                        {qz.failure_percentage}%
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right">
                        <span
                          className={`rounded-full px-2 py-0.5 font-bold ${
                            qz.suspicious_events > 0
                              ? 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400'
                              : 'bg-alabaster-100 text-obsidian-600 dark:bg-obsidian-800 dark:text-alabaster-300'
                          }`}
                        >
                          {qz.suspicious_events}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedQuizId(String(qz.quiz_id))}
                          className="rounded-lg border border-jade-600/40 px-2.5 py-1 text-[11px] font-semibold text-jade-700 transition hover:bg-jade-600 hover:text-white dark:text-jade-400 dark:hover:bg-jade-600 dark:hover:text-white"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="py-12 text-center text-xs text-obsidian-600 dark:text-alabaster-300/75">
                No quiz-wise performance records match your current filter.
              </p>
            )}
          </div>
        )}

        {/* Tab 2: Student-Wise Performance */}
        {activeTab === 'students' && (
          <div className="overflow-x-auto">
            {filteredStudents.length > 0 ? (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-alabaster-200 bg-alabaster-50 text-[11px] uppercase tracking-wider text-obsidian-600 dark:border-obsidian-800 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Student</th>
                    <th className="px-4 py-3.5 font-semibold">Reg. Number</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Quizzes</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Passed</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Avg %</th>
                    <th className="px-4 py-3.5 font-semibold text-right">High / Low %</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Security Events</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Warnings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                  {filteredStudents.map((stu) => (
                    <tr key={stu.student_id} className="hover:bg-alabaster-50/70 dark:hover:bg-obsidian-800/40">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-obsidian-900 dark:text-white">{stu.full_name}</p>
                        {stu.department && (
                          <p className="text-[11px] text-obsidian-600 dark:text-alabaster-300/75">{stu.department}</p>
                        )}
                      </td>
                      <td className="tabular-timer px-4 py-3.5 font-medium text-obsidian-700 dark:text-alabaster-200">
                        {stu.registration_number}
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right font-semibold">
                        {stu.evaluated_quizzes}
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                        {stu.passed_count} / {stu.evaluated_quizzes}
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right font-bold text-jade-700 dark:text-jade-400">
                        {stu.average_score_pct}%
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right text-obsidian-700 dark:text-alabaster-200">
                        {stu.highest_score_pct}% / {stu.lowest_score_pct}%
                      </td>
                      <td className="tabular-timer px-4 py-3.5 text-right">
                        <span
                          className={`rounded-full px-2 py-0.5 font-bold ${
                            stu.suspicious_events > 0
                              ? 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400'
                              : 'bg-alabaster-100 text-obsidian-600 dark:bg-obsidian-800 dark:text-alabaster-300'
                          }`}
                        >
                          {stu.suspicious_events}
                        </span>
                      </td>
                      <td className="tabular-timer px-5 py-3.5 text-right">
                        <span
                          className={`rounded-full px-2 py-0.5 font-bold ${
                            stu.warnings_count > 0
                              ? 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-400'
                              : 'bg-alabaster-100 text-obsidian-600 dark:bg-obsidian-800 dark:text-alabaster-300'
                          }`}
                        >
                          {stu.warnings_count}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="py-12 text-center text-xs text-obsidian-600 dark:text-alabaster-300/75">
                No student performance records match your current filter.
              </p>
            )}
          </div>
        )}

        {/* Tab 3: Question-Wise Item Accuracy Analysis */}
        {activeTab === 'questions' && (
          <div className="overflow-x-auto">
            {filteredQuestions.length > 0 ? (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-alabaster-200 bg-alabaster-50 text-[11px] uppercase tracking-wider text-obsidian-600 dark:border-obsidian-800 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Question (Hardest First)</th>
                    <th className="px-4 py-3.5 font-semibold">Type / Source</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Responses</th>
                    <th className="px-4 py-3.5 font-semibold text-right">Avg Marks</th>
                    <th className="px-5 py-3.5 font-semibold">Accuracy %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                  {filteredQuestions.map((item) => {
                    const tone = getAccuracyTone(item.accuracy_pct);
                    return (
                      <tr key={item.question_id} className="hover:bg-alabaster-50/70 dark:hover:bg-obsidian-800/40">
                        <td className="max-w-md px-5 py-3.5">
                          <p className="line-clamp-2 font-semibold text-obsidian-900 dark:text-white">
                            {item.statement}
                          </p>
                          <p className="mt-0.5 text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                            {item.quiz_title}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-alabaster-100 px-2 py-0.5 text-[10px] font-bold text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200">
                              {TYPE_LABELS[item.question_type] || item.question_type}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                SOURCE_BADGES[item.source] || SOURCE_BADGES.manual
                              }`}
                            >
                              {item.source}
                            </span>
                          </div>
                        </td>
                        <td className="tabular-timer px-4 py-3.5 text-right font-semibold">
                          {item.correct_responses} / {item.total_responses}
                        </td>
                        <td className="tabular-timer px-4 py-3.5 text-right text-obsidian-700 dark:text-alabaster-200">
                          {item.average_marks_awarded} / {item.max_marks}
                        </td>
                        <td className="min-w-[160px] px-5 py-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`tabular-timer rounded-full px-2 py-0.5 text-[11px] font-bold ${tone.badge}`}>
                              {item.accuracy_pct}% • {tone.label}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-alabaster-200 dark:bg-obsidian-800">
                            <div
                              className={`h-full rounded-full ${tone.bar}`}
                              style={{ width: `${Math.min(100, Math.max(0, item.accuracy_pct))}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="py-12 text-center text-xs text-obsidian-600 dark:text-alabaster-300/75">
                No evaluated question responses yet.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
