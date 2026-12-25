import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  CloudOff,
  CloudUpload,
  Flag,
  Loader2,
  Lock,
  Maximize2,
  PauseCircle,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import {
  autoSaveAnswer,
  fetchAttemptSession,
  persistQuestionPosition,
  submitQuizAttempt,
  syncAttemptTimer,
} from '../../api/student';
import Modal from '../../components/Modal';
import SuspensionPanel from '../../components/SuspensionPanel';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import useExamMonitor from '../../hooks/useExamMonitor';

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

function getQueueKey(attemptId) {
  return `quizzhub_pending_answers_${attemptId}`;
}

function readPendingQueue(attemptId) {
  try {
    const raw = localStorage.getItem(getQueueKey(attemptId));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writePendingQueue(attemptId, queueObj) {
  try {
    if (!queueObj || Object.keys(queueObj).length === 0) {
      localStorage.removeItem(getQueueKey(attemptId));
    } else {
      localStorage.setItem(getQueueKey(attemptId), JSON.stringify(queueObj));
    }
  } catch {
    // Ignore storage quota issues safely
  }
}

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

  // Auto-save & sync states
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'saving' | 'offline'
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitReceipt, setSubmitReceipt] = useState(null);

  const submitLockRef = useRef(false);
  const currentIndexRef = useRef(0);
  currentIndexRef.current = currentIndex;

  const {
    isFullscreen,
    eventCount,
    latestWarning,
    dismissWarning,
    enterFullscreen,
  } = useExamMonitor({
    attemptId,
    enabled: Boolean(session && session.status === 'in_progress'),
    securityConfig: session?.security,
    initialEventCount: session?.suspicious_event_count || 0,
    onWarning: (warn) => {
      showToast(warn.message, warn.severity === 'high' ? 'error' : 'warning', 6000);
    },
    onSuspended: (res) => {
      setSession((prev) =>
        prev
          ? {
              ...prev,
              status: 'suspended',
              remaining_seconds: res.remaining_seconds,
              suspension_reason: res.suspension_reason,
              suspicious_event_count: res.suspicious_event_count,
            }
          : prev
      );
      showToast('Exam attempt automatically suspended. All answers and time are preserved.', 'error', 7000);
    },
  });

  // Replay any locally queued answers after brief network interruption
  const flushPendingQueue = useCallback(async () => {
    const queued = readPendingQueue(attemptId);
    const entries = Object.entries(queued);
    if (entries.length === 0) return true;

    setSaveState('saving');
    const remainingQueue = { ...queued };
    for (const [qidStr, selectedIds] of entries) {
      try {
        const res = await autoSaveAnswer(attemptId, {
          questionId: Number(qidStr),
          selectedOptionIds: selectedIds,
          currentQuestionIndex: currentIndexRef.current,
        });
        delete remainingQueue[qidStr];
        if (res.auto_submitted) {
          writePendingQueue(attemptId, {});
          setSession((prev) => (prev ? { ...prev, status: 'submitted', remaining_seconds: 0 } : prev));
          return false;
        }
        setRemainingSeconds(res.remaining_seconds);
        setLastSavedAt(new Date(res.saved_at));
      } catch (err) {
        if (err?.response?.status === 409) {
          // Attempt is no longer in_progress (submitted or suspended); drop queue & resync
          writePendingQueue(attemptId, {});
          return false;
        }
        writePendingQueue(attemptId, remainingQueue);
        setSaveState('offline');
        return false;
      }
    }
    writePendingQueue(attemptId, remainingQueue);
    setSaveState('saved');
    return true;
  }, [attemptId]);

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAttemptSession(attemptId);
      const localPending = readPendingQueue(attemptId);
      const mergedAnswers = { ...(data.saved_answers || {}), ...localPending };

      setSession(data);
      setCurrentIndex(
        Math.min(Math.max(0, data.current_question_index || 0), Math.max(0, data.questions.length - 1))
      );
      setAnswers(mergedAnswers);
      setRemainingSeconds(data.remaining_seconds ?? 0);

      if (data.status === 'in_progress' && Object.keys(localPending).length > 0) {
        await flushPendingQueue();
      }
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Unable to load examination session.', 'error');
      navigate('/student/dashboard', { replace: true });
    } finally {
      setLoading(false);
    }
  }, [attemptId, flushPendingQueue, navigate, showToast]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // Retry offline queue automatically on reconnect or every 6s while offline
  useEffect(() => {
    const handleOnline = () => {
      flushPendingQueue();
    };
    window.addEventListener('online', handleOnline);
    const retryInterval = setInterval(() => {
      if (Object.keys(readPendingQueue(attemptId)).length > 0) {
        flushPendingQueue();
      }
    }, 6000);
    return () => {
      window.removeEventListener('online', handleOnline);
      clearInterval(retryInterval);
    };
  }, [attemptId, flushPendingQueue]);

  // Safe duplicate-protected submission handler
  const executeSubmission = useCallback(
    async (isTimeout = false) => {
      if (submitLockRef.current) return;
      submitLockRef.current = true;
      setSubmitting(true);
      try {
        await flushPendingQueue();
        const receipt = await submitQuizAttempt(attemptId);
        writePendingQueue(attemptId, {});
        setSubmitReceipt(receipt);
        setSession((prev) => (prev ? { ...prev, status: 'submitted', remaining_seconds: 0 } : prev));
        setConfirmOpen(false);
        showToast(
          isTimeout ? 'Time expired — your quiz was automatically submitted.' : receipt.message,
          isTimeout ? 'warning' : 'success'
        );
      } catch (err) {
        const detail = err?.response?.data?.detail;
        if (err?.response?.status === 409) {
          // Already submitted or suspended on server — refresh session truth
          await loadSession();
          setConfirmOpen(false);
        } else {
          showToast(typeof detail === 'string' ? detail : 'Submission failed. Please retry.', 'error');
          submitLockRef.current = false;
        }
      } finally {
        setSubmitting(false);
      }
    },
    [attemptId, flushPendingQueue, loadSession, showToast]
  );

  // Authoritative 1s countdown display + 15s backend timer heartbeat
  useEffect(() => {
    if (!session || session.status !== 'in_progress') return undefined;

    const tick = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          if (!submitLockRef.current) {
            executeSubmission(true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    // Jittered 25-33s backend timer heartbeat prevents thundering-herd spikes when 50-100+ students start together
    const heartbeatIntervalMs = 25000 + Math.floor(Math.random() * 8000);
    const heartbeat = setInterval(async () => {
      try {
        const synced = await syncAttemptTimer(attemptId);
        setRemainingSeconds(synced.remaining_seconds);
        if (synced.status !== 'in_progress') {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  status: synced.status,
                  remaining_seconds: synced.remaining_seconds,
                  suspension_reason: synced.suspension_reason,
                }
              : prev
          );
          if (synced.auto_submitted) {
            showToast('Time expired — your quiz was automatically submitted by the server.', 'warning');
          }
        }
      } catch {
        // Keep local countdown running during momentary network glitches
      }
    }, heartbeatIntervalMs);

    return () => {
      clearInterval(tick);
      clearInterval(heartbeat);
    };
  }, [attemptId, executeSubmission, session, showToast]);

  const handleNavigateQuestion = async (nextIndex) => {
    if (!session || session.status !== 'in_progress') return;
    if (!session.allow_back_navigation && nextIndex < currentIndex) return;
    const bounded = Math.min(Math.max(0, nextIndex), session.questions.length - 1);
    setCurrentIndex(bounded);
    try {
      const res = await persistQuestionPosition(attemptId, bounded);
      setRemainingSeconds(res.remaining_seconds);
      if (res.auto_submitted || res.status !== 'in_progress') {
        setSession((prev) => (prev ? { ...prev, status: res.status, remaining_seconds: res.remaining_seconds } : prev));
      }
    } catch {
      // Position will resync on next answer save or heartbeat
    }
  };

  const handleSelectOption = async (question, optionId) => {
    if (!session || session.status !== 'in_progress') return;
    const key = String(question.id);
    const existing = answers[key] || [];
    let nextSelected;
    if (question.question_type === 'multi_select') {
      nextSelected = existing.includes(optionId)
        ? existing.filter((id) => id !== optionId)
        : [...existing, optionId];
    } else {
      nextSelected = [optionId];
    }

    // Immediate optimistic UI update + local crash/offline backup
    setAnswers((prev) => ({ ...prev, [key]: nextSelected }));
    const queue = readPendingQueue(attemptId);
    queue[key] = nextSelected;
    writePendingQueue(attemptId, queue);
    setSaveState('saving');

    try {
      const res = await autoSaveAnswer(attemptId, {
        questionId: question.id,
        selectedOptionIds: nextSelected,
        currentQuestionIndex: currentIndexRef.current,
      });
      const updatedQueue = readPendingQueue(attemptId);
      delete updatedQueue[key];
      writePendingQueue(attemptId, updatedQueue);
      setRemainingSeconds(res.remaining_seconds);
      setLastSavedAt(new Date(res.saved_at));
      setSaveState(Object.keys(updatedQueue).length === 0 ? 'saved' : 'saving');

      if (res.auto_submitted) {
        setSession((prev) => (prev ? { ...prev, status: 'submitted', remaining_seconds: 0 } : prev));
        showToast('Time expired — your quiz was automatically submitted.', 'warning');
      }
    } catch (err) {
      if (err?.response?.status === 409) {
        await loadSession();
      } else {
        setSaveState('offline');
      }
    }
  };

  if (loading || !session) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-alabaster-100 dark:bg-obsidian-950">
        <Loader2 className="h-7 w-7 animate-spin text-jade-600" />
        <p className="mt-3 text-sm font-medium text-obsidian-700 dark:text-alabaster-300">
          Restoring your exam progress &amp; authoritative server clock...
        </p>
      </div>
    );
  }

  // Suspended / Approved-to-Resume / Disqualified dedicated interactive screen
  if (
    session.status === 'suspended' ||
    session.status === 'approved_to_resume' ||
    session.status === 'disqualified'
  ) {
    const savedCount = (session.questions || []).filter(
      (q) => (answers[String(q.id)] || []).length > 0
    ).length;
    return (
      <SuspensionPanel
        session={session}
        answeredCount={savedCount}
        onResumed={(resumed) => {
          setSession(resumed);
          setCurrentIndex(
            Math.min(
              Math.max(0, resumed.current_question_index || 0),
              Math.max(0, (resumed.questions || []).length - 1)
            )
          );
          setAnswers(resumed.saved_answers || {});
          setRemainingSeconds(resumed.remaining_seconds ?? 0);
        }}
      />
    );
  }

  // Submitted final receipt screen
  if (session.status !== 'in_progress') {
    const released = submitReceipt?.result_visible ? submitReceipt.result : null;
    return (
      <div className="flex min-h-screen items-center justify-center bg-alabaster-100 p-6 dark:bg-obsidian-950">
        <div className="w-full max-w-lg rounded-2xl border border-alabaster-300 bg-white p-8 text-center shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-jade-100 text-jade-700 dark:bg-jade-500/20 dark:text-jade-400">
            {session.status === 'submitted' ? (
              <CheckCircle2 className="h-7 w-7" />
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
                ? released
                  ? 'Your responses have been evaluated immediately.'
                  : 'Your responses have been recorded safely. Your score will appear on the dashboard once released by your administrator.'
                : 'This examination session is currently paused. All saved answers and remaining time are preserved.')}
          </p>

          {released && (
            <div className="mt-5 grid grid-cols-3 gap-2.5 rounded-xl border border-jade-500/30 bg-jade-50/70 p-4 dark:bg-jade-500/10">
              <div>
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Marks</p>
                <p className="tabular-timer mt-0.5 text-lg font-extrabold text-obsidian-900 dark:text-white">
                  {Number(released.obtained_marks)} / {Number(released.total_marks)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Score</p>
                <p className="tabular-timer mt-0.5 text-lg font-extrabold text-jade-700 dark:text-jade-400">
                  {Number(released.percentage)}%
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Outcome</p>
                <p
                  className={`mt-1 inline-flex items-center gap-1 text-sm font-extrabold ${
                    released.is_passed ? 'text-jade-700 dark:text-jade-400' : 'text-crimson-600'
                  }`}
                >
                  <Award className="h-4 w-4" />
                  {released.is_passed ? 'PASSED' : 'FAILED'}
                </p>
              </div>
            </div>
          )}

          {session.status !== 'submitted' && (
            <p className="tabular-timer mt-4 inline-block rounded-xl bg-alabaster-100 px-4 py-2 text-xs font-bold dark:bg-obsidian-800">
              Preserved Time Remaining: {formatClock(session.remaining_seconds)}
            </p>
          )}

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

  const canGoBack = session.allow_back_navigation && currentIndex > 0;
  const canGoNext = currentIndex < questions.length - 1;

  const timerTone =
    remainingSeconds <= 60
      ? 'border-crimson-500 bg-crimson-600 text-white animate-pulse'
      : remainingSeconds <= 300
        ? 'border-amberburn-500 bg-amberburn-500/20 text-amberburn-400'
        : 'border-jade-500/40 bg-obsidian-800 text-jade-400';

  const copyRestricted = Boolean(session.security?.restrict_copy_paste);

  return (
    <div
      className={`min-h-screen bg-alabaster-100 text-obsidian-900 dark:bg-obsidian-950 dark:text-alabaster-100 ${
        copyRestricted ? 'select-none' : ''
      }`}
    >
      {/* Distraction-Free Sticky Exam Header */}
      <header className="sticky top-0 z-30 border-b border-obsidian-700/80 bg-obsidian-900 text-alabaster-50 shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-jade-400" />
              <h1 className="truncate font-display text-sm font-extrabold text-white sm:text-lg">
                {session.quiz_title}
              </h1>
            </div>
            <p className="truncate text-[11px] text-alabaster-300/80">
              {user?.full_name} ({user?.student_profile?.registration_number || user?.email}) • {session.subject}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 sm:justify-end sm:gap-3">
            {/* Live Auto-Save Status Indicator (compact on mobile, full text on desktop) */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold sm:px-3 ${
                saveState === 'offline'
                  ? 'border-amberburn-500/40 bg-amberburn-500/15 text-amberburn-400'
                  : saveState === 'saving'
                    ? 'border-obsidian-700 bg-obsidian-800 text-alabaster-200'
                    : 'border-jade-500/30 bg-jade-500/10 text-jade-400'
              }`}
            >
              {saveState === 'offline' ? (
                <>
                  <CloudOff className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden md:inline">Queued Locally (Retrying)</span>
                  <span className="md:hidden">Offline</span>
                </>
              ) : saveState === 'saving' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden md:inline">
                    {lastSavedAt ? `Saved ${lastSavedAt.toLocaleTimeString()}` : 'Auto-Save Active'}
                  </span>
                  <span className="md:hidden">Saved</span>
                </>
              )}
            </span>

            <div className="flex items-center gap-2">
              {/* Authoritative Server Countdown */}
              <div className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 sm:gap-2 sm:px-3.5 sm:py-2 ${timerTone}`}>
                <Clock className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span className="tabular-timer text-sm font-extrabold tracking-wide sm:text-base">
                  {formatClock(remainingSeconds)}
                </span>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-jade-600 px-3 py-2 text-xs font-bold text-white shadow-glowJade transition hover:bg-jade-500 disabled:opacity-50 sm:px-4 sm:py-2.5"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Submit</span>
                <span className="hidden sm:inline">Quiz</span>
              </button>
            </div>
          </div>
        </div>

        {/* Thin progress bar */}
        <div className="h-1 w-full bg-obsidian-800">
          <div
            className="h-full bg-gradient-to-r from-jade-500 to-amberburn-500 transition-all duration-300"
            style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }}
          />
        </div>
      </header>

      {/* Proctoring Fullscreen Prompt & Live Warning Banners */}
      <div className="mx-auto max-w-7xl space-y-2.5 px-4 pt-4 sm:px-6">
        {session.security?.require_fullscreen && !isFullscreen && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amberburn-500/40 bg-amberburn-50 px-4 py-2.5 text-xs text-amberburn-700 dark:bg-amberburn-500/10 dark:text-amberburn-400">
            <span className="flex items-center gap-2 font-medium">
              <Maximize2 className="h-4 w-4 shrink-0" />
              Fullscreen mode is requested for this exam. Exiting fullscreen or switching tabs is recorded for administrator review.
            </span>
            <button
              type="button"
              onClick={enterFullscreen}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amberburn-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amberburn-700"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Enter Fullscreen
            </button>
          </div>
        )}

        {latestWarning && (
          <div
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
              latestWarning.severity === 'high'
                ? 'border-crimson-500/50 bg-crimson-50 text-crimson-700 dark:bg-crimson-500/15 dark:text-crimson-500'
                : 'border-amberburn-500/50 bg-amberburn-50 text-amberburn-700 dark:bg-amberburn-500/15 dark:text-amberburn-400'
            }`}
          >
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{latestWarning.message}</span>
            </div>
            <button type="button" onClick={dismissWarning} aria-label="Dismiss warning">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Main 2-Column Exam Workspace */}
      <main className="mx-auto grid max-w-7xl gap-5 px-3 py-4 sm:gap-6 sm:px-6 sm:py-6 lg:grid-cols-12 lg:py-8">
        {/* Left 8 Cols: Active Question Card */}
        <section className="min-w-0 space-y-5 lg:col-span-8">
          {currentQuestion && (
            <article className="rounded-2xl border border-alabaster-300 bg-white p-4 shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-alabaster-200 pb-3.5 dark:border-obsidian-800 sm:pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tabular-timer rounded-xl bg-obsidian-900 px-3 py-1 text-xs font-extrabold text-jade-400 dark:bg-obsidian-800">
                    Q {currentIndex + 1} / {questions.length}
                  </span>
                  <span className="rounded-lg bg-alabaster-200 px-2.5 py-1 text-[11px] font-semibold text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200">
                    {QUESTION_TYPE_LABELS[currentQuestion.question_type] || currentQuestion.question_type}
                  </span>
                </div>
                <span className="tabular-timer rounded-lg bg-amberburn-100 px-2.5 py-1 text-xs font-bold text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400">
                  {Number(currentQuestion.marks)} {Number(currentQuestion.marks) === 1 ? 'Mark' : 'Marks'}
                </span>
              </div>

              <div className="mt-5 sm:mt-6">
                <p className="break-words text-base font-semibold leading-relaxed text-obsidian-900 dark:text-white sm:text-lg">
                  {currentQuestion.statement}
                </p>
              </div>

              <div className="mt-5 space-y-2.5 sm:mt-6 sm:space-y-3">
                {currentQuestion.options.map((opt, idx) => {
                  const isSelected = selectedIds.includes(opt.id);
                  const letter = String.fromCharCode(65 + idx);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectOption(currentQuestion, opt.id)}
                      className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border-2 px-3.5 py-3 text-left transition sm:gap-3.5 sm:px-4 sm:py-3.5 ${
                        isSelected
                          ? 'border-jade-600 bg-jade-50/80 shadow-sm dark:border-jade-500 dark:bg-jade-500/15'
                          : 'border-alabaster-200 bg-alabaster-50 hover:border-jade-500/50 hover:bg-white dark:border-obsidian-800 dark:bg-obsidian-800/50 dark:hover:border-obsidian-600'
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold transition ${
                          isSelected
                            ? 'bg-jade-600 text-white'
                            : 'border border-alabaster-300 bg-white text-obsidian-700 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-alabaster-200'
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
                      <span className="min-w-0 flex-1 break-words text-sm font-medium leading-relaxed text-obsidian-900 dark:text-alabaster-100">
                        {opt.option_text}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 flex items-center justify-between gap-2 border-t border-alabaster-200 pt-4 dark:border-obsidian-800 sm:mt-8 sm:pt-5">
                <button
                  type="button"
                  disabled={!canGoBack}
                  onClick={() => handleNavigateQuestion(currentIndex - 1)}
                  className="inline-flex items-center gap-2 rounded-xl border border-alabaster-300 bg-alabaster-50 px-4 py-2.5 text-xs font-bold text-obsidian-800 transition hover:border-jade-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200"
                >
                  {!session.allow_back_navigation ? <Lock className="h-3.5 w-3.5" /> : <ArrowLeft className="h-4 w-4" />}
                  Previous
                </button>

                {canGoNext ? (
                  <button
                    type="button"
                    onClick={() => handleNavigateQuestion(currentIndex + 1)}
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

        {/* Right 4 Cols: Question Navigation Palette */}
        <aside className="min-w-0 space-y-5 lg:col-span-4">
          <div className="rounded-2xl border border-alabaster-300 bg-white p-4 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 sm:p-5 lg:sticky lg:top-24">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-extrabold text-obsidian-900 dark:text-white">
                Question Navigator
              </h2>
              <span className="tabular-timer text-xs font-bold text-jade-700 dark:text-jade-400">
                {answeredCount} / {questions.length} Answered
              </span>
            </div>

            <div className="mt-4 grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-5">
              {questions.map((q, idx) => {
                const isAnswered = (answers[String(q.id)] || []).length > 0;
                const isCurrent = idx === currentIndex;
                const blockedJump = !session.allow_back_navigation && idx < currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={blockedJump}
                    onClick={() => handleNavigateQuestion(idx)}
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

            <div className="mt-5 grid grid-cols-3 gap-2 border-t border-alabaster-200 pt-4 text-[11px] font-medium dark:border-obsidian-800">
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-obsidian-900 dark:bg-jade-700" /> Current
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-jade-600 bg-jade-500/40" /> Answered
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-alabaster-300 bg-alabaster-200 dark:bg-obsidian-800" /> Pending
              </span>
            </div>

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
              <p className="pt-1 text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                Answers save automatically on every click and survive page refreshes.
              </p>
              <div className="flex justify-between border-t border-alabaster-200 pt-2 text-[11px] dark:border-obsidian-700">
                <span className="text-obsidian-600 dark:text-alabaster-300/75">Activity Indicators</span>
                <span className={`tabular-timer font-bold ${eventCount > 0 ? 'text-amberburn-600 dark:text-amberburn-400' : 'text-jade-700 dark:text-jade-400'}`}>
                  {eventCount}
                  {session.security?.suspension_threshold > 0
                    ? ` / ${session.security.suspension_threshold}`
                    : ''}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </main>

      {/* Submission Confirmation Modal */}
      <Modal
        isOpen={confirmOpen}
        onClose={() => !submitting && setConfirmOpen(false)}
        title="Confirm Quiz Submission"
        subtitle="Once submitted, you cannot change your answers for this attempt."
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
              disabled={submitting}
              onClick={() => setConfirmOpen(false)}
              className="rounded-xl border border-alabaster-300 px-4 py-2 text-sm font-semibold text-obsidian-700 dark:border-obsidian-700 dark:text-alabaster-300"
            >
              Keep Reviewing
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => executeSubmission(false)}
              className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-5 py-2 text-sm font-semibold text-white hover:bg-jade-800 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {submitting ? 'Submitting...' : 'Confirm & Submit'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
