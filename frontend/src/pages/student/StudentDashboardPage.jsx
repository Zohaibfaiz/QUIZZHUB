import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Lock,
  PauseCircle,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  acknowledgeWarning,
  fetchMyReapprovals,
  fetchStudentDashboard,
  fetchStudentReleasedScorecard,
  startQuizAttempt,
} from '../../api/student';
import ScorecardModal from '../../components/ScorecardModal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const SEVERITY_BADGE = {
  low: 'bg-alabaster-200 text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200',
  medium: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
  high: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500',
};

const REAPPROVAL_BADGE = {
  pending: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
  approved: 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400',
  rejected: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500',
};

export default function StudentDashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [reapprovals, setReapprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [startingQuizId, setStartingQuizId] = useState(null);
  const [scorecardOpen, setScorecardOpen] = useState(false);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  const [scorecard, setScorecard] = useState(null);

  const openReleasedScorecard = async (attemptId) => {
    setScorecardOpen(true);
    setScorecardLoading(true);
    setScorecard(null);
    try {
      const res = await fetchStudentReleasedScorecard(attemptId);
      setScorecard(res);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Results are not available yet.', 'error');
      setScorecardOpen(false);
    } finally {
      setScorecardLoading(false);
    }
  };

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [res, reappRes] = await Promise.all([
        fetchStudentDashboard(),
        fetchMyReapprovals().catch(() => []),
      ]);
      setData(res);
      setReapprovals(Array.isArray(reappRes) ? reappRes : []);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load your dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleStartOrContinue = async (quiz) => {
    if (quiz.active_attempt_id) {
      navigate(`/student/exam/${quiz.active_attempt_id}`);
      return;
    }
    setStartingQuizId(quiz.quiz_id);
    try {
      const session = await startQuizAttempt(quiz.quiz_id);
      navigate(`/student/exam/${session.attempt_id}`);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Unable to start quiz right now.', 'error');
    } finally {
      setStartingQuizId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-obsidian-600 dark:text-alabaster-300">
        <Loader2 className="h-5 w-5 animate-spin text-jade-600" />
        Loading your assigned examinations...
      </div>
    );
  }

  const profile = user?.student_profile;
  const stats = data?.stats || {};

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <section className="rounded-2xl border border-obsidian-700/70 bg-obsidian-900 p-6 text-alabaster-100 shadow-editorial">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amberburn-400">
              Student Workspace
            </p>
            <h1 className="mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl">
              Welcome, {user?.full_name}
            </h1>
            <div className="mt-2.5 flex flex-wrap gap-2 text-xs text-alabaster-300/85">
              {profile?.registration_number && (
                <span className="tabular-timer rounded-lg border border-obsidian-700 bg-obsidian-800 px-2.5 py-1 font-semibold">
                  Reg #: {profile.registration_number}
                </span>
              )}
              {profile?.department && (
                <span className="rounded-lg border border-obsidian-700 bg-obsidian-800 px-2.5 py-1">
                  {profile.department}
                </span>
              )}
              {profile?.batch && (
                <span className="rounded-lg border border-obsidian-700 bg-obsidian-800 px-2.5 py-1">
                  {profile.batch}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: 'Available', val: stats.available_count ?? 0, color: 'text-jade-400' },
              { label: 'Upcoming', val: stats.upcoming_count ?? 0, color: 'text-amberburn-400' },
              { label: 'Completed', val: stats.completed_count ?? 0, color: 'text-white' },
              { label: 'Warnings', val: stats.warnings_count ?? 0, color: 'text-crimson-500' },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-obsidian-700 bg-obsidian-800 px-4 py-2.5 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-alabaster-300/70">{s.label}</p>
                <p className={`tabular-timer mt-0.5 text-xl font-extrabold ${s.color}`}>{s.val}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 1: Available & Active Assigned Quizzes */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BookOpenCheck className="h-5 w-5 text-jade-700 dark:text-jade-400" />
            <h2 className="font-display text-lg font-extrabold text-obsidian-900 dark:text-white">
              Available &amp; Active Quizzes
            </h2>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 rounded-xl border border-alabaster-300 bg-white px-3 py-1.5 text-xs font-semibold text-obsidian-700 hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-alabaster-200"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {data?.available_quizzes?.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-alabaster-300 bg-white py-12 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
            <BookOpenCheck className="mx-auto h-9 w-9 text-jade-600/50" />
            <p className="mt-3 text-sm font-bold text-obsidian-900 dark:text-white">
              No active quizzes assigned right now
            </p>
            <p className="mt-1 text-xs text-obsidian-600 dark:text-alabaster-300/75">
              When your administrator publishes and assigns a quiz to you, it will appear here immediately.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {data.available_quizzes.map((quiz, idx) => {
              const isSuspended = quiz.active_attempt_status === 'suspended';
              const isApproved = quiz.active_attempt_status === 'approved_to_resume';
              const isInProgress = quiz.active_attempt_status === 'in_progress';
              const attemptsExhausted = !quiz.active_attempt_id && quiz.attempts_used >= quiz.max_attempts;

              return (
                <motion.article
                  key={quiz.quiz_id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: idx * 0.05 }}
                  className="flex flex-col justify-between rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm transition hover:border-jade-500/50 hover:shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded-lg bg-alabaster-200 px-2.5 py-1 text-[11px] font-bold text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200">
                        {quiz.subject}
                      </span>
                      {isSuspended ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-crimson-50 px-2.5 py-0.5 text-[11px] font-bold text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500">
                          <PauseCircle className="h-3.5 w-3.5" /> Suspended
                        </span>
                      ) : isApproved ? (
                        <span className="rounded-full bg-amberburn-100 px-2.5 py-0.5 text-[11px] font-bold text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400">
                          Reapproved — Ready to Resume
                        </span>
                      ) : isInProgress ? (
                        <span className="rounded-full bg-jade-100 px-2.5 py-0.5 text-[11px] font-bold text-jade-800 dark:bg-jade-500/20 dark:text-jade-400">
                          In Progress
                        </span>
                      ) : (
                        <span className="rounded-full bg-jade-100 px-2.5 py-0.5 text-[11px] font-bold text-jade-800 dark:bg-jade-500/20 dark:text-jade-400">
                          Open Now
                        </span>
                      )}
                    </div>

                    <h3 className="mt-3 font-display text-lg font-extrabold text-obsidian-900 dark:text-white">
                      {quiz.title}
                    </h3>
                    {quiz.description && (
                      <p className="mt-1 text-xs leading-relaxed text-obsidian-600 dark:text-alabaster-300/80">
                        {quiz.description}
                      </p>
                    )}

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-alabaster-50 p-3 text-center dark:bg-obsidian-800/60">
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-obsidian-600 dark:text-alabaster-300/70">
                          Duration
                        </p>
                        <p className="tabular-timer mt-0.5 text-sm font-extrabold">{quiz.duration_minutes} min</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-obsidian-600 dark:text-alabaster-300/70">
                          Questions
                        </p>
                        <p className="tabular-timer mt-0.5 text-sm font-extrabold">{quiz.questions_count}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-obsidian-600 dark:text-alabaster-300/70">
                          Marks
                        </p>
                        <p className="tabular-timer mt-0.5 text-sm font-extrabold text-jade-700 dark:text-jade-400">
                          {Number(quiz.total_marks)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-medium text-obsidian-600 dark:text-alabaster-300/80">
                      <span className="rounded-md border border-alabaster-300 px-2 py-0.5 dark:border-obsidian-700">
                        Attempts: {quiz.attempts_used} / {quiz.max_attempts}
                      </span>
                      {quiz.negative_marking && (
                        <span className="rounded-md border border-crimson-500/30 bg-crimson-50 px-2 py-0.5 text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
                          Negative Marking: -{Number(quiz.negative_mark_value)}
                        </span>
                      )}
                      {!quiz.allow_back_navigation && (
                        <span className="rounded-md border border-amberburn-500/30 bg-amberburn-50 px-2 py-0.5 text-amberburn-700 dark:bg-amberburn-500/10 dark:text-amberburn-400">
                          Forward-Only Navigation
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 border-t border-alabaster-200 pt-4 dark:border-obsidian-800">
                    {attemptsExhausted ? (
                      <div className="flex items-center justify-center gap-2 rounded-xl bg-alabaster-200 py-2.5 text-xs font-bold text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-300">
                        <CheckCircle2 className="h-4 w-4 text-jade-600" />
                        Attempt Completed
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={startingQuizId === quiz.quiz_id}
                        onClick={() => handleStartOrContinue(quiz)}
                        className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition disabled:opacity-60 ${
                          isSuspended
                            ? 'bg-crimson-600 hover:bg-crimson-700'
                            : isApproved
                              ? 'bg-amberburn-600 hover:bg-amberburn-700'
                              : 'bg-jade-700 hover:bg-jade-800 shadow-editorial'
                        }`}
                      >
                        {startingQuizId === quiz.quiz_id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )}
                        {isSuspended
                          ? 'View Suspension Status'
                          : isApproved
                            ? 'Open Approved Exam'
                            : isInProgress
                              ? 'Continue Exam'
                              : 'Start Quiz'}
                      </button>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Upcoming Scheduled Quizzes */}
      {data?.upcoming_quizzes?.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-5 w-5 text-amberburn-600 dark:text-amberburn-400" />
            <h2 className="font-display text-lg font-extrabold text-obsidian-900 dark:text-white">
              Upcoming Scheduled Quizzes
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {data.upcoming_quizzes.map((quiz) => (
              <div
                key={quiz.quiz_id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-alabaster-300 bg-white p-5 dark:border-obsidian-800 dark:bg-obsidian-900"
              >
                <div>
                  <span className="text-[11px] font-bold uppercase text-amberburn-700 dark:text-amberburn-400">
                    {quiz.subject}
                  </span>
                  <h3 className="mt-0.5 font-display text-base font-extrabold text-obsidian-900 dark:text-white">
                    {quiz.title}
                  </h3>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-obsidian-600 dark:text-alabaster-300">
                    <Clock className="h-3.5 w-3.5 text-amberburn-600" />
                    Opens: {quiz.start_time ? new Date(quiz.start_time).toLocaleString() : 'Scheduled'}
                  </p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/15 dark:text-amberburn-400">
                  <Lock className="h-4 w-4" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 2.5: Reapproval Requests Tracker */}
      {reapprovals.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-crimson-600 dark:text-crimson-400" />
            <h2 className="font-display text-lg font-extrabold text-obsidian-900 dark:text-white">
              Reapproval Requests
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {reapprovals.map((req) => (
              <div
                key={req.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-extrabold text-obsidian-900 dark:text-white">
                      {req.quiz_title || `Attempt #${req.attempt_id}`}
                    </h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        REAPPROVAL_BADGE[req.status] || REAPPROVAL_BADGE.pending
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  {req.student_explanation && (
                    <p className="mt-2 text-xs text-obsidian-700 dark:text-alabaster-300">
                      <span className="font-semibold">Your explanation:</span> {req.student_explanation}
                    </p>
                  )}
                  {req.admin_response && (
                    <p className="mt-1.5 rounded-xl bg-alabaster-50 px-3 py-2 text-xs text-obsidian-800 dark:bg-obsidian-800/70 dark:text-alabaster-200">
                      <span className="font-semibold">Admin response:</span> {req.admin_response}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-alabaster-200 pt-3 text-[11px] text-obsidian-500 dark:border-obsidian-800 dark:text-alabaster-300/70">
                  <span>Submitted {new Date(req.created_at).toLocaleString()}</span>
                  {req.status === 'approved' && req.attempt_status === 'approved_to_resume' && (
                    <button
                      type="button"
                      onClick={() => navigate(`/student/exam/${req.attempt_id}`)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amberburn-600 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-amberburn-700"
                    >
                      <Play className="h-3 w-3" /> Resume Exam
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 3: Quiz History & Warnings */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Quiz History */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-8">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-jade-700 dark:text-jade-400" />
            <h2 className="font-display text-base font-extrabold text-obsidian-900 dark:text-white">
              Quiz History &amp; Results
            </h2>
          </div>

          {!data?.quiz_history?.length ? (
            <p className="mt-4 rounded-xl border border-dashed border-alabaster-300 py-10 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
              Completed quizzes and released results will appear here.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-alabaster-200 dark:border-obsidian-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-alabaster-50 font-bold uppercase text-obsidian-600 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                  <tr>
                    <th className="px-4 py-2.5">Quiz</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Submitted</th>
                    <th className="px-4 py-2.5 text-right">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                  {data.quiz_history.map((item) => (
                    <tr key={item.attempt_id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-obsidian-900 dark:text-white">{item.quiz_title}</p>
                        <p className="text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                          {item.subject} • Attempt #{item.attempt_number}
                        </p>
                      </td>
                      <td className="px-3 py-3 uppercase font-semibold">{item.status}</td>
                      <td className="px-3 py-3 text-obsidian-600 dark:text-alabaster-300/80">
                        {item.submitted_at ? new Date(item.submitted_at).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {item.result_visible && item.obtained_marks !== null ? (
                          <div className="inline-flex items-center gap-2">
                            <span
                              className={`tabular-timer font-bold ${
                                item.is_passed ? 'text-jade-700 dark:text-jade-400' : 'text-crimson-600'
                              }`}
                            >
                              {Number(item.obtained_marks)} / {Number(item.total_marks)} ({Number(item.percentage)}%)
                            </span>
                            <button
                              type="button"
                              onClick={() => openReleasedScorecard(item.attempt_id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-jade-600/40 bg-jade-50 px-2 py-1 text-[10px] font-bold text-jade-800 hover:bg-jade-100 dark:bg-jade-500/15 dark:text-jade-400"
                            >
                              <Eye className="h-3 w-3" /> Details
                            </button>
                          </div>
                        ) : (
                          <span className="rounded-md bg-alabaster-200 px-2 py-0.5 text-[10px] font-semibold text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-300">
                            Pending Admin Release
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Warnings Panel */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amberburn-600 dark:text-amberburn-400" />
            <h2 className="font-display text-base font-extrabold text-obsidian-900 dark:text-white">
              Warnings &amp; Notices
            </h2>
          </div>

          {!data?.warnings?.length ? (
            <div className="mt-4 rounded-xl border border-dashed border-alabaster-300 py-10 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
              <CheckCircle2 className="mx-auto h-7 w-7 text-jade-600/60" />
              <p className="mt-2 font-semibold">Clean record — no warnings issued.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {data.warnings.map((w) => (
                <div
                  key={w.id}
                  className="rounded-xl border border-alabaster-200 bg-alabaster-50 p-3.5 dark:border-obsidian-800 dark:bg-obsidian-800/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${SEVERITY_BADGE[w.severity] || SEVERITY_BADGE.medium}`}>
                      <AlertTriangle className="h-3 w-3" />
                      {w.severity}
                    </span>
                    <span className="text-[10px] text-obsidian-600 dark:text-alabaster-300/70">
                      {new Date(w.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-obsidian-900 dark:text-alabaster-100">
                    {w.message}
                  </p>
                  <div className="mt-2.5 flex justify-end">
                    {w.is_acknowledged ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-jade-700 dark:text-jade-400">
                        <CheckCircle2 className="h-3 w-3" /> Acknowledged
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await acknowledgeWarning(w.id);
                            showToast('Warning acknowledged.', 'info');
                            await loadDashboard();
                          } catch {
                            showToast('Failed to acknowledge warning.', 'error');
                          }
                        }}
                        className="rounded-lg border border-alabaster-300 px-2.5 py-1 text-[10px] font-bold text-obsidian-800 hover:border-jade-600 hover:text-jade-700 dark:border-obsidian-700 dark:text-alabaster-200"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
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
