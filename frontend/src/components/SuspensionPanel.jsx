import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  PauseCircle,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  fetchAttemptReapproval,
  requestAttemptReapproval,
  resumeApprovedAttempt,
} from '../api/student';
import { useToast } from '../context/ToastContext';

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function SuspensionPanel({ session, answeredCount, onResumed }) {
  const { showToast } = useToast();

  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [explanation, setExplanation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resuming, setResuming] = useState(false);

  const loadReapprovalStatus = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetchAttemptReapproval(session.attempt_id);
        setStatusData(res);
      } catch (err) {
        if (!silent) {
          showToast(err?.response?.data?.detail || 'Failed to check reapproval status.', 'error');
        }
      } finally {
        setLoading(false);
      }
    },
    [session.attempt_id, showToast]
  );

  useEffect(() => {
    loadReapprovalStatus(false);
    const poll = setInterval(() => loadReapprovalStatus(true), 10000);
    return () => clearInterval(poll);
  }, [loadReapprovalStatus]);

  const handleRequestSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await requestAttemptReapproval(session.attempt_id, explanation);
      showToast('Reapproval request submitted to your administrator.', 'success');
      setExplanation('');
      await loadReapprovalStatus(false);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to submit reapproval request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResume = async () => {
    setResuming(true);
    try {
      const resumedSession = await resumeApprovedAttempt(session.attempt_id);
      showToast(
        `Exam resumed from Question #${(resumedSession.current_question_index || 0) + 1} with your saved answers and remaining time!`,
        'success'
      );
      if (onResumed) onResumed(resumedSession);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Unable to resume exam right now.', 'error');
    } finally {
      setResuming(false);
    }
  };

  const currentStatus = statusData?.attempt_status || session.status;
  const latestReq = statusData?.latest_request;
  const isApproved = currentStatus === 'approved_to_resume' || statusData?.can_resume;
  const isDisqualified = currentStatus === 'disqualified';

  return (
    <div className="flex min-h-screen items-center justify-center bg-alabaster-100 p-4 sm:p-6 dark:bg-obsidian-950">
      <div className="w-full max-w-2xl rounded-2xl border border-alabaster-300 bg-white p-6 shadow-editorial sm:p-8 dark:border-obsidian-800 dark:bg-obsidian-900">
        {/* Status Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-alabaster-200 pb-5 dark:border-obsidian-800">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                isApproved
                  ? 'bg-jade-100 text-jade-700 dark:bg-jade-500/20 dark:text-jade-400'
                  : isDisqualified
                    ? 'bg-obsidian-900 text-crimson-500'
                    : 'bg-crimson-50 text-crimson-600 dark:bg-crimson-500/20 dark:text-crimson-500'
              }`}
            >
              {isApproved ? (
                <ShieldCheck className="h-6 w-6" />
              ) : isDisqualified ? (
                <Ban className="h-6 w-6" />
              ) : (
                <PauseCircle className="h-6 w-6" />
              )}
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amberburn-600 dark:text-amberburn-400">
                {session.quiz_title}
              </span>
              <h1 className="mt-0.5 font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
                {isApproved
                  ? 'Reapproval Approved — Ready to Resume'
                  : isDisqualified
                    ? 'Attempt Disqualified'
                    : 'Quiz Attempt Suspended'}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => loadReapprovalStatus(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-alabaster-300 px-3 py-1.5 text-xs font-semibold text-obsidian-700 hover:border-jade-600 dark:border-obsidian-700 dark:text-alabaster-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
        </div>

        {/* Preserved Progress Summary */}
        <div className="mt-5 grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl bg-alabaster-50 p-3.5 dark:bg-obsidian-800/70">
            <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300/75">
              Preserved Time (Paused)
            </p>
            <p className="tabular-timer mt-1 flex items-center justify-center gap-1.5 text-lg font-extrabold text-jade-700 dark:text-jade-400">
              <Clock className="h-4 w-4" />
              {formatClock(statusData?.remaining_seconds ?? session.remaining_seconds)}
            </p>
          </div>
          <div className="rounded-xl bg-alabaster-50 p-3.5 dark:bg-obsidian-800/70">
            <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300/75">
              Saved Position
            </p>
            <p className="tabular-timer mt-1 text-lg font-extrabold text-obsidian-900 dark:text-white">
              Question #{(statusData?.current_question_index ?? session.current_question_index) + 1}
            </p>
          </div>
          <div className="rounded-xl bg-alabaster-50 p-3.5 dark:bg-obsidian-800/70">
            <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300/75">
              Saved Answers
            </p>
            <p className="tabular-timer mt-1 text-lg font-extrabold text-obsidian-900 dark:text-white">
              {answeredCount} / {session.questions?.length || 0}
            </p>
          </div>
        </div>

        {/* Suspension Reason */}
        {(statusData?.suspension_reason || session.suspension_reason) && (
          <div className="mt-5 rounded-xl border border-crimson-500/30 bg-crimson-50/70 p-4 text-xs text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
            <p className="font-bold uppercase tracking-wider">Suspension Reason</p>
            <p className="mt-1 leading-relaxed">
              {statusData?.suspension_reason || session.suspension_reason}
            </p>
          </div>
        )}

        {/* Latest Admin Decision / Request Status */}
        {latestReq && (
          <div className="mt-5 rounded-xl border border-alabaster-300 bg-alabaster-50 p-4 text-xs dark:border-obsidian-700 dark:bg-obsidian-800/60">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Reapproval Request Status
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                  latestReq.status === 'approved'
                    ? 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400'
                    : latestReq.status === 'rejected'
                      ? 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500'
                      : 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400'
                }`}
              >
                {latestReq.status}
              </span>
            </div>
            {latestReq.student_explanation && (
              <p className="mt-2 text-obsidian-700 dark:text-alabaster-300">
                <strong>Your explanation:</strong> {latestReq.student_explanation}
              </p>
            )}
            {latestReq.admin_response && (
              <p className="mt-2 rounded-lg bg-white px-3 py-2 font-medium text-obsidian-900 dark:bg-obsidian-900 dark:text-alabaster-100">
                <strong>Administrator Response:</strong> {latestReq.admin_response}
              </p>
            )}
          </div>
        )}

        {/* Action Section: Resume OR Request Reapproval OR Pending Notice */}
        <div className="mt-6">
          {isApproved ? (
            <div className="space-y-3 rounded-2xl border border-jade-500/40 bg-jade-50/70 p-5 dark:bg-jade-500/10">
              <div className="flex items-start gap-2.5 text-xs text-jade-800 dark:text-jade-400">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Your timer is still paused and will resume from exactly{' '}
                  <strong className="tabular-timer">
                    {formatClock(statusData?.remaining_seconds ?? session.remaining_seconds)}
                  </strong>{' '}
                  once you click Resume below. All saved answers and question position are intact.
                </span>
              </div>
              <button
                type="button"
                disabled={resuming}
                onClick={handleResume}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-jade-700 px-5 py-3 text-sm font-bold text-white shadow-glowJade transition hover:bg-jade-800 disabled:opacity-60"
              >
                {resuming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Resume Quiz From Question #{(statusData?.current_question_index ?? session.current_question_index) + 1}
              </button>
            </div>
          ) : isDisqualified ? (
            <div className="rounded-xl border border-crimson-500/30 bg-crimson-50/50 p-4 text-xs text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
              This quiz attempt has been disqualified by an administrator and cannot be resumed. Your existing records have been preserved.
            </div>
          ) : statusData?.can_request_reapproval ? (
            <form onSubmit={handleRequestSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                  Explanation for Administrator (Optional)
                </label>
                <textarea
                  rows={3}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Briefly explain what happened (e.g. accidental system notification, keyboard shortcut, network pop-up)..."
                  className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 p-3 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amberburn-600 px-5 py-3 text-sm font-bold text-white shadow-glowAmber transition hover:bg-amberburn-700 disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Request Admin Reapproval
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl border border-amberburn-500/40 bg-amberburn-50/70 p-4 text-xs font-medium text-amberburn-700 dark:bg-amberburn-500/10 dark:text-amberburn-400">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Your reapproval request is pending administrator review. This page checks automatically every 10 seconds — your exam timer remains safely paused.
              </span>
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-center border-t border-alabaster-200 pt-5 dark:border-obsidian-800">
          <Link
            to="/student/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-obsidian-700 hover:text-jade-700 dark:text-alabaster-300 dark:hover:text-jade-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Student Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
