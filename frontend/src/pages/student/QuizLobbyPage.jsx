import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Lock,
  Maximize2,
  PauseCircle,
  Play,
  ShieldAlert,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { fetchStudentQuizEntry, startQuizAttempt } from '../../api/student';
import { useToast } from '../../context/ToastContext';

export default function QuizLobbyPage() {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorDetail, setErrorDetail] = useState('');
  const [starting, setStarting] = useState(false);

  const loadQuiz = useCallback(async () => {
    setLoading(true);
    setErrorDetail('');
    try {
      const res = await fetchStudentQuizEntry(quizId);
      setQuiz(res);
    } catch (err) {
      setErrorDetail(
        err?.response?.data?.detail || 'Unable to access this quiz link. Please check with your administrator.',
      );
    } finally {
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    loadQuiz();
  }, [loadQuiz]);

  const handleLaunchExam = async () => {
    if (!quiz) return;
    if (quiz.active_attempt_id) {
      navigate(`/student/exam/${quiz.active_attempt_id}`);
      return;
    }
    setStarting(true);
    try {
      const session = await startQuizAttempt(quiz.quiz_id);
      navigate(`/student/exam/${session.attempt_id}`);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Unable to start exam right now.', 'error');
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center gap-2.5 text-sm font-medium text-obsidian-700 dark:text-alabaster-300">
        <Loader2 className="h-5 w-5 animate-spin text-jade-600 dark:text-jade-400" />
        Verifying exam access &amp; proctoring policy...
      </div>
    );
  }

  if (errorDetail || !quiz) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-crimson-500/35 bg-white p-8 text-center shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-crimson-50 text-crimson-600 dark:bg-crimson-500/15 dark:text-crimson-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-xl font-extrabold text-obsidian-900 dark:text-white">
          Quiz Access Unavailable
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-obsidian-600 dark:text-alabaster-300">
          {errorDetail}
        </p>
        <Link
          to="/student/dashboard"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-obsidian-900 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-jade-700 dark:bg-jade-700 dark:hover:bg-jade-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Go to My Dashboard
        </Link>
      </div>
    );
  }

  const isSuspended = quiz.active_attempt_status === 'suspended';
  const isApproved = quiz.active_attempt_status === 'approved_to_resume';
  const isInProgress = quiz.active_attempt_status === 'in_progress';
  const isScheduled = quiz.status === 'scheduled';
  const attemptsExhausted = !quiz.active_attempt_id && quiz.attempts_used >= quiz.max_attempts;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        to="/student/dashboard"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-obsidian-600 hover:text-jade-700 dark:text-alabaster-300 dark:hover:text-jade-400"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Student Dashboard
      </Link>

      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="overflow-hidden rounded-2xl border border-alabaster-300 bg-white shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900"
      >
        {/* Dark Obsidian Exam Header */}
        <div className="border-b border-obsidian-800 bg-obsidian-900 p-6 text-alabaster-100 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-lg bg-obsidian-800 px-3 py-1 text-xs font-bold text-amberburn-400">
              {quiz.subject}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-jade-500/15 px-3 py-1 text-[11px] font-bold uppercase text-jade-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Monitored Examination
            </span>
          </div>

          <h1 className="mt-4 font-display text-2xl font-extrabold text-white sm:text-3xl">
            {quiz.title}
          </h1>
          {quiz.description && (
            <p className="mt-2 text-sm leading-relaxed text-alabaster-300/85">{quiz.description}</p>
          )}

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-800/80 px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-alabaster-300/70">Duration</p>
              <p className="tabular-timer mt-0.5 text-lg font-extrabold text-white">{quiz.duration_minutes} min</p>
            </div>
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-800/80 px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-alabaster-300/70">Questions</p>
              <p className="tabular-timer mt-0.5 text-lg font-extrabold text-white">{quiz.questions_count}</p>
            </div>
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-800/80 px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-alabaster-300/70">Total / Pass</p>
              <p className="tabular-timer mt-0.5 text-lg font-extrabold text-jade-400">
                {Number(quiz.total_marks)} / {Number(quiz.passing_marks)}
              </p>
            </div>
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-800/80 px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-alabaster-300/70">Attempts</p>
              <p className="tabular-timer mt-0.5 text-lg font-extrabold text-amberburn-400">
                {quiz.attempts_used} / {quiz.max_attempts}
              </p>
            </div>
          </div>
        </div>

        {/* Monitoring & Integrity Instructions */}
        <div className="space-y-5 p-6 sm:p-8">
          <div>
            <h2 className="flex items-center gap-2 font-display text-sm font-extrabold uppercase tracking-wider text-obsidian-900 dark:text-white">
              <Eye className="h-4 w-4 text-jade-700 dark:text-jade-400" />
              Active Examination Rules &amp; Live Tracking
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="flex items-start gap-3 rounded-xl border border-alabaster-200 bg-alabaster-50 p-3.5 dark:border-obsidian-800 dark:bg-obsidian-800/60">
                <Timer className="mt-0.5 h-4 w-4 shrink-0 text-jade-700 dark:text-jade-400" />
                <div>
                  <p className="text-xs font-bold text-obsidian-900 dark:text-white">Server-Controlled Timer</p>
                  <p className="mt-0.5 text-[11px] text-obsidian-600 dark:text-alabaster-300/80">
                    Countdown runs on the server and auto-submits when time expires. Answers save automatically.
                  </p>
                </div>
              </div>

              {quiz.require_fullscreen && (
                <div className="flex items-start gap-3 rounded-xl border border-alabaster-200 bg-alabaster-50 p-3.5 dark:border-obsidian-800 dark:bg-obsidian-800/60">
                  <Maximize2 className="mt-0.5 h-4 w-4 shrink-0 text-amberburn-600 dark:text-amberburn-400" />
                  <div>
                    <p className="text-xs font-bold text-obsidian-900 dark:text-white">Fullscreen Mode Required</p>
                    <p className="mt-0.5 text-[11px] text-obsidian-600 dark:text-alabaster-300/80">
                      Exiting fullscreen during the quiz is logged in real time for administrator review.
                    </p>
                  </div>
                </div>
              )}

              {quiz.detect_tab_switch && (
                <div className="flex items-start gap-3 rounded-xl border border-alabaster-200 bg-alabaster-50 p-3.5 dark:border-obsidian-800 dark:bg-obsidian-800/60">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-crimson-600 dark:text-crimson-400" />
                  <div>
                    <p className="text-xs font-bold text-obsidian-900 dark:text-white">Tab-Switch &amp; Focus Tracking</p>
                    <p className="mt-0.5 text-[11px] text-obsidian-600 dark:text-alabaster-300/80">
                      Warning at {quiz.warning_threshold} event(s); automatic suspension at {quiz.suspension_threshold} event(s) requiring Admin reapproval.
                    </p>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-3 rounded-xl border border-alabaster-200 bg-alabaster-50 p-3.5 dark:border-obsidian-800 dark:bg-obsidian-800/60">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amberburn-600 dark:text-amberburn-400" />
                <div>
                  <p className="text-xs font-bold text-obsidian-900 dark:text-white">Navigation &amp; Marking</p>
                  <p className="mt-0.5 text-[11px] text-obsidian-600 dark:text-alabaster-300/80">
                    {quiz.allow_back_navigation ? 'Back navigation allowed.' : 'Forward-only navigation enforced.'}{' '}
                    {quiz.negative_marking
                      ? `Negative marking: -${Number(quiz.negative_mark_value)} per wrong answer.`
                      : 'No negative marking.'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Launch / Status CTA */}
          <div className="border-t border-alabaster-200 pt-5 dark:border-obsidian-800">
            {isScheduled ? (
              <div className="flex items-center justify-between gap-4 rounded-xl border border-amberburn-500/35 bg-amberburn-50 px-5 py-4 text-xs text-amberburn-800 dark:bg-amberburn-500/10 dark:text-amberburn-300">
                <div className="flex items-center gap-2.5">
                  <Clock className="h-5 w-5 shrink-0" />
                  <div>
                    <p className="font-bold">This quiz is scheduled for a future time.</p>
                    <p className="mt-0.5">
                      Opens at: {quiz.start_time ? new Date(quiz.start_time).toLocaleString() : 'Scheduled'}
                    </p>
                  </div>
                </div>
              </div>
            ) : attemptsExhausted ? (
              <div className="flex items-center justify-center gap-2 rounded-xl bg-alabaster-200 py-3.5 text-sm font-bold text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200">
                <CheckCircle2 className="h-4 w-4 text-jade-600" />
                You have completed all allowed attempts for this quiz.
              </div>
            ) : !quiz.can_start && !quiz.active_attempt_id ? (
              <div className="flex items-center justify-center gap-2 rounded-xl bg-alabaster-200 py-3.5 text-sm font-bold text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200">
                <BookOpenCheck className="h-4 w-4" />
                This quiz is currently {quiz.status.toUpperCase()} and not accepting new attempts.
              </div>
            ) : (
              <button
                type="button"
                disabled={starting}
                onClick={handleLaunchExam}
                className={`flex w-full items-center justify-center gap-2.5 rounded-xl px-6 py-3.5 text-sm font-extrabold text-white shadow-editorial transition disabled:opacity-60 ${
                  isSuspended
                    ? 'bg-crimson-600 hover:bg-crimson-700'
                    : isApproved
                      ? 'bg-amberburn-600 hover:bg-amberburn-700'
                      : 'bg-jade-700 hover:bg-jade-800'
                }`}
              >
                {starting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isSuspended ? (
                  <PauseCircle className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                {isSuspended
                  ? 'View Suspension Status & Request Reapproval'
                  : isApproved
                    ? 'Open Approved Exam & Resume'
                    : isInProgress
                      ? 'Continue In-Progress Exam'
                      : 'Start Monitored Exam Now'}
              </button>
            )}
          </div>
        </div>
      </motion.section>
    </div>
  );
}
