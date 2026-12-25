import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Flag,
  Loader2,
  Lock,
  PauseCircle,
  Send,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { fetchAttemptSession } from '../../api/student';
import Modal from '../../components/Modal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

const QUESTION_TYPE_LABELS = {
  mcq: 'Multiple Choice — Select 1 answer',
  true_false: 'True / False — Select 1 answer',
  multi_select: 'Multiple Select — Select all that apply',
};

export default function ExamRoomPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAttemptSession(attemptId);
      setSession(data);
      setCurrentIndex(
        Math.min(Math.max(0, data.current_question_index || 0), Math.max(0, data.questions.length - 1))
      );
      setAnswers(data.saved_answers || {});
      setRemainingSeconds(data.remaining_seconds ?? 0);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Unable to load examination session.', 'error');
      navigate('/student/dashboard', { replace: true });
    } finally {
      setLoading(false);
    }
  }, [attemptId, navigate, showToast]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // Display countdown ticker synchronized with server initial remaining_seconds
  // (Phase 11 hardens periodic backend heartbeat sync + automatic server timeout submission)
  useEffect(() => {
    if (!session || session.status !== 'in_progress') return undefined;
    const interval = setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [session]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-alabaster-100 dark:bg-obsidian-950">
        <Loader2 className="h-7 w-7 animate-spin text-jade-600" />
        <p className="mt-3 text-sm font-medium text-obsidian-700 dark:text-alabaster-300">
          Preparing distraction-free examination environment...
        </p>
      </div>
    );
  }

  // Non-active attempt states (Suspended / Submitted / Disqualified)
  if (session.status !== 'in_progress') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-alabaster-100 p-6 dark:bg-obsidian-950">
        <div className="w-full max-w-lg rounded-2xl border border-alabaster-300 bg-white p-8 text-center shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400">
            {session.status === 'submitted' ? (
              <CheckCircle2 className="h-7 w-7 text-jade-600" />
            ) : (
              <PauseCircle className="h-7 w-7 text-crimson-600" />
            )}
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
            {session.status === 'submitted'
              ? 'Examination Submitted'
              : session.status === 'suspended'
                ? 'Quiz Attempt Suspended'
                : `Attempt Status: ${session.status.replace('_', ' ')}`}
          </h1>
          <p className="mt-2 text-sm text-obsidian-600 dark:text-alabaster-300">
            {session.suspension_reason ||
              (session.status === 'submitted'
                ? 'Your responses have been recorded safely. Results will appear on your dashboard once released by your administrator.'
                : 'This examination session is currently paused. Your saved answers and remaining time are preserved.')}
          </p>
          <p className="tabular-timer mt-4 inline-block rounded-xl bg-alabaster-100 px-4 py-2 text-xs font-bold dark:bg-obsidian-800">
            Preserved Time Remaining: {formatClock(session.remaining_seconds)}
          </p>
          <div className="mt-6">
            <Link
              to="/student/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-obsidian-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-jade-700 dark:bg-jade-700"
            >
              <ArrowLeft className="h-4 w-4" />
              Return to Student Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const questions = session.questions || [];
  const currentQuestion = questions[currentIndex];
  const currentKey = currentQuestion ? String(currentQuestion.id) : '';
  const selectedIds = answers[currentKey] || [];

  const answeredCount = questions.filter((q) => (answers[String(q.id)] || []).length > 0).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);

  const handleSelectOption = (optionId) => {
    if (!currentQuestion) return;
    setAnswers((prev) => {
      const existing = prev[currentKey] || [];
      let next;
      if (currentQuestion.question_type === 'multi_select') {
        next = existing.includes(optionId)
          ? existing.filter((id) => id !== optionId)
          : [...existing, optionId];
      } else {
        next = [optionId];
      }
      return { ...prev, [currentKey]: next };
    });
  };

  const canGoBack = session.allow_back_navigation && currentIndex > 0;
  const canGoNext = currentIndex < questions.length - 1;

  const timerTone =
    remainingSeconds <= 60
      ? 'border-crimson-500 bg-crimson-600 text-white animate-pulse'
      : remainingSeconds <= 300
        ? 'border-amberburn-500 bg-amberburn-500/20 text-amberburn-400'
        : 'border-jade-500/40 bg-obsidian-800 text-jade-400';

  return (
    <div className="min-h-screen bg-alabaster-100 text-obsidian-900 dark:bg-obsidian-950 dark:text-alabaster-100">
      {/* Distraction-Free Sticky Exam Header */}
      <header className="sticky top-0 z-30 border-b border-obsidian-700/80 bg-obsidian-900 text-alabaster-50 shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-jade-400" />
              <h1 className="truncate font-display text-base font-extrabold text-white sm:text-lg">
                {session.quiz_title}
              </h1>
            </div>
            <p className="text-[11px] text-alabaster-300/80">
              {user?.full_name} ({user?.student_profile?.registration_number || user?.email}) • {session.subject}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Authoritative Monospace Countdown */}
            <div className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 ${timerTone}`}>
              <Clock className="h-4 w-4 shrink-0" />
              <span className="tabular-timer text-base font-extrabold tracking-wide">
                {formatClock(remainingSeconds)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-jade-600 px-4 py-2.5 text-xs font-bold text-white shadow-glowJade transition hover:bg-jade-500"
            >
              <Send className="h-3.5 w-3.5" />
              Submit Quiz
            </button>
          </div>
        </div>

        {/* Thin progress strip */}
        <div className="h-1 w-full bg-obsidian-800">
          <div
            className="h-full bg-gradient-to-r from-jade-500 to-amberburn-500 transition-all duration-300"
            style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }}
          />
        </div>
      </header>

      {/* Main 2-Column Exam Workspace */}
      <main className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:py-8">
        {/* Left 8 Cols: Active Question Card */}
        <section className="space-y-5 lg:col-span-8">
          {currentQuestion && (
            <article className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900 sm:p-8">
              {/* Question Header Meta */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-alabaster-200 pb-4 dark:border-obsidian-800">
                <div className="flex items-center gap-2.5">
                  <span className="tabular-timer rounded-xl bg-obsidian-900 px-3 py-1 text-xs font-extrabold text-jade-400 dark:bg-obsidian-800">
                    Question {currentIndex + 1} / {questions.length}
                  </span>
                  <span className="rounded-lg bg-alabaster-200 px-2.5 py-1 text-[11px] font-semibold text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200">
                    {QUESTION_TYPE_LABELS[currentQuestion.question_type] || currentQuestion.question_type}
                  </span>
                </div>
                <span className="tabular-timer rounded-lg bg-amberburn-100 px-2.5 py-1 text-xs font-bold text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400">
                  {Number(currentQuestion.marks)} {Number(currentQuestion.marks) === 1 ? 'Mark' : 'Marks'}
                </span>
              </div>

              {/* Question Statement */}
              <div className="mt-6">
                <p className="text-lg font-semibold leading-relaxed text-obsidian-900 dark:text-white">
                  {currentQuestion.statement}
                </p>
              </div>

              {/* Answer Options */}
              <div className="mt-6 space-y-3">
                {currentQuestion.options.map((opt, idx) => {
                  const isSelected = selectedIds.includes(opt.id);
                  const letter = String.fromCharCode(65 + idx);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectOption(opt.id)}
                      className={`flex w-full items-center gap-3.5 rounded-xl border-2 px-4 py-3.5 text-left transition ${
                        isSelected
                          ? 'border-jade-600 bg-jade-50/80 shadow-sm dark:border-jade-500 dark:bg-jade-500/15'
                          : 'border-alabaster-200 bg-alabaster-50 hover:border-jade-500/50 hover:bg-white dark:border-obsidian-800 dark:bg-obsidian-800/50 dark:hover:border-obsidian-600'
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold transition ${
                          isSelected
                            ? 'bg-jade-600 text-white'
                            : 'bg-white text-obsidian-700 border border-alabaster-300 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-alabaster-200'
                        }`}
                      >
                        {currentQuestion.question_type === 'multi_select' ? (
                          isSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />
                        ) : isSelected ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          letter
                        )}
                      </span>
                      <span className="flex-1 text-sm font-medium leading-relaxed text-obsidian-900 dark:text-alabaster-100">
                        {opt.option_text}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Navigation Footer */}
              <div className="mt-8 flex items-center justify-between border-t border-alabaster-200 pt-5 dark:border-obsidian-800">
                <button
                  type="button"
                  disabled={!canGoBack}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-2 rounded-xl border border-alabaster-300 bg-alabaster-50 px-4 py-2.5 text-xs font-bold text-obsidian-800 transition hover:border-jade-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200"
                >
                  {!session.allow_back_navigation ? <Lock className="h-3.5 w-3.5" /> : <ArrowLeft className="h-4 w-4" />}
                  Previous
                </button>

                {canGoNext ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                    className="inline-flex items-center gap-2 rounded-xl bg-obsidian-900 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-jade-700 dark:bg-jade-700 dark:hover:bg-jade-600"
                  >
                    Next Question
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-5 py-2.5 text-xs font-bold text-white shadow-editorial hover:bg-jade-800"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Finish &amp; Review Submit
                  </button>
                )}
              </div>
            </article>
          )}
        </section>

        {/* Right 4 Cols: Question Navigation Palette & Summary */}
        <aside className="space-y-5 lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-extrabold text-obsidian-900 dark:text-white">
                Question Navigator
              </h2>
              <span className="tabular-timer text-xs font-bold text-jade-700 dark:text-jade-400">
                {answeredCount} / {questions.length} Answered
              </span>
            </div>

            <div className="mt-4 grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const isAnswered = (answers[String(q.id)] || []).length > 0;
                const isCurrent = idx === currentIndex;
                const blockedJump = !session.allow_back_navigation && idx < currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={blockedJump}
                    onClick={() => setCurrentIndex(idx)}
                    className={`tabular-timer flex h-10 items-center justify-center rounded-xl border text-xs font-bold transition ${
                      isCurrent
                        ? 'border-jade-600 bg-obsidian-900 text-jade-400 ring-2 ring-jade-500/30 dark:bg-jade-700 dark:text-white'
                        : isAnswered
                          ? 'border-jade-600/40 bg-jade-100 text-jade-800 hover:border-jade-600 dark:bg-jade-500/20 dark:text-jade-400'
                          : 'border-alabaster-300 bg-alabaster-50 text-obsidian-700 hover:border-obsidian-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-300'
                    } ${blockedJump ? 'cursor-not-allowed opacity-35' : ''}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="mt-5 grid grid-cols-3 gap-2 border-t border-alabaster-200 pt-4 text-[11px] font-medium dark:border-obsidian-800">
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-obsidian-900 dark:bg-jade-700" /> Current
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-jade-500/40 border border-jade-600" /> Answered
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-alabaster-200 border border-alabaster-300 dark:bg-obsidian-800" /> Pending
              </span>
            </div>

            {/* Exam Info Strip */}
            <div className="mt-4 space-y-1.5 rounded-xl bg-alabaster-50 p-3.5 text-xs dark:bg-obsidian-800/60">
              <div className="flex justify-between">
                <span className="text-obsidian-600 dark:text-alabaster-300/75">Total Marks</span>
                <span className="tabular-timer font-bold">{Number(session.total_marks)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-obsidian-600 dark:text-alabaster-300/75">Passing Marks</span>
                <span className="tabular-timer font-bold">{Number(session.passing_marks)}</span>
              </div>
              {session.negative_marking && (
                <div className="flex justify-between text-crimson-600 dark:text-crimson-500">
                  <span>Wrong Answer Penalty</span>
                  <span className="tabular-timer font-bold">-{Number(session.negative_mark_value)}</span>
                </div>
              )}
              {!session.allow_back_navigation && (
                <p className="pt-1 text-[11px] font-semibold text-amberburn-700 dark:text-amberburn-400">
                  Forward-only mode: returning to previous questions is disabled.
                </p>
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* Submission Confirmation Modal (Wired to Backend Auto-Save & Submit in Phase 11) */}
      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Quiz Submission"
        subtitle="Review your progress carefully before submitting your final answers."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl bg-jade-50 p-3.5 dark:bg-jade-500/15">
              <p className="text-[11px] font-semibold uppercase text-jade-800 dark:text-jade-400">Answered</p>
              <p className="tabular-timer mt-1 text-2xl font-extrabold text-jade-700 dark:text-jade-400">
                {answeredCount}
              </p>
            </div>
            <div className="rounded-xl bg-amberburn-50 p-3.5 dark:bg-amberburn-500/15">
              <p className="text-[11px] font-semibold uppercase text-amberburn-700 dark:text-amberburn-400">Unanswered</p>
              <p className="tabular-timer mt-1 text-2xl font-extrabold text-amberburn-600 dark:text-amberburn-400">
                {unansweredCount}
              </p>
            </div>
          </div>

          {unansweredCount > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amberburn-500/40 bg-amberburn-50 px-3.5 py-2.5 text-xs text-amberburn-700 dark:bg-amberburn-500/10 dark:text-amberburn-400">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>You still have {unansweredCount} unanswered question(s).</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="rounded-xl border border-alabaster-300 px-4 py-2 text-sm font-semibold text-obsidian-700 dark:border-obsidian-700 dark:text-alabaster-300"
            >
              Keep Reviewing
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmOpen(false);
                showToast('Final backend auto-save & submission engine activates in Phase 11!', 'info');
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-5 py-2 text-sm font-semibold text-white hover:bg-jade-800"
            >
              <Send className="h-4 w-4" />
              Confirm Submit
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
