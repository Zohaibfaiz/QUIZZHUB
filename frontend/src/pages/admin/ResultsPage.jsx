import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Loader2,
  Percent,
  Search,
  XCircle,
} from 'lucide-react';
import {
  exportResultsFile,
  fetchAdminResults,
  fetchAdminScorecard,
  toggleQuizResultVisibility,
} from '../../api/results';
import ScorecardModal from '../../components/ScorecardModal';
import StatCard from '../../components/StatCard';
import { useToast } from '../../context/ToastContext';

export default function ResultsPage() {
  const { showToast } = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [quizId, setQuizId] = useState('');
  const [outcome, setOutcome] = useState('all');
  const [search, setSearch] = useState('');

  const [exporting, setExporting] = useState('');
  const [togglingQuizId, setTogglingQuizId] = useState(null);

  // Scorecard modal
  const [scorecardOpen, setScorecardOpen] = useState(false);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  const [scorecard, setScorecard] = useState(null);

  const loadResults = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminResults({ quizId, outcome, q: search });
      setData(res);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load results ledger.', 'error');
    } finally {
      setLoading(false);
    }
  }, [quizId, outcome, search, showToast]);

  useEffect(() => {
    const t = setTimeout(() => loadResults(), 220);
    return () => clearTimeout(t);
  }, [loadResults]);

  const handleToggleVisibility = async (quiz) => {
    setTogglingQuizId(quiz.quiz_id);
    try {
      const res = await toggleQuizResultVisibility(quiz.quiz_id, !quiz.result_visible);
      showToast(res.message, res.result_visible ? 'success' : 'info');
      await loadResults();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to toggle result visibility.', 'error');
    } finally {
      setTogglingQuizId(null);
    }
  };

  const handleExport = async (format) => {
    setExporting(format);
    try {
      await exportResultsFile({ format, quizId, outcome, q: search });
      showToast(`Exported results report (.${format}).`, 'success');
    } catch (err) {
      showToast(err?.response?.data?.detail || `Failed to export .${format}.`, 'error');
    } finally {
      setExporting('');
    }
  };

  const openScorecard = async (attemptId) => {
    setScorecardOpen(true);
    setScorecardLoading(true);
    setScorecard(null);
    try {
      const res = await fetchAdminScorecard(attemptId);
      setScorecard(res);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load scorecard.', 'error');
      setScorecardOpen(false);
    } finally {
      setScorecardLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Export Buttons */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
            Evaluation &amp; Results Ledger
          </h2>
          <p className="mt-0.5 text-sm text-obsidian-600 dark:text-alabaster-300">
            Inspect automatically graded scores, control when students can view results, and export Excel/CSV reports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-4 py-2.5 text-xs font-bold text-white shadow-editorial hover:bg-jade-800 disabled:opacity-60"
          >
            {exporting === 'xlsx' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-2 rounded-xl border border-alabaster-300 bg-white px-4 py-2.5 text-xs font-bold text-obsidian-900 hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-white"
          >
            {exporting === 'csv' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Evaluated Runs" value={data?.total_results ?? 0} icon={Award} tone="obsidian" />
        <StatCard
          label="Passed"
          value={data?.passed_count ?? 0}
          hint={`${data?.pass_rate ?? 0}% pass rate`}
          icon={CheckCircle2}
          tone="jade"
        />
        <StatCard label="Failed" value={data?.failed_count ?? 0} icon={XCircle} tone="crimson" />
        <StatCard
          label="Average Score"
          value={`${data?.average_percentage ?? 0}%`}
          icon={Percent}
          tone="amber"
        />
      </div>

      {/* Per-Quiz Result Release Controls */}
      {data?.quizzes?.length > 0 && (
        <section className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
          <h3 className="font-display text-sm font-extrabold text-obsidian-900 dark:text-white">
            Quiz Result Visibility Controls
          </h3>
          <p className="text-xs text-obsidian-600 dark:text-alabaster-300/75">
            Students can only inspect their scorecards when a quiz is toggled to Released.
          </p>
          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {data.quizzes.map((qz) => (
              <div
                key={qz.quiz_id}
                className="flex items-center justify-between gap-2 rounded-xl border border-alabaster-200 bg-alabaster-50 px-3.5 py-2.5 dark:border-obsidian-800 dark:bg-obsidian-800/50"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-obsidian-900 dark:text-white">{qz.title}</p>
                  <p className="tabular-timer text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                    {qz.evaluated_count} graded
                  </p>
                </div>
                <button
                  type="button"
                  disabled={togglingQuizId === qz.quiz_id}
                  onClick={() => handleToggleVisibility(qz)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                    qz.result_visible
                      ? 'bg-jade-100 text-jade-800 hover:bg-jade-200 dark:bg-jade-500/20 dark:text-jade-400'
                      : 'bg-alabaster-200 text-obsidian-700 hover:bg-amberburn-100 hover:text-amberburn-700 dark:bg-obsidian-800 dark:text-alabaster-300'
                  }`}
                >
                  {togglingQuizId === qz.quiz_id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : qz.result_visible ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                  {qz.result_visible ? 'Released' : 'Hidden'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-alabaster-300 bg-white p-4 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student name, reg #, email, or quiz..."
            className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2 pl-10 pr-4 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={quizId}
            onChange={(e) => setQuizId(e.target.value)}
            className="rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2 text-xs font-semibold dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
          >
            <option value="">All Quizzes</option>
            {(data?.quizzes || []).map((q) => (
              <option key={q.quiz_id} value={q.quiz_id}>
                {q.title}
              </option>
            ))}
          </select>

          <div className="flex gap-1 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
            {['all', 'passed', 'failed'].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setOutcome(val)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize transition ${
                  outcome === val
                    ? 'bg-obsidian-900 text-white dark:bg-jade-700'
                    : 'text-obsidian-700 dark:text-alabaster-300'
                }`}
              >
                {val}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="overflow-hidden rounded-2xl border border-alabaster-300 bg-white shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs">
            <Loader2 className="h-5 w-5 animate-spin text-jade-600" /> Loading graded results...
          </div>
        ) : !data?.items?.length ? (
          <div className="py-16 text-center">
            <Award className="mx-auto h-10 w-10 text-jade-600/50" />
            <p className="mt-3 text-sm font-bold">No evaluated results match your filters</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-alabaster-200 bg-alabaster-50 font-bold uppercase text-obsidian-600 dark:border-obsidian-800 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                <tr>
                  <th className="px-5 py-3.5">Student</th>
                  <th className="px-3 py-3.5">Quiz</th>
                  <th className="px-3 py-3.5">C / W / U</th>
                  <th className="px-3 py-3.5">Marks &amp; %</th>
                  <th className="px-3 py-3.5">Outcome</th>
                  <th className="px-3 py-3.5">Visibility</th>
                  <th className="px-5 py-3.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                {data.items.map((item) => (
                  <tr key={item.result_id} className="hover:bg-alabaster-50/70 dark:hover:bg-obsidian-800/40">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-obsidian-900 dark:text-white">{item.student_name}</p>
                      <p className="tabular-timer text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                        {item.registration_number}
                      </p>
                    </td>
                    <td className="px-3 py-3.5">
                      <p className="font-semibold text-obsidian-900 dark:text-white">{item.quiz_title}</p>
                      <p className="text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                        {item.subject} • Att #{item.attempt_number}
                      </p>
                    </td>
                    <td className="tabular-timer px-3 py-3.5 font-semibold">
                      <span className="text-jade-700 dark:text-jade-400">{item.correct_answers}</span> /{' '}
                      <span className="text-crimson-600">{item.incorrect_answers}</span> /{' '}
                      <span className="opacity-65">{item.unanswered_questions}</span>
                    </td>
                    <td className="tabular-timer px-3 py-3.5 font-bold">
                      {Number(item.obtained_marks)} / {Number(item.total_marks)}{' '}
                      <span className="text-jade-700 dark:text-jade-400">({Number(item.percentage)}%)</span>
                    </td>
                    <td className="px-3 py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          item.is_passed
                            ? 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400'
                            : 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500'
                        }`}
                      >
                        {item.is_passed ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                    <td className="px-3 py-3.5 text-[11px] font-semibold">
                      {item.result_visible ? (
                        <span className="text-jade-700 dark:text-jade-400">Released</span>
                      ) : (
                        <span className="text-obsidian-600/75 dark:text-alabaster-300/60">Hidden</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openScorecard(item.attempt_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-alabaster-300 px-2.5 py-1.5 text-[11px] font-bold hover:border-jade-600 dark:border-obsidian-700"
                      >
                        <Eye className="h-3.5 w-3.5" /> Scorecard
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ScorecardModal
        isOpen={scorecardOpen}
        onClose={() => setScorecardOpen(false)}
        loading={scorecardLoading}
        scorecard={scorecard}
      />
    </div>
  );
}
