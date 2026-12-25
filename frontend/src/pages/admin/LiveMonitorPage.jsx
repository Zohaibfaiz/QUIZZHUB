import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  Clock,
  Eye,
  Info,
  Loader2,
  PauseCircle,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { disqualifyAttempt, fetchAttemptInspector, fetchLiveMonitor } from '../../api/monitoring';
import { fetchQuizzes } from '../../api/quizzes';
import Modal from '../../components/Modal';
import StatCard from '../../components/StatCard';
import { useToast } from '../../context/ToastContext';

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const STATUS_STYLE = {
  in_progress: 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400',
  suspended: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500',
  approved_to_resume: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
  disqualified: 'bg-obsidian-900 text-crimson-500 dark:bg-obsidian-800',
  submitted: 'bg-alabaster-200 text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200',
};

export default function LiveMonitorPage() {
  const { showToast } = useToast();

  const [monitor, setMonitor] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Filters
  const [quizId, setQuizId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [eventType, setEventType] = useState('all');

  // Attempt Inspector modal
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspected, setInspected] = useState(null);

  // Disqualify modal
  const [disqualifyTarget, setDisqualifyTarget] = useState(null);
  const [disqualifyReason, setDisqualifyReason] = useState('');
  const [disqualifying, setDisqualifying] = useState(false);

  const loadMonitor = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await fetchLiveMonitor({ quizId, status: statusFilter, eventType });
        setMonitor(data);
      } catch (err) {
        if (!silent) {
          showToast(err?.response?.data?.detail || 'Failed to load live monitor.', 'error');
        }
      } finally {
        setLoading(false);
      }
    },
    [quizId, statusFilter, eventType, showToast]
  );

  useEffect(() => {
    fetchQuizzes({ page: 1, pageSize: 100 })
      .then((res) => setQuizzes(res.items || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadMonitor(false);
  }, [loadMonitor]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const interval = setInterval(() => loadMonitor(true), 10000);
    return () => clearInterval(interval);
  }, [autoRefresh, loadMonitor]);

  const openInspector = async (attemptId) => {
    setInspectorOpen(true);
    setInspectorLoading(true);
    setInspected(null);
    try {
      const detail = await fetchAttemptInspector(attemptId);
      setInspected(detail);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to inspect attempt.', 'error');
      setInspectorOpen(false);
    } finally {
      setInspectorLoading(false);
    }
  };

  const handleConfirmDisqualify = async (e) => {
    e.preventDefault();
    if (!disqualifyTarget || disqualifyReason.trim().length < 3) return;
    setDisqualifying(true);
    try {
      await disqualifyAttempt(disqualifyTarget.attempt_id, disqualifyReason.trim());
      showToast(`Attempt for ${disqualifyTarget.student_name} disqualified.`, 'warning');
      setDisqualifyTarget(null);
      setDisqualifyReason('');
      await loadMonitor(true);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to disqualify attempt.', 'error');
    } finally {
      setDisqualifying(false);
    }
  };

  const summary = monitor?.summary || {};

  return (
    <div className="space-y-6">
      {/* Header + Auto-Refresh Control */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
            Live Examination Monitor
          </h2>
          <p className="mt-0.5 text-sm text-obsidian-600 dark:text-alabaster-300">
            Track active exam sessions, inspect suspicious activity indicators, and audit student progress in real time.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-alabaster-300 bg-white px-3.5 py-2 text-xs font-semibold dark:border-obsidian-700 dark:bg-obsidian-900">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="h-3.5 w-3.5 accent-jade-600"
            />
            Auto-Refresh (10s)
          </label>
          <button
            type="button"
            onClick={() => loadMonitor(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-obsidian-900 px-4 py-2 text-xs font-semibold text-white hover:bg-jade-700 dark:bg-jade-700"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Now
          </button>
        </div>
      </div>

      {/* Honest Proctoring Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-amberburn-500/35 bg-amberburn-50/70 px-4 py-3 text-xs text-amberburn-700 dark:bg-amberburn-500/10 dark:text-amberburn-400">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <strong>Monitoring Policy:</strong> Recorded tab switches, fullscreen exits, focus loss, and copy/paste attempts are
          <em> indicators of suspicious browser behavior</em> for human review — not definitive proof of cheating. Browser-based tools
          cannot guarantee complete prevention of screenshots or external cameras.
        </span>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active Attempts" value={summary.active_attempts ?? 0} icon={Activity} tone="jade" />
        <StatCard label="Flagged Sessions" value={summary.flagged_attempts ?? 0} icon={AlertTriangle} tone="amber" />
        <StatCard label="Suspended" value={summary.suspended_attempts ?? 0} icon={PauseCircle} tone="crimson" />
        <StatCard label="Logged Events" value={summary.total_security_events ?? 0} icon={ShieldAlert} tone="obsidian" />
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-alabaster-300 bg-white p-4 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
        <select
          value={quizId}
          onChange={(e) => setQuizId(e.target.value)}
          className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2 text-xs font-semibold dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white sm:w-auto"
        >
          <option value="">All Quizzes</option>
          {quizzes.map((q) => (
            <option key={q.id} value={q.id}>
              {q.title}
            </option>
          ))}
        </select>

        <div className="flex flex-wrap gap-1 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
          {['all', 'in_progress', 'flagged', 'suspended', 'disqualified'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                statusFilter === st
                  ? 'bg-obsidian-900 text-white dark:bg-jade-700'
                  : 'text-obsidian-700 dark:text-alabaster-300'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <select
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2 text-xs font-semibold dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white sm:ml-auto sm:w-auto"
        >
          <option value="all">All Event Types</option>
          <option value="tab_switch">Tab Switch</option>
          <option value="fullscreen_exit">Fullscreen Exit</option>
          <option value="window_blur">Window Focus Loss</option>
          <option value="copy_attempt">Copy Attempt</option>
          <option value="paste_attempt">Paste Attempt</option>
          <option value="context_menu">Context Menu</option>
        </select>
      </div>

      {/* Main Split: Active/Flagged Attempts + Event Stream */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Monitored Attempts Table */}
        <section className="overflow-hidden rounded-2xl border border-alabaster-300 bg-white shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-8">
          <div className="border-b border-alabaster-200 px-5 py-4 dark:border-obsidian-800">
            <h3 className="font-display text-sm font-extrabold text-obsidian-900 dark:text-white">
              Monitored Exam Attempts ({monitor?.attempts?.length ?? 0})
            </h3>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-14 text-xs">
              <Loader2 className="h-4 w-4 animate-spin text-jade-600" /> Loading sessions...
            </div>
          ) : !monitor?.attempts?.length ? (
            <p className="py-14 text-center text-xs text-obsidian-600 dark:text-alabaster-300/75">
              No active or flagged exam sessions match the current filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-alabaster-50 font-bold uppercase text-obsidian-600 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                  <tr>
                    <th className="px-4 py-3">Student &amp; Quiz</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Time Left</th>
                    <th className="px-3 py-3">Progress</th>
                    <th className="px-3 py-3">Flags</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                  {monitor.attempts.map((att) => (
                    <tr key={att.attempt_id} className="hover:bg-alabaster-50/70 dark:hover:bg-obsidian-800/40">
                      <td className="px-4 py-3">
                        <p className="font-bold text-obsidian-900 dark:text-white">{att.student_name}</p>
                        <p className="text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                          <span className="tabular-timer">{att.registration_number}</span> • {att.quiz_title}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_STYLE[att.status] || STATUS_STYLE.submitted}`}>
                          {att.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="tabular-timer px-3 py-3 font-bold">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-jade-600" />
                          {formatClock(att.remaining_seconds)}
                        </span>
                      </td>
                      <td className="tabular-timer px-3 py-3">
                        {att.answered_questions}/{att.total_questions} (Q#{att.current_question_index + 1})
                      </td>
                      <td className="tabular-timer px-3 py-3">
                        <span
                          className={`font-extrabold ${
                            att.suspicious_event_count > 0
                              ? 'text-crimson-600 dark:text-crimson-500'
                              : 'text-jade-700 dark:text-jade-400'
                          }`}
                        >
                          {att.suspicious_event_count}
                        </span>
                        <span className="ml-1 text-[10px] text-obsidian-600 dark:text-alabaster-300/70">
                          (T:{att.tab_switch_count} F:{att.fullscreen_exit_count})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openInspector(att.attempt_id)}
                            title="Inspect Attempt Details"
                            className="inline-flex items-center gap-1 rounded-lg border border-alabaster-300 px-2.5 py-1.5 text-[11px] font-semibold hover:border-jade-600 dark:border-obsidian-700"
                          >
                            <Eye className="h-3.5 w-3.5" /> Inspect
                          </button>
                          {att.status !== 'disqualified' && att.status !== 'submitted' && (
                            <button
                              type="button"
                              onClick={() => {
                                setDisqualifyTarget(att);
                                setDisqualifyReason('');
                              }}
                              title="Disqualify Attempt"
                              className="rounded-lg border border-crimson-500/40 p-1.5 text-crimson-600 hover:bg-crimson-50 dark:hover:bg-crimson-500/15"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Suspicious Activity Feed */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:col-span-4">
          <h3 className="font-display text-sm font-extrabold text-obsidian-900 dark:text-white">
            Suspicious Activity Stream ({monitor?.recent_events?.length ?? 0})
          </h3>
          <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
            {!monitor?.recent_events?.length ? (
              <p className="rounded-xl border border-dashed border-alabaster-300 py-10 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
                No security events recorded.
              </p>
            ) : (
              monitor.recent_events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-alabaster-200 bg-alabaster-50 p-3 dark:border-obsidian-800 dark:bg-obsidian-800/50"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-obsidian-900 dark:text-white">{ev.student_name}</span>
                    <span className="rounded bg-amberburn-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400">
                      {ev.event_type.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-obsidian-700 dark:text-alabaster-300">
                    {ev.quiz_title} — {ev.details}
                  </p>
                  <p className="tabular-timer mt-1 text-[10px] text-obsidian-600/80 dark:text-alabaster-300/60">
                    {new Date(ev.created_at).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Attempt Inspector Modal */}
      <Modal
        isOpen={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        title={inspected ? `Attempt Inspector — ${inspected.attempt.student_name}` : 'Loading Attempt...'}
        subtitle={
          inspected
            ? `${inspected.attempt.quiz_title} • Reg #: ${inspected.attempt.registration_number}`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        {inspectorLoading || !inspected ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs">
            <Loader2 className="h-5 w-5 animate-spin text-jade-600" /> Loading attempt telemetry...
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-alabaster-50 p-3 dark:bg-obsidian-800/60">
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Status</p>
                <p className="mt-1 text-xs font-extrabold uppercase">{inspected.attempt.status.replace('_', ' ')}</p>
              </div>
              <div className="rounded-xl bg-alabaster-50 p-3 dark:bg-obsidian-800/60">
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Time Left</p>
                <p className="tabular-timer mt-1 text-sm font-extrabold text-jade-700 dark:text-jade-400">
                  {formatClock(inspected.attempt.remaining_seconds)}
                </p>
              </div>
              <div className="rounded-xl bg-alabaster-50 p-3 dark:bg-obsidian-800/60">
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Position</p>
                <p className="tabular-timer mt-1 text-sm font-extrabold">
                  Q#{inspected.attempt.current_question_index + 1} / {inspected.attempt.total_questions}
                </p>
              </div>
              <div className="rounded-xl bg-alabaster-50 p-3 dark:bg-obsidian-800/60">
                <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Flags</p>
                <p className="tabular-timer mt-1 text-sm font-extrabold text-crimson-600">
                  {inspected.attempt.suspicious_event_count}
                </p>
              </div>
            </div>

            <div>
              <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Saved Answers ({inspected.attempt.answered_questions}/{inspected.attempt.total_questions})
              </h4>
              <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-alabaster-200 p-3 text-xs dark:border-obsidian-800">
                {inspected.saved_answers.map((ans) => (
                  <div key={ans.question_id} className="flex items-start justify-between gap-3 border-b border-alabaster-100 pb-1.5 last:border-0 dark:border-obsidian-800">
                    <span className="truncate font-medium">
                      <strong className="tabular-timer">Q{ans.question_number}.</strong> {ans.statement}
                    </span>
                    <span className={`shrink-0 font-semibold ${ans.answered ? 'text-jade-700 dark:text-jade-400' : 'text-obsidian-600/60'}`}>
                      {ans.answered ? ans.selected_options.join(', ') : 'Unanswered'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Security Event Timeline ({inspected.security_events.length})
              </h4>
              <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto">
                {inspected.security_events.length === 0 ? (
                  <p className="text-xs text-obsidian-600 dark:text-alabaster-300/75">No events logged.</p>
                ) : (
                  inspected.security_events.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between rounded-lg bg-alabaster-50 px-3 py-2 text-xs dark:bg-obsidian-800/50">
                      <span>
                        <strong className="uppercase text-amberburn-700 dark:text-amberburn-400">
                          {ev.event_type.replace('_', ' ')}
                        </strong>{' '}
                        — {ev.details}
                      </span>
                      <span className="tabular-timer text-[10px] opacity-75">
                        {new Date(ev.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Disqualify Modal */}
      <Modal
        isOpen={Boolean(disqualifyTarget)}
        onClose={() => setDisqualifyTarget(null)}
        title="Disqualify Student Attempt"
        subtitle="Previously saved answers and activity logs will remain preserved for audit records."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmDisqualify} className="space-y-4">
          <p className="text-xs text-obsidian-700 dark:text-alabaster-300">
            Student: <strong>{disqualifyTarget?.student_name}</strong> ({disqualifyTarget?.quiz_title})
          </p>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider">Disqualification Reason *</label>
            <textarea
              rows={3}
              required
              minLength={3}
              value={disqualifyReason}
              onChange={(e) => setDisqualifyReason(e.target.value)}
              placeholder="Document the verified reason for disqualifying this attempt..."
              className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 p-3 text-sm outline-none focus:border-crimson-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDisqualifyTarget(null)}
              className="rounded-xl border border-alabaster-300 px-4 py-2 text-xs font-semibold dark:border-obsidian-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={disqualifying}
              className="inline-flex items-center gap-1.5 rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white hover:bg-crimson-700 disabled:opacity-50"
            >
              {disqualifying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Disqualify
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
