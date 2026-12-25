import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Loader2,
  Power,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import {
  createStudent,
  deleteStudent,
  fetchStudentDetail,
  fetchStudents,
  updateStudent,
  updateStudentStatus,
} from '../../api/admin';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';

const INITIAL_FORM = {
  full_name: '',
  email: '',
  registration_number: '',
  password: '',
  department: '',
  batch: '',
  phone: '',
  is_active: true,
};

function generateTempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#';
  let result = 'Qh';
  for (let i = 0; i < 8; i += 1) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${result}9!`;
}

export default function StudentsPage() {
  const { showToast } = useToast();

  const [students, setStudents] = useState([]);
  const [counts, setCounts] = useState({ total: 0, active: 0, inactive: 0 });
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Add / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Student detail & quiz history modal state
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [studentDetail, setStudentDetail] = useState(null);

  // Row status toggle spinner
  const [togglingId, setTogglingId] = useState(null);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchStudents({ q: search, status: statusFilter, page: 1, pageSize: 50 });
      setStudents(res.items || []);
      setCounts({
        total: res.total ?? 0,
        active: res.active_count ?? 0,
        inactive: res.inactive_count ?? 0,
      });
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load students.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadStudents();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadStudents]);

  const openCreateModal = () => {
    setEditingStudent(null);
    setForm({ ...INITIAL_FORM, password: generateTempPassword() });
    setShowPassword(true);
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (student) => {
    setEditingStudent(student);
    setForm({
      full_name: student.full_name || '',
      email: student.email || '',
      registration_number: student.registration_number || '',
      password: '',
      department: student.department || '',
      batch: student.batch || '',
      phone: student.phone || '',
      is_active: student.is_active,
    });
    setShowPassword(false);
    setFormError('');
    setFormOpen(true);
  };

  const handleSaveStudent = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.full_name.trim() || !form.email.trim() || !form.registration_number.trim()) {
      setFormError('Full name, email, and registration number are required.');
      return;
    }
    if (!editingStudent && form.password.length < 6) {
      setFormError('Password must be at least 6 characters long.');
      return;
    }
    if (editingStudent && form.password && form.password.length < 6) {
      setFormError('New password must be at least 6 characters long.');
      return;
    }

    setSaving(true);
    try {
      if (editingStudent) {
        const payload = {
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          registration_number: form.registration_number.trim(),
          department: form.department.trim() || null,
          batch: form.batch.trim() || null,
          phone: form.phone.trim() || null,
          is_active: form.is_active,
        };
        if (form.password.trim()) {
          payload.password = form.password.trim();
        }
        await updateStudent(editingStudent.id, payload);
        showToast(`Updated student '${payload.full_name}'.`, 'success');
      } else {
        await createStudent({
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          registration_number: form.registration_number.trim(),
          password: form.password,
          department: form.department.trim() || null,
          batch: form.batch.trim() || null,
          phone: form.phone.trim() || null,
          is_active: form.is_active,
        });
        showToast(`Student '${form.full_name.trim()}' created successfully.`, 'success');
      }
      setFormOpen(false);
      await loadStudents();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setFormError(typeof detail === 'string' ? detail : 'Failed to save student account.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (student) => {
    setTogglingId(student.id);
    try {
      const updated = await updateStudentStatus(student.id, !student.is_active);
      showToast(
        `${updated.full_name} is now ${updated.is_active ? 'Active' : 'Inactive'}.`,
        updated.is_active ? 'success' : 'warning'
      );
      await loadStudents();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to update account status.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteStudent(deleteTarget.id);
      showToast(`Deleted student '${deleteTarget.full_name}'.`, 'info');
      setDeleteTarget(null);
      await loadStudents();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to delete student.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const openHistoryModal = async (student) => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    setStudentDetail(null);
    try {
      const detail = await fetchStudentDetail(student.id);
      setStudentDetail(detail);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load student quiz history.', 'error');
      setHistoryOpen(false);
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header + Summary Pills */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
            Student Directory
          </h2>
          <p className="mt-0.5 text-sm text-obsidian-600 dark:text-alabaster-300">
            Provision credentials, manage account access, and audit individual student exam history.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-jade-700 px-5 py-2.5 text-sm font-semibold text-white shadow-editorial transition hover:bg-jade-800"
        >
          <UserPlus className="h-4 w-4" />
          Add Student
        </button>
      </div>

      {/* Quick Count Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3.5 rounded-2xl border border-alabaster-300 bg-white px-5 py-4 dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-alabaster-200 text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-600 dark:text-alabaster-300/75">
              Registered Students
            </p>
            <p className="tabular-timer text-2xl font-extrabold">{counts.active + counts.inactive}</p>
          </div>
        </div>
        <div className="flex items-center gap-3.5 rounded-2xl border border-alabaster-300 bg-white px-5 py-4 dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-jade-100 text-jade-700 dark:bg-jade-500/15 dark:text-jade-400">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-600 dark:text-alabaster-300/75">
              Active Accounts
            </p>
            <p className="tabular-timer text-2xl font-extrabold text-jade-700 dark:text-jade-400">{counts.active}</p>
          </div>
        </div>
        <div className="flex items-center gap-3.5 rounded-2xl border border-alabaster-300 bg-white px-5 py-4 dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-crimson-50 text-crimson-600 dark:bg-crimson-500/15 dark:text-crimson-500">
            <UserX className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-600 dark:text-alabaster-300/75">
              Deactivated
            </p>
            <p className="tabular-timer text-2xl font-extrabold text-crimson-600 dark:text-crimson-500">{counts.inactive}</p>
          </div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-alabaster-300 bg-white p-4 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60 dark:text-alabaster-300/60" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, registration #, or department..."
            className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2.5 pl-10 pr-4 text-sm text-obsidian-900 outline-none transition focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
          />
        </div>

        <div className="flex items-center gap-1.5 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
          {['all', 'active', 'inactive'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                statusFilter === status
                  ? 'bg-obsidian-900 text-white dark:bg-jade-700'
                  : 'text-obsidian-700 hover:text-obsidian-900 dark:text-alabaster-300 dark:hover:text-white'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-hidden rounded-2xl border border-alabaster-300 bg-white shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-obsidian-600 dark:text-alabaster-300">
            <Loader2 className="h-5 w-5 animate-spin text-jade-600" />
            Loading students...
          </div>
        ) : students.length === 0 ? (
          <div className="py-16 text-center">
            <Users className="mx-auto h-10 w-10 text-obsidian-600/40 dark:text-alabaster-300/40" />
            <p className="mt-3 text-sm font-bold text-obsidian-900 dark:text-white">No students matched</p>
            <p className="mt-1 text-xs text-obsidian-600 dark:text-alabaster-300/75">
              Try adjusting your search or filter, or add a new student account.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-alabaster-200 bg-alabaster-50 text-[11px] font-bold uppercase tracking-wider text-obsidian-600 dark:border-obsidian-800 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                <tr>
                  <th className="px-5 py-3.5">Student</th>
                  <th className="px-4 py-3.5">Registration #</th>
                  <th className="px-4 py-3.5">Department / Batch</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                {students.map((stu) => (
                  <tr
                    key={stu.id}
                    className="transition hover:bg-alabaster-50/80 dark:hover:bg-obsidian-800/40"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-obsidian-900 text-xs font-bold text-jade-400 dark:bg-obsidian-800">
                          {stu.full_name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-obsidian-900 dark:text-white">{stu.full_name}</p>
                          <p className="truncate text-xs text-obsidian-600 dark:text-alabaster-300/75">{stu.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="tabular-timer px-4 py-4 font-semibold text-obsidian-800 dark:text-alabaster-200">
                      {stu.registration_number}
                    </td>
                    <td className="px-4 py-4">
                      <p className="text-xs font-medium text-obsidian-900 dark:text-alabaster-100">
                        {stu.department || '—'}
                      </p>
                      {stu.batch && (
                        <p className="text-[11px] text-obsidian-600 dark:text-alabaster-300/70">{stu.batch}</p>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          stu.is_active
                            ? 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400'
                            : 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            stu.is_active ? 'bg-jade-500' : 'bg-crimson-500'
                          }`}
                        />
                        {stu.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-xs text-obsidian-600 dark:text-alabaster-300/75">
                      {new Date(stu.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openHistoryModal(stu)}
                          title="View Quiz History"
                          className="rounded-lg border border-alabaster-300 p-2 text-obsidian-700 transition hover:border-jade-600 hover:text-jade-700 dark:border-obsidian-700 dark:text-alabaster-200 dark:hover:border-jade-400"
                        >
                          <History className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(stu)}
                          title="Edit Student"
                          className="rounded-lg border border-alabaster-300 p-2 text-obsidian-700 transition hover:border-amberburn-500 hover:text-amberburn-700 dark:border-obsidian-700 dark:text-alabaster-200"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={togglingId === stu.id}
                          onClick={() => handleToggleStatus(stu)}
                          title={stu.is_active ? 'Deactivate Account' : 'Activate Account'}
                          className={`rounded-lg border p-2 transition ${
                            stu.is_active
                              ? 'border-alabaster-300 text-amberburn-600 hover:border-amberburn-500 dark:border-obsidian-700'
                              : 'border-jade-500/40 text-jade-600 hover:bg-jade-50 dark:border-jade-500/40 dark:hover:bg-jade-500/15'
                          }`}
                        >
                          {togglingId === stu.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Power className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(stu)}
                          title="Delete Student"
                          className="rounded-lg border border-alabaster-300 p-2 text-crimson-600 transition hover:border-crimson-500 hover:bg-crimson-50 dark:border-obsidian-700 dark:hover:bg-crimson-500/15"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Student Modal */}
      <Modal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingStudent ? 'Edit Student Account' : 'Provision New Student'}
        subtitle={
          editingStudent
            ? 'Update academic details or leave password blank to keep current password.'
            : 'Create login credentials to share securely with the student.'
        }
      >
        <form onSubmit={handleSaveStudent} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-crimson-500/40 bg-crimson-50 px-4 py-3 text-xs font-medium text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="e.g. Hamza Tariq"
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Registration Number *
              </label>
              <input
                type="text"
                required
                value={form.registration_number}
                onChange={(e) => setForm({ ...form, registration_number: e.target.value })}
                placeholder="e.g. QH-2026-003"
                className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="student@quizzhub.edu"
              className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                {editingStudent ? 'Reset Password (Optional)' : 'Initial Password *'}
              </label>
              <button
                type="button"
                onClick={() => {
                  setForm({ ...form, password: generateTempPassword() });
                  setShowPassword(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-jade-700 hover:underline dark:text-jade-400"
              >
                <KeyRound className="h-3 w-3" />
                Generate Strong
              </button>
            </div>
            <div className="relative mt-1.5">
              <input
                type={showPassword ? 'text' : 'password'}
                required={!editingStudent}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={editingStudent ? 'Leave blank to keep existing password' : 'Minimum 6 characters'}
                className="tabular-timer w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2.5 pl-3.5 pr-10 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-obsidian-600 dark:text-alabaster-300"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Department
              </label>
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="Computer Science"
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Batch
              </label>
              <input
                type="text"
                value={form.batch}
                onChange={(e) => setForm({ ...form, batch: e.target.value })}
                placeholder="BSCS-2026"
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Phone
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+92 300 ..."
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 pt-1 text-sm font-medium text-obsidian-800 dark:text-alabaster-200">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              className="h-4 w-4 rounded accent-jade-700"
            />
            Account active (student can sign in and attempt assigned quizzes)
          </label>

          <div className="flex justify-end gap-2.5 border-t border-alabaster-200 pt-4 dark:border-obsidian-800">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-alabaster-300 px-4 py-2 text-sm font-semibold text-obsidian-700 hover:bg-alabaster-100 dark:border-obsidian-700 dark:text-alabaster-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-5 py-2 text-sm font-semibold text-white hover:bg-jade-800 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingStudent ? 'Save Changes' : 'Create Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Student Account"
        subtitle="This action permanently removes the account, profile, and associated records."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-obsidian-700 dark:text-alabaster-300">
          Are you sure you want to delete{' '}
          <strong className="text-obsidian-900 dark:text-white">{deleteTarget?.full_name}</strong> (
          <span className="tabular-timer">{deleteTarget?.registration_number}</span>)?
        </p>
        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="rounded-xl border border-alabaster-300 px-4 py-2 text-sm font-semibold text-obsidian-700 dark:border-obsidian-700 dark:text-alabaster-300"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleConfirmDelete}
            className="inline-flex items-center gap-2 rounded-xl bg-crimson-600 px-4 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-60"
          >
            {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete Permanently
          </button>
        </div>
      </Modal>

      {/* Individual Student Quiz History Modal */}
      <Modal
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={studentDetail ? `${studentDetail.student.full_name} — Performance & History` : 'Student Profile'}
        subtitle={
          studentDetail
            ? `${studentDetail.student.registration_number} • ${studentDetail.student.email}`
            : 'Loading individual quiz history...'
        }
        maxWidth="max-w-3xl"
      >
        {historyLoading || !studentDetail ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm">
            <Loader2 className="h-5 w-5 animate-spin text-jade-600" />
            Fetching attempt history...
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-alabaster-50 p-3.5 dark:bg-obsidian-800/70">
                <p className="text-[11px] font-semibold uppercase text-obsidian-600 dark:text-alabaster-300/75">
                  Assigned Quizzes
                </p>
                <p className="tabular-timer mt-1 text-xl font-extrabold">{studentDetail.assigned_quizzes_count}</p>
              </div>
              <div className="rounded-xl bg-alabaster-50 p-3.5 dark:bg-obsidian-800/70">
                <p className="text-[11px] font-semibold uppercase text-obsidian-600 dark:text-alabaster-300/75">
                  Completed
                </p>
                <p className="tabular-timer mt-1 text-xl font-extrabold text-jade-700 dark:text-jade-400">
                  {studentDetail.completed_attempts_count}
                </p>
              </div>
              <div className="rounded-xl bg-alabaster-50 p-3.5 dark:bg-obsidian-800/70">
                <p className="text-[11px] font-semibold uppercase text-obsidian-600 dark:text-alabaster-300/75">
                  Average Score
                </p>
                <p className="tabular-timer mt-1 text-xl font-extrabold">
                  {studentDetail.average_percentage !== null ? `${studentDetail.average_percentage}%` : '—'}
                </p>
              </div>
              <div className="rounded-xl bg-alabaster-50 p-3.5 dark:bg-obsidian-800/70">
                <p className="text-[11px] font-semibold uppercase text-obsidian-600 dark:text-alabaster-300/75">
                  Warnings
                </p>
                <p className="tabular-timer mt-1 text-xl font-extrabold text-amberburn-600 dark:text-amberburn-400">
                  {studentDetail.student.warnings_count}
                </p>
              </div>
            </div>

            <div>
              <h4 className="font-display text-sm font-bold text-obsidian-900 dark:text-white">
                Quiz Attempt History
              </h4>
              {studentDetail.quiz_history.length === 0 ? (
                <div className="mt-3 rounded-xl border border-dashed border-alabaster-300 py-8 text-center text-xs text-obsidian-600 dark:border-obsidian-700 dark:text-alabaster-300/75">
                  This student has not attempted any quizzes yet.
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto rounded-xl border border-alabaster-200 dark:border-obsidian-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-alabaster-50 font-bold uppercase text-obsidian-600 dark:bg-obsidian-800/60 dark:text-alabaster-300">
                      <tr>
                        <th className="px-4 py-2.5">Quiz</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Score</th>
                        <th className="px-3 py-2.5">Result</th>
                        <th className="px-3 py-2.5">Flags</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                      {studentDetail.quiz_history.map((h) => (
                        <tr key={h.attempt_id}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-obsidian-900 dark:text-white">{h.quiz_title}</p>
                            <p className="text-[11px] text-obsidian-600 dark:text-alabaster-300/70">
                              {h.subject} • Attempt #{h.attempt_number}
                            </p>
                          </td>
                          <td className="px-3 py-3 uppercase font-semibold">{h.status.replace('_', ' ')}</td>
                          <td className="tabular-timer px-3 py-3 font-semibold">
                            {h.obtained_marks !== null ? `${h.obtained_marks} / ${h.total_marks} (${h.percentage}%)` : '—'}
                          </td>
                          <td className="px-3 py-3">
                            {h.is_passed === null ? (
                              '—'
                            ) : h.is_passed ? (
                              <span className="inline-flex items-center gap-1 font-bold text-jade-700 dark:text-jade-400">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Passed
                              </span>
                            ) : (
                              <span className="font-bold text-crimson-600">Failed</span>
                            )}
                          </td>
                          <td className="tabular-timer px-3 py-3">{h.suspicious_event_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
