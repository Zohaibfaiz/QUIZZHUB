import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  approveReapprovalRequest,
  fetchAdminReapprovalDetail,
  fetchAdminReapprovals,
  rejectReapprovalRequest,
} from '../../api/reapprovals';
import Modal from '../../components/Modal';
import StatCard from '../../components/StatCard';
import { useToast } from '../../context/ToastContext';

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const DEFAULT_WARNING =
  'Your quiz has been reapproved. Please avoid suspicious browser activity. Any further violation may result in another suspension.';

const STATUS_BADGE = {
  pending: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
  approved: 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400',
  rejected: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500',
};

export default function ReapprovalsPage() {
  const { showToast } = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('pending');

  // Review modal state
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [detail, setDetail] = useState(null);
  const [decisionMode, setDecisionMode] = useState('approve'); // 'approve' | 'reject'

  // Approve form state
  const [adminMessage, setAdminMessage] = useState('');
  const [issueWarning, setIssueWarning] = useState(true);
  const [warningSeverity, setWarningSeverity] = useState('medium');
  const [warningMessage, setWarningMessage] = useState(DEFAULT_WARNING);

  // Reject form state
  const [rejectReason, setRejectReason] = useState('');
  const [disqualifyOnReject, setDisqualifyOnReject] = useState(false);
  const [processing, setProcessing] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminReapprovals(statusFilter);
      setData(res);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load reapproval requests.', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, showToast]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const openReviewModal = async (requestId) => {
    setReviewOpen(true);
    setReviewLoading(true);
    setDetail(null);
    setDecisionMode('approve');
    setAdminMessage('');
    setIssueWarning(true);
    setWarningSeverity('medium');
    setWarningMessage(DEFAULT_WARNING);
    setRejectReason('');
    setDisqualifyOnReject(false);

    try {
      const res = await fetchAdminReapprovalDetail(requestId);
      setDetail(res);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load request details.', 'error');
      setReviewOpen(false);
    } finally {
      setReviewLoading(false);
    }
  };

  const handleApprove = async (e) => {
    e.preventDefault();
    if (!detail) return;
    setProcessing(true);
    try {
      await approveReapprovalRequest(detail.request.id, {
        admin_response: adminMessage.trim() || null,
        issue_warning: issueWarning,
        warning_severity: warningSeverity,
        warning_message: issueWarning ? warningMessage.trim() : null,
      });
      showToast(
        `Approved! ${detail.request.student_name} can now resume from Question #${detail.request.current_question_index + 1} with exact saved answers and time.`,
        'success'
      );
      setReviewOpen(false);
      await loadRequests();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to approve reapproval request.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async (e) => {
    e.preventDefault();
    if (!detail || rejectReason.trim().length < 3) return;
    setProcessing(true);
    try {
      await rejectReapprovalRequest(detail.request.id, {
        admin_response: rejectReason.trim(),
        disqualify_attempt: disqualifyOnReject,
      });
      showToast(
        disqualifyOnReject
          ? `Request rejected and attempt marked Disqualified (logs & answers preserved).`
          : `Request rejected; attempt remains Suspended.`,
        'warning'
      );
      setReviewOpen(false);
      await loadRequests();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to reject request.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
            Reapproval &amp; Exact-Resume Queue
          </h2>
          <p className="mt-0.5 text-sm text-obsidian-600 dark:text-alabaster-300">
            Review suspended attempts, inspect saved answers &amp; activity logs, and approve exact-point resume or reject.
          </p>
        </div>
        <button
          type="button"
          onClick={loadRequests}
          className="inline-flex items-center gap-1.5 rounded-xl bg-obsidian-900 px-4 py-2 text-xs font-semibold text-white hover:bg-jade-700 dark:bg-jade-700"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Queue
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Pending Review" value={data?.pending_count ?? 0} icon={ShieldAlert} tone="amber" />
        <StatCard label="Approved" value={data?.approved_count ?? 0} icon={ShieldCheck} tone="jade" />
        <StatCard label="Rejected" value={data?.rejected_count ?? 0} icon={XCircle} tone="crimson" />
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl bg-alabaster-200/80 p-1.5 w-fit dark:bg-obsidian-800">
        {['pending', 'approved', 'rejected', 'all'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold capitalize transition ${
              statusFilter === st
                ? 'bg-obsidian-900 text-white dark:bg-jade-700'
                : 'text-obsidian-700 dark:text-alabaster-300'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Request Cards */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs">
          <Loader2 className="h-5 w-5 animate-spin text-jade-600" /> Loading reapproval queue...
        </div>
      ) : !data?.items?.length ? (
        <div className="rounded-2xl border border-dashed border-alabaster-300 bg-white py-16 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
          <CheckCircle2 className="mx-auto h-10 w-10 text-jade-600/50" />
          <p className="mt-3 text-sm font-bold">No {statusFilter === 'all' ? '' : statusFilter} reapproval requests</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {data.items.map((req) => (
            <article
              key={req.id}
              className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm transition hover:border-jade-500/50 dark:border-obsidian-800 dark:bg-obsidian-900"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE[req.status]}`}>
                      {req.status}
                    </span>
                    <span className="font-display text-base font-extrabold text-obsidian-900 dark:text-white">
                      {req.student_name}
                    </span>
                    <span className="tabular-timer text-xs text-obsidian-600 dark:text-alabaster-300">
                      ({req.registration_number})
                    </span>
                    <span className="text-xs font-semibold text-jade-700 dark:text-jade-400">
                      • {req.quiz_title}
                    </span>
                  </div>

                  <p className="text-xs text-crimson-700 dark:text-crimson-500">
                    <strong>Suspension Reason:</strong> {req.suspension_reason_snapshot || 'Threshold exceeded'}
                  </p>
                  {req.student_explanation && (
                    <p className="text-xs text-obsidian-700 dark:text-alabaster-300">
                      <strong>Student Explanation:</strong> &ldquo;{req.student_explanation}&rdquo;
                    </p>
                  )}
                  <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-semibold text-obsidian-600 dark:text-alabaster-300/80">
                    <span className="tabular-timer inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-jade-600" />
                      Preserved Time: {formatClock(req.remaining_seconds)}
                    </span>
                    <span className="tabular-timer">
                      Position: Q#{req.current_question_index + 1} / {req.total_questions}
                    </span>
                    <span className="tabular-timer">
                      Saved Answers: {req.answered_questions}
                    </span>
                    <span className="tabular-timer text-amberburn-600 dark:text-amberburn-400">
                      Flags: {req.suspicious_event_count}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openReviewModal(req.id)}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-obsidian-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-jade-700 dark:bg-jade-700 dark:hover:bg-jade-600"
                >
                  <Eye className="h-4 w-4" />
                  {req.status === 'pending' ? 'Inspect & Decide' : 'View Audit Details'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Detailed Review & Decision Modal */}
      <Modal
        isOpen={reviewOpen}
        onClose={() => !processing && setReviewOpen(false)}
        title={detail ? `Reapproval Review — ${detail.request.student_name}` : 'Loading Review Dossier...'}
        subtitle={
          detail
            ? `${detail.request.quiz_title} • Attempt #${detail.attempt_detail.attempt.attempt_number} • Preserved Time: ${formatClock(detail.request.remaining_seconds)}`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        {reviewLoading || !detail ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs">
            <Loader2 className="h-5 w-5 animate-spin text-jade-600" /> Fetching saved answers &amp; activity history...
          </div>
        ) : (
          <div className="space-y-5">
            {/* Attempt Preservation Snapshot */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-alabaster-50 p-3 dark:bg-obsidian-800/60">
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Remaining Time</p>
                <p className="tabular-timer mt-1 text-base font-extrabold text-jade-700 dark:text-jade-400">
                  {formatClock(detail.request.remaining_seconds)}
                </p>
              </div>
              <div className="rounded-xl bg-alabaster-50 p-3 dark:bg-obsidian-800/60">
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Exact Position</p>
                <p className="tabular-timer mt-1 text-base font-extrabold">
                  Q#{detail.request.current_question_index + 1} / {detail.request.total_questions}
                </p>
              </div>
              <div className="rounded-xl bg-alabaster-50 p-3 dark:bg-obsidian-800/60">
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Saved Answers</p>
                <p className="tabular-timer mt-1 text-base font-extrabold">{detail.request.answered_questions}</p>
              </div>
              <div className="rounded-xl bg-alabaster-50 p-3 dark:bg-obsidian-800/60">
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Events Logged</p>
                <p className="tabular-timer mt-1 text-base font-extrabold text-crimson-600">
                  {detail.attempt_detail.security_events.length}
                </p>
              </div>
            </div>

            {/* Suspension & Student Explanation */}
            <div className="space-y-2 rounded-xl border border-alabaster-200 bg-alabaster-50 p-4 text-xs dark:border-obsidian-800 dark:bg-obsidian-800/50">
              <p className="text-crimson-700 dark:text-crimson-500">
                <strong>Suspension Reason:</strong> {detail.request.suspension_reason_snapshot}
              </p>
              <p>
                <strong>Student Explanation:</strong>{' '}
                {detail.request.student_explanation || 'No explanation provided.'}
              </p>
            </div>

            {/* Security Timeline & Saved Answers side-by-side */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                  Suspicious Activity Log
                </h4>
                <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-alabaster-200 p-2.5 text-xs dark:border-obsidian-800">
                  {detail.attempt_detail.security_events.map((ev) => (
                    <div key={ev.id} className="rounded-lg bg-alabaster-50 px-2.5 py-1.5 dark:bg-obsidian-800/60">
                      <span className="font-bold uppercase text-amberburn-700 dark:text-amberburn-400">
                        {ev.event_type.replace('_', ' ')}
                      </span>{' '}
                      <span className="opacity-80">— {ev.details}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                  Preserved Saved Answers
                </h4>
                <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-alabaster-200 p-2.5 text-xs dark:border-obsidian-800">
                  {detail.attempt_detail.saved_answers.map((ans) => (
                    <div key={ans.question_id} className="flex justify-between gap-2 border-b border-alabaster-100 pb-1 last:border-0 dark:border-obsidian-800">
                      <span className="truncate">
                        <strong>Q{ans.question_number}.</strong> {ans.statement}
                      </span>
                      <span className={`shrink-0 font-bold ${ans.answered ? 'text-jade-700 dark:text-jade-400' : 'opacity-50'}`}>
                        {ans.answered ? ans.selected_options.join(', ') : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Decision Form (only when Pending) */}
            {detail.request.status === 'pending' ? (
              <div className="border-t border-alabaster-200 pt-4 dark:border-obsidian-800">
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
                  <button
                    type="button"
                    onClick={() => setDecisionMode('approve')}
                    className={`rounded-lg py-2 text-xs font-bold transition ${
                      decisionMode === 'approve'
                        ? 'bg-jade-700 text-white'
                        : 'text-obsidian-700 dark:text-alabaster-300'
                    }`}
                  >
                    Approve &amp; Exact Resume
                  </button>
                  <button
                    type="button"
                    onClick={() => setDecisionMode('reject')}
                    className={`rounded-lg py-2 text-xs font-bold transition ${
                      decisionMode === 'reject'
                        ? 'bg-crimson-600 text-white'
                        : 'text-obsidian-700 dark:text-alabaster-300'
                    }`}
                  >
                    Reject Request
                  </button>
                </div>

                {decisionMode === 'approve' ? (
                  <form onSubmit={handleApprove} className="mt-4 space-y-3.5">
                    <div className="rounded-xl border border-jade-500/35 bg-jade-50/70 p-3 text-xs text-jade-800 dark:bg-jade-500/10 dark:text-jade-400">
                      <strong>Exact-Resume Guarantee:</strong> Approving unlocks Question #{detail.request.current_question_index + 1} with all {detail.request.answered_questions} saved answer(s) intact. The timer stays paused at{' '}
                      <strong className="tabular-timer">{formatClock(detail.request.remaining_seconds)}</strong> until the student clicks Resume.
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase">Optional Admin Message</label>
                      <input
                        type="text"
                        value={adminMessage}
                        onChange={(e) => setAdminMessage(e.target.value)}
                        placeholder="e.g. Approved after reviewing activity log. Please continue carefully."
                        className="mt-1 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                      />
                    </div>

                    <div className="space-y-2.5 rounded-xl border border-amberburn-500/30 bg-amberburn-50/60 p-3.5 dark:bg-amberburn-500/10">
                      <label className="flex items-center gap-2 text-xs font-bold text-amberburn-700 dark:text-amberburn-400">
                        <input
                          type="checkbox"
                          checked={issueWarning}
                          onChange={(e) => setIssueWarning(e.target.checked)}
                          className="h-4 w-4 accent-amberburn-600"
                        />
                        <AlertTriangle className="h-4 w-4" />
                        Issue formal warning along with approval
                      </label>

                      {issueWarning && (
                        <div className="space-y-2 pt-1">
                          <select
                            value={warningSeverity}
                            onChange={(e) => setWarningSeverity(e.target.value)}
                            className="rounded-lg border border-alabaster-300 bg-white px-3 py-1.5 text-xs font-semibold dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-white"
                          >
                            <option value="low">Low Severity</option>
                            <option value="medium">Medium Severity</option>
                            <option value="high">High Severity</option>
                          </select>
                          <textarea
                            rows={2}
                            value={warningMessage}
                            onChange={(e) => setWarningMessage(e.target.value)}
                            className="w-full rounded-xl border border-alabaster-300 bg-white p-2.5 text-xs dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-white"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={processing}
                        className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-jade-800 disabled:opacity-60"
                      >
                        {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                        Approve Reapproval
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleReject} className="mt-4 space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold uppercase">Rejection Reason *</label>
                      <textarea
                        rows={3}
                        required
                        minLength={3}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Provide a clear reason for rejecting this reapproval request..."
                        className="mt-1 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 p-3 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs font-bold text-crimson-700 dark:text-crimson-500">
                      <input
                        type="checkbox"
                        checked={disqualifyOnReject}
                        onChange={(e) => setDisqualifyOnReject(e.target.checked)}
                        className="h-4 w-4 accent-crimson-600"
                      />
                      Also mark this attempt as permanently Disqualified (saved answers &amp; logs stay intact)
                    </label>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={processing}
                        className="inline-flex items-center gap-2 rounded-xl bg-crimson-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-crimson-700 disabled:opacity-60"
                      >
                        {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                        Confirm Rejection
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-alabaster-200 bg-alabaster-50 p-4 text-xs dark:border-obsidian-800 dark:bg-obsidian-800/50">
                <p className="font-bold uppercase">
                  Decision Recorded: {detail.request.status}
                  {detail.request.reviewed_by_admin_name ? ` by ${detail.request.reviewed_by_admin_name}` : ''}
                </p>
                {detail.request.admin_response && (
                  <p className="mt-1">{detail.request.admin_response}</p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
