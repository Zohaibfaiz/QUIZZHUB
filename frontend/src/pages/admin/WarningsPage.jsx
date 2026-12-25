import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  Plus,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { fetchStudentDetail, fetchStudents } from '../../api/admin';
import { fetchAdminWarnings, issueAdminWarning } from '../../api/warnings';
import Modal from '../../components/Modal';
import StatCard from '../../components/StatCard';
import { useToast } from '../../context/ToastContext';

const SEVERITY_STYLE = {
  low: 'bg-alabaster-200 text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200',
  medium: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
  high: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500',
};

const QUICK_TEMPLATES = [
  'Please avoid switching browser tabs or leaving fullscreen during active examinations.',
  'Suspicious activity indicators were flagged during your quiz attempt. Continued violations may lead to disqualification.',
  'Formal academic integrity notice: please follow all examination guidelines strictly.',
];

export default function WarningsPage() {
  const { showToast } = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');

  // Issue Warning modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [students, setStudents] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [studentAttempts, setStudentAttempts] = useState([]);
  const [loadingAttempts, setLoadingAttempts] = useState(false);
  const [selectedAttemptId, setSelectedAttemptId] = useState('');
  const [severity, setSeverity] = useState('medium');
  const [message, setMessage] = useState('');
  const [issuing, setIssuing] = useState(false);

  const loadWarnings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminWarnings({
        q: search,
        severity: severityFilter,
        source: sourceFilter,
      });
      setData(res);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load warning history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, severityFilter, sourceFilter, showToast]);

  useEffect(() => {
    const t = setTimeout(() => loadWarnings(), 220);
    return () => clearTimeout(t);
  }, [loadWarnings]);

  const openIssueModal = async () => {
    setModalOpen(true);
    setSelectedStudentId('');
    setStudentAttempts([]);
    setSelectedAttemptId('');
    setSeverity('medium');
    setMessage('');
    try {
      const res = await fetchStudents({ page: 1, pageSize: 100 });
      setStudents(res.items || []);
    } catch {
      setStudents([]);
    }
  };

  const handleStudentSelect = async (studentId) => {
    setSelectedStudentId(studentId);
    setSelectedAttemptId('');
    setStudentAttempts([]);
    if (!studentId) return;

    setLoadingAttempts(true);
    try {
      const detail = await fetchStudentDetail(studentId);
      setStudentAttempts(detail.quiz_history || []);
    } catch {
      setStudentAttempts([]);
    } finally {
      setLoadingAttempts(false);
    }
  };

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStudentId || message.trim().length < 3) return;
    setIssuing(true);
    try {
      await issueAdminWarning({
        student_id: Number(selectedStudentId),
        attempt_id: selectedAttemptId ? Number(selectedAttemptId) : null,
        severity,
        message: message.trim(),
      });
      showToast('Warning issued and student notified.', 'success');
      setModalOpen(false);
      await loadWarnings();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to issue warning.', 'error');
    } finally {
      setIssuing(false);
    }
  };

  const totalAll = (data?.manual_count ?? 0) + (data?.system_count ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
            Warning Management
          </h2>
          <p className="mt-0.5 text-sm text-obsidian-600 dark:text-alabaster-300">
            Issue formal Low, Medium, or High severity warnings to students and audit all manual &amp; automated warnings.
          </p>
        </div>
        <button
          type="button"
          onClick={openIssueModal}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amberburn-600 px-5 py-2.5 text-sm font-bold text-white shadow-glowAmber transition hover:bg-amberburn-700"
        >
          <Plus className="h-4 w-4" />
          Issue Manual Warning
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Warnings" value={totalAll} icon={AlertTriangle} tone="obsidian" />
        <StatCard label="High Severity" value={data?.high_count ?? 0} icon={ShieldAlert} tone="crimson" />
        <StatCard label="Issued by Admin" value={data?.manual_count ?? 0} icon={UserCheck} tone="amber" />
        <StatCard label="System Automated" value={data?.system_count ?? 0} icon={Bot} tone="jade" />
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-alabaster-300 bg-white p-4 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student, reg #, quiz, or warning message..."
            className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2 pl-10 pr-4 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
            {['all', 'low', 'medium', 'high'].map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize transition ${
                  severityFilter === sev
                    ? 'bg-obsidian-900 text-white dark:bg-jade-700'
                    : 'text-obsidian-700 dark:text-alabaster-300'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>

          <div className="flex gap-1 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
            {[
              ['all', 'All Sources'],
              ['manual', 'Admin Manual'],
              ['system', 'Automated'],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSourceFilter(val)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  sourceFilter === val
                    ? 'bg-amberburn-600 text-white'
                    : 'text-obsidian-700 dark:text-alabaster-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Warning History Table */}
      <div className="overflow-hidden rounded-2xl border border-alabaster-300 bg-white shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs">
            <Loader2 className="h-5 w-5 animate-spin text-jade-600" /> Loading warning ledger...
          </div>
        ) : !data?.items?.length ? (
          <div className="py-16 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-jade-600/50" />
            <p className="mt-3 text-sm font-bold">No warnings match the current filters</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-alabaster-200 bg-alabaster-50 font-bold uppercase text-obsidian-600 dark:border-obsidian-800 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                <tr>
                  <th className="px-5 py-3.5">Student</th>
                  <th className="px-3 py-3.5">Severity</th>
                  <th className="px-3 py-3.5">Message &amp; Context</th>
                  <th className="px-3 py-3.5">Issued By</th>
                  <th className="px-4 py-3.5">Timestamp</th>
                  <th className="px-4 py-3.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                {data.items.map((w) => (
                  <tr key={w.id} className="hover:bg-alabaster-50/70 dark:hover:bg-obsidian-800/40">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-obsidian-900 dark:text-white">{w.student_name}</p>
                      <p className="tabular-timer text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                        {w.registration_number}
                      </p>
                    </td>
                    <td className="px-3 py-3.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${SEVERITY_STYLE[w.severity]}`}>
                        {w.severity}
                      </span>
                    </td>
                    <td className="max-w-md px-3 py-3.5">
                      <p className="leading-relaxed text-obsidian-900 dark:text-alabaster-100">{w.message}</p>
                      {w.quiz_title && (
                        <p className="mt-0.5 text-[11px] font-semibold text-jade-700 dark:text-jade-400">
                          {w.quiz_title}
                          {w.attempt_number ? ` • Attempt #${w.attempt_number}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3.5">
                      <span className="font-semibold text-obsidian-800 dark:text-alabaster-200">
                        {w.issued_by_name}
                      </span>
                    </td>
                    <td className="tabular-timer px-4 py-3.5 text-obsidian-600 dark:text-alabaster-300/80">
                      {new Date(w.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {w.is_acknowledged ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-jade-100 px-2 py-0.5 text-[10px] font-bold text-jade-800 dark:bg-jade-500/20 dark:text-jade-400">
                          <CheckCircle2 className="h-3 w-3" /> Acknowledged
                        </span>
                      ) : (
                        <span className="rounded-full bg-alabaster-200 px-2 py-0.5 text-[10px] font-bold text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-300">
                          Unread
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Issue Manual Warning Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => !issuing && setModalOpen(false)}
        title="Issue Manual Warning"
        subtitle="Recorded permanently with administrator attribution and delivered directly to the student."
      >
        <form onSubmit={handleIssueSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider">Select Student *</label>
            <select
              required
              value={selectedStudentId}
              onChange={(e) => handleStudentSelect(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
            >
              <option value="">Choose a registered student...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.registration_number}) — {s.email}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider">
              Link to Quiz Attempt (Optional)
            </label>
            <select
              value={selectedAttemptId}
              disabled={!selectedStudentId || loadingAttempts}
              onChange={(e) => setSelectedAttemptId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm disabled:opacity-60 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
            >
              <option value="">
                {loadingAttempts
                  ? 'Loading student attempts...'
                  : 'General account warning (not tied to a specific attempt)'}
              </option>
              {studentAttempts.map((a) => (
                <option key={a.attempt_id} value={a.attempt_id}>
                  {a.quiz_title} — Attempt #{a.attempt_number} ({a.status.replace('_', ' ')})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider">Warning Severity *</label>
            <div className="mt-1.5 grid grid-cols-3 gap-2 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
              {['low', 'medium', 'high'].map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverity(sev)}
                  className={`rounded-lg py-2 text-xs font-bold uppercase transition ${
                    severity === sev
                      ? sev === 'high'
                        ? 'bg-crimson-600 text-white'
                        : sev === 'medium'
                          ? 'bg-amberburn-600 text-white'
                          : 'bg-obsidian-900 text-white dark:bg-jade-700'
                      : 'text-obsidian-700 dark:text-alabaster-300'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider">Warning Message *</label>
            <textarea
              rows={3}
              required
              minLength={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write a clear, constructive warning message..."
              className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 p-3 text-sm outline-none focus:border-amberburn-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setMessage(tpl)}
                  className="rounded-lg border border-alabaster-300 px-2.5 py-1 text-[11px] font-medium text-obsidian-700 hover:border-amberburn-500 dark:border-obsidian-700 dark:text-alabaster-300"
                >
                  Template {idx + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-alabaster-200 pt-4 dark:border-obsidian-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-alabaster-300 px-4 py-2 text-xs font-semibold dark:border-obsidian-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={issuing}
              className="inline-flex items-center gap-2 rounded-xl bg-amberburn-600 px-5 py-2 text-xs font-bold text-white hover:bg-amberburn-700 disabled:opacity-60"
            >
              {issuing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Issue Warning
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
