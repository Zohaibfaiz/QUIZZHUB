import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Archive,
  CalendarClock,
  CheckCircle2,
  Copy,
  FileEdit,
  Globe,
  Info,
  Link2,
  Loader2,
  Save,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { fetchStudents } from '../../api/admin';
import {
  changeQuizStatus,
  fetchQuizAssignments,
  publishQuiz,
  saveQuizAssignments,
  updateQuiz,
} from '../../api/quizzes';
import { useToast } from '../../context/ToastContext';
import { copyToClipboard, getQuizInviteMessage, getQuizShareUrl } from '../../utils/shareQuiz';

function toDatetimeLocal(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function QuizPublishPanel({ quiz, onUpdated }) {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [allStudents, setAllStudents] = useState([]);
  const [assignmentData, setAssignmentData] = useState(null);

  // Audience state
  const [assignToAll, setAssignToAll] = useState(Boolean(quiz.assign_to_all));
  const [selectedIds, setSelectedIds] = useState([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [savingAssignments, setSavingAssignments] = useState(false);

  // Security rules state
  const [securityForm, setSecurityForm] = useState({
    require_fullscreen: quiz.require_fullscreen,
    detect_tab_switch: quiz.detect_tab_switch,
    restrict_copy_paste: quiz.restrict_copy_paste,
    warning_threshold: quiz.warning_threshold,
    suspension_threshold: quiz.suspension_threshold,
  });
  const [savingSecurity, setSavingSecurity] = useState(false);

  // Schedule & publish state
  const [startTime, setStartTime] = useState(toDatetimeLocal(quiz.start_time));
  const [endTime, setEndTime] = useState(toDatetimeLocal(quiz.end_time));
  const [publishing, setPublishing] = useState(false);
  const [changingStatus, setChangingStatus] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [assignRes, stuRes] = await Promise.all([
        fetchQuizAssignments(quiz.id),
        fetchStudents({ page: 1, pageSize: 100 }),
      ]);
      setAssignmentData(assignRes);
      setAssignToAll(Boolean(assignRes.assign_to_all));
      setSelectedIds(assignRes.assigned_student_ids || []);
      setAllStudents(stuRes.items || []);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load assignment details.', 'error');
    } finally {
      setLoading(false);
    }
  }, [quiz.id, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleStudent = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveAssignments = async () => {
    setSavingAssignments(true);
    try {
      const res = await saveQuizAssignments(quiz.id, {
        assignToAll,
        studentIds: assignToAll ? [] : selectedIds,
      });
      setAssignmentData(res);
      showToast(
        assignToAll
          ? `Assigned to all active students (${res.assigned_count}).`
          : `Saved assignment for ${res.assigned_count} selected student(s).`,
        'success'
      );
      if (onUpdated) await onUpdated();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to save student assignments.', 'error');
    } finally {
      setSavingAssignments(false);
    }
  };

  const handleSaveSecurity = async (e) => {
    e.preventDefault();
    setSavingSecurity(true);
    try {
      await updateQuiz(quiz.id, {
        require_fullscreen: securityForm.require_fullscreen,
        detect_tab_switch: securityForm.detect_tab_switch,
        restrict_copy_paste: securityForm.restrict_copy_paste,
        warning_threshold: Number(securityForm.warning_threshold) || 0,
        suspension_threshold: Number(securityForm.suspension_threshold) || 0,
      });
      showToast('Security & monitoring policy saved.', 'success');
      if (onUpdated) await onUpdated();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to save security rules.', 'error');
    } finally {
      setSavingSecurity(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      // Save audience choice first so publish always reflects latest selection
      await saveQuizAssignments(quiz.id, {
        assignToAll,
        studentIds: assignToAll ? [] : selectedIds,
      });

      const res = await publishQuiz(quiz.id, {
        startTime: startTime ? new Date(startTime).toISOString() : null,
        endTime: endTime ? new Date(endTime).toISOString() : null,
      });
      showToast(res.message, 'success');
      await loadData();
      if (onUpdated) await onUpdated();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Unable to publish quiz.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleStatusChange = async (targetStatus) => {
    setChangingStatus(targetStatus);
    try {
      await changeQuizStatus(quiz.id, targetStatus);
      showToast(`Quiz status changed to '${targetStatus.toUpperCase()}'.`, 'info');
      if (onUpdated) await onUpdated();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to change quiz status.', 'error');
    } finally {
      setChangingStatus('');
    }
  };

  const filteredStudents = allStudents.filter((stu) => {
    const needle = studentSearch.trim().toLowerCase();
    if (!needle) return true;
    return (
      stu.full_name.toLowerCase().includes(needle) ||
      stu.email.toLowerCase().includes(needle) ||
      stu.registration_number.toLowerCase().includes(needle)
    );
  });

  const hasQuestions = quiz.questions_count > 0;
  const hasAudience = assignToAll || selectedIds.length > 0;
  const isFutureSchedule = startTime && new Date(startTime).getTime() > Date.now();
  const shareUrl = getQuizShareUrl(quiz.id);
  const isShareable = quiz.status !== 'draft';

  const handleCopyLink = async () => {
    try {
      await copyToClipboard(shareUrl);
      showToast('Direct quiz link copied! Share it with assigned students.', 'success');
    } catch {
      showToast('Unable to copy link automatically.', 'error');
    }
  };

  const handleCopyInvite = async () => {
    try {
      await copyToClipboard(getQuizInviteMessage(quiz));
      showToast('Formatted exam invite copied for WhatsApp / Email!', 'success');
    } catch {
      showToast('Unable to copy invite message.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-14 text-sm text-obsidian-600 dark:text-alabaster-300">
        <Loader2 className="h-5 w-5 animate-spin text-jade-600" />
        Loading assignment &amp; scheduling workspace...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Direct Shareable Student Link Banner */}
      <section className="rounded-2xl border border-jade-600/35 bg-obsidian-900 p-5 text-alabaster-100 shadow-editorial">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-jade-400" />
              <h3 className="font-display text-sm font-extrabold text-white">
                Shareable Direct Exam Link (Auth + Full Live Tracking)
              </h3>
              {!isShareable && (
                <span className="rounded-full bg-amberburn-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amberburn-300">
                  Publish First
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-alabaster-300/80">
              Assigned students clicking this link sign in automatically and enter the monitored exam lobby with full real-time proctoring.
            </p>
            <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-obsidian-700 bg-obsidian-950/70 px-3.5 py-2">
              <code className="tabular-timer truncate text-xs font-semibold text-jade-400">
                {shareUrl}
              </code>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-xl bg-jade-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-jade-500"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Link
            </button>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-1.5 rounded-xl border border-obsidian-700 bg-obsidian-800 px-4 py-2.5 text-xs font-bold text-alabaster-100 transition hover:border-amberburn-400"
            >
              <Share2 className="h-3.5 w-3.5 text-amberburn-400" />
              Copy Invite
            </button>
            <Link
              to="/admin/monitoring"
              className="inline-flex items-center gap-1.5 rounded-xl border border-jade-500/40 bg-jade-500/10 px-4 py-2.5 text-xs font-bold text-jade-300 transition hover:bg-jade-500/20"
            >
              <Activity className="h-3.5 w-3.5" />
              Live Monitor
            </Link>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
      {/* Left 7 Cols: Audience Assignment & Live Student Attempt Status */}
      <div className="space-y-6 lg:col-span-7">
        {/* Audience Assignment Card */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex items-center justify-between border-b border-alabaster-200 pb-4 dark:border-obsidian-800">
            <div className="flex items-center gap-2.5">
              <Users className="h-5 w-5 text-jade-700 dark:text-jade-400" />
              <div>
                <h3 className="font-display text-base font-extrabold text-obsidian-900 dark:text-white">
                  Student Assignment
                </h3>
                <p className="text-xs text-obsidian-600 dark:text-alabaster-300/75">
                  Students only see quizzes explicitly assigned to them.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={savingAssignments}
              onClick={handleSaveAssignments}
              className="inline-flex items-center gap-1.5 rounded-xl bg-obsidian-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-jade-700 dark:bg-jade-700 dark:hover:bg-jade-600"
            >
              {savingAssignments ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Audience
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setAssignToAll(true)}
              className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                assignToAll
                  ? 'border-jade-600 bg-jade-50/70 dark:border-jade-500 dark:bg-jade-500/10'
                  : 'border-alabaster-300 bg-alabaster-50 dark:border-obsidian-700 dark:bg-obsidian-800/40'
              }`}
            >
              <Globe className={`mt-0.5 h-5 w-5 shrink-0 ${assignToAll ? 'text-jade-700 dark:text-jade-400' : 'text-obsidian-600'}`} />
              <div>
                <p className="text-sm font-bold text-obsidian-900 dark:text-white">All Active Students</p>
                <p className="mt-0.5 text-xs text-obsidian-600 dark:text-alabaster-300/75">
                  Assign automatically to every active student account.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setAssignToAll(false)}
              className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                !assignToAll
                  ? 'border-jade-600 bg-jade-50/70 dark:border-jade-500 dark:bg-jade-500/10'
                  : 'border-alabaster-300 bg-alabaster-50 dark:border-obsidian-700 dark:bg-obsidian-800/40'
              }`}
            >
              <Users className={`mt-0.5 h-5 w-5 shrink-0 ${!assignToAll ? 'text-jade-700 dark:text-jade-400' : 'text-obsidian-600'}`} />
              <div>
                <p className="text-sm font-bold text-obsidian-900 dark:text-white">
                  Selected Students ({selectedIds.length})
                </p>
                <p className="mt-0.5 text-xs text-obsidian-600 dark:text-alabaster-300/75">
                  Choose individual students from the directory.
                </p>
              </div>
            </button>
          </div>

          {!assignToAll && (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Filter students by name, email, or reg #..."
                    className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                  />
                </div>
                <div className="flex gap-2 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(allStudents.filter((s) => s.is_active).map((s) => s.id))}
                    className="text-jade-700 hover:underline dark:text-jade-400"
                  >
                    Select All Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-crimson-600 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-xl border border-alabaster-200 p-2 dark:border-obsidian-800">
                {filteredStudents.length === 0 ? (
                  <p className="py-6 text-center text-xs text-obsidian-600 dark:text-alabaster-300/75">
                    No matching students found.
                  </p>
                ) : (
                  filteredStudents.map((stu) => {
                    const checked = selectedIds.includes(stu.id);
                    return (
                      <label
                        key={stu.id}
                        className={`flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs transition ${
                          checked
                            ? 'bg-jade-50 dark:bg-jade-500/15'
                            : 'hover:bg-alabaster-50 dark:hover:bg-obsidian-800/60'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudent(stu.id)}
                            className="h-4 w-4 accent-jade-700"
                          />
                          <div>
                            <p className="font-semibold text-obsidian-900 dark:text-white">{stu.full_name}</p>
                            <p className="tabular-timer text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                              {stu.registration_number} • {stu.email}
                            </p>
                          </div>
                        </div>
                        {!stu.is_active && (
                          <span className="rounded bg-crimson-50 px-1.5 py-0.5 text-[10px] font-bold text-crimson-600">
                            Inactive
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </section>

        {/* Assigned Students & Attempt Status Monitor */}
        <section className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
          <h3 className="font-display text-base font-extrabold text-obsidian-900 dark:text-white">
            Assigned Roster &amp; Attempt Status ({assignmentData?.assigned_count ?? 0})
          </h3>
          {!assignmentData?.students?.length ? (
            <p className="mt-4 rounded-xl border border-dashed border-alabaster-300 py-8 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
              No students assigned yet. Choose All Active Students or select specific students above.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-alabaster-200 dark:border-obsidian-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-alabaster-50 font-bold uppercase text-obsidian-600 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                  <tr>
                    <th className="px-4 py-2.5">Student</th>
                    <th className="px-3 py-2.5">Reg #</th>
                    <th className="px-3 py-2.5">Attempts</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                  {assignmentData.students.map((s) => (
                    <tr key={s.student_id}>
                      <td className="px-4 py-2.5 font-semibold text-obsidian-900 dark:text-white">{s.full_name}</td>
                      <td className="tabular-timer px-3 py-2.5">{s.registration_number}</td>
                      <td className="tabular-timer px-3 py-2.5">{s.attempts_used}</td>
                      <td className="px-3 py-2.5 uppercase font-bold text-jade-700 dark:text-jade-400">
                        {s.attempt_status.replace('_', ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Right 5 Cols: Schedule & Publish + Security Policy */}
      <div className="space-y-6 lg:col-span-5">
        {/* Schedule & Publish Card */}
        <section className="rounded-2xl border border-obsidian-700/70 bg-obsidian-900 p-6 text-alabaster-100 shadow-editorial">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-5 w-5 text-jade-400" />
            <h3 className="font-display text-base font-extrabold text-white">Schedule &amp; Publish</h3>
          </div>

          {/* Readiness Checklist */}
          <div className="mt-4 space-y-2 rounded-xl border border-obsidian-700 bg-obsidian-800/60 p-3.5 text-xs">
            <div className="flex items-center gap-2">
              {hasQuestions ? (
                <CheckCircle2 className="h-4 w-4 text-jade-400" />
              ) : (
                <XCircle className="h-4 w-4 text-crimson-500" />
              )}
              <span>
                {hasQuestions ? `${quiz.questions_count} question(s) ready` : 'Add at least 1 question first'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {hasAudience ? (
                <CheckCircle2 className="h-4 w-4 text-jade-400" />
              ) : (
                <XCircle className="h-4 w-4 text-amberburn-400" />
              )}
              <span>
                {assignToAll
                  ? 'Assigned to all active students'
                  : selectedIds.length > 0
                    ? `Assigned to ${selectedIds.length} selected student(s)`
                    : 'Select target students to assign'}
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-alabaster-300/80">
                Opening Time (Blank = Open Immediately)
              </label>
              <input
                type="datetime-local"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-obsidian-700 bg-obsidian-800 px-3.5 py-2 text-sm text-white outline-none focus:border-jade-400"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-alabaster-300/80">
                Closing Time (Optional Auto-Expiry)
              </label>
              <input
                type="datetime-local"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-obsidian-700 bg-obsidian-800 px-3.5 py-2 text-sm text-white outline-none focus:border-jade-400"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={publishing || !hasQuestions || !hasAudience}
            onClick={handlePublish}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-jade-600 px-5 py-3 text-sm font-bold text-white shadow-glowJade transition hover:bg-jade-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {publishing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {isFutureSchedule ? 'Schedule Quiz & Notify Students' : 'Publish Quiz Now & Notify Students'}
          </button>

          {/* Lifecycle State Buttons */}
          {quiz.status !== 'draft' && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-obsidian-800 pt-4">
              <button
                type="button"
                disabled={Boolean(changingStatus)}
                onClick={() => handleStatusChange('completed')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-obsidian-700 bg-obsidian-800 px-3 py-2 text-xs font-semibold text-alabaster-100 hover:border-jade-400"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-jade-400" />
                Mark Completed
              </button>
              <button
                type="button"
                disabled={Boolean(changingStatus)}
                onClick={() => handleStatusChange('archived')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-obsidian-700 bg-obsidian-800 px-3 py-2 text-xs font-semibold text-alabaster-100 hover:border-amberburn-400"
              >
                <Archive className="h-3.5 w-3.5 text-amberburn-400" />
                Archive
              </button>
              {quiz.attempts_count === 0 && (
                <button
                  type="button"
                  disabled={Boolean(changingStatus)}
                  onClick={() => handleStatusChange('draft')}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-obsidian-700 px-3 py-2 text-xs font-semibold text-alabaster-300 hover:border-white"
                >
                  <FileEdit className="h-3.5 w-3.5" />
                  Revert to Draft
                </button>
              )}
            </div>
          )}
        </section>

        {/* Security & Monitoring Settings Card */}
        <form
          onSubmit={handleSaveSecurity}
          className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-amberburn-600 dark:text-amberburn-400" />
            <div>
              <h3 className="font-display text-base font-extrabold text-obsidian-900 dark:text-white">
                Exam Security &amp; Suspension Rules
              </h3>
              <p className="text-xs text-obsidian-600 dark:text-alabaster-300/75">
                Configure practical monitoring and auto-suspension thresholds.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl bg-alabaster-50 p-4 dark:bg-obsidian-800/50">
            {[
              ['require_fullscreen', 'Request Fullscreen & Log Exits'],
              ['detect_tab_switch', 'Detect Tab Switching & Window Focus Loss'],
              ['restrict_copy_paste', 'Restrict Copy/Paste & Context Menu'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={securityForm[key]}
                  onChange={(e) => setSecurityForm({ ...securityForm, [key]: e.target.checked })}
                  className="h-4 w-4 accent-jade-700"
                />
                {label}
              </label>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-obsidian-700 dark:text-alabaster-300">
                Warning Threshold
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={securityForm.warning_threshold}
                onChange={(e) => setSecurityForm({ ...securityForm, warning_threshold: e.target.value })}
                className="tabular-timer mt-1 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3 py-2 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-obsidian-700 dark:text-alabaster-300">
                Auto-Suspend At (0=Off)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={securityForm.suspension_threshold}
                onChange={(e) => setSecurityForm({ ...securityForm, suspension_threshold: e.target.value })}
                className="tabular-timer mt-1 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3 py-2 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-amberburn-500/30 bg-amberburn-50/70 p-3 text-[11px] text-amberburn-700 dark:bg-amberburn-500/10 dark:text-amberburn-400">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Browser monitoring logs indicators of suspicious activity for Admin review; screenshot blocking is never guaranteed in browser-based exams.
            </span>
          </div>

          <button
            type="submit"
            disabled={savingSecurity}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-alabaster-300 bg-alabaster-50 px-4 py-2.5 text-xs font-bold text-obsidian-900 transition hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
          >
            {savingSecurity ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Security Rules
          </button>
        </form>
      </div>
      </div>
    </div>
  );
}
