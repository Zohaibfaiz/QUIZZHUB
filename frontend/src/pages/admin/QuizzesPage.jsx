import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  ClipboardList,
  Clock,
  FileEdit,
  FileSpreadsheet,
  Link2,
  Loader2,
  Plus,
  Search,
  Send,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { createQuiz, deleteQuiz, fetchQuizzes } from '../../api/quizzes';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { copyToClipboard, getQuizShareUrl } from '../../utils/shareQuiz';

const STATUS_STYLE = {
  draft: 'bg-alabaster-200 text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200',
  scheduled: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
  published: 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400',
  active: 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400',
  completed: 'bg-obsidian-900 text-white dark:bg-obsidian-700 dark:text-alabaster-100',
  expired: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-500',
  archived: 'bg-alabaster-200 text-obsidian-600 dark:bg-obsidian-800 dark:text-alabaster-300',
};

const INITIAL_QUIZ_FORM = {
  title: '',
  subject: '',
  description: '',
  duration_minutes: 30,
  passing_marks: 0,
  max_attempts: 1,
  randomize_questions: false,
  randomize_options: false,
  negative_marking: false,
  negative_mark_value: 0.25,
  allow_back_navigation: true,
  result_visible: false,
};

export default function QuizzesPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [quizzes, setQuizzes] = useState([]);
  const [counts, setCounts] = useState({ total: 0, draft: 0, published: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(INITIAL_QUIZ_FORM);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchQuizzes({ q: search, status: statusFilter });
      setQuizzes(res.items || []);
      setCounts({
        total: res.total ?? 0,
        draft: res.draft_count ?? 0,
        published: res.published_count ?? 0,
      });
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load quizzes.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, showToast]);

  useEffect(() => {
    const t = setTimeout(() => loadQuizzes(), 220);
    return () => clearTimeout(t);
  }, [loadQuizzes]);

  const handleCreateQuiz = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.title.trim() || !form.subject.trim()) {
      setFormError('Quiz title and subject are required.');
      return;
    }

    setCreating(true);
    try {
      const created = await createQuiz({
        title: form.title.trim(),
        subject: form.subject.trim(),
        description: form.description.trim() || null,
        duration_minutes: Number(form.duration_minutes) || 30,
        passing_marks: Number(form.passing_marks) || 0,
        max_attempts: Number(form.max_attempts) || 1,
        randomize_questions: form.randomize_questions,
        randomize_options: form.randomize_options,
        negative_marking: form.negative_marking,
        negative_mark_value: form.negative_marking ? Number(form.negative_mark_value) || 0 : 0,
        allow_back_navigation: form.allow_back_navigation,
        result_visible: form.result_visible,
      });
      showToast(`Draft quiz '${created.title}' created. Add your questions now!`, 'success');
      setCreateOpen(false);
      setForm(INITIAL_QUIZ_FORM);
      navigate(`/admin/quizzes/${created.id}/builder`);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setFormError(typeof detail === 'string' ? detail : 'Failed to create quiz.');
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteQuiz(deleteTarget.id);
      showToast(`Deleted quiz '${deleteTarget.title}'.`, 'info');
      setDeleteTarget(null);
      await loadQuizzes();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to delete quiz.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Creation Method Buttons */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">
            Quiz Authoring Studio
          </h2>
          <p className="mt-0.5 text-sm text-obsidian-600 dark:text-alabaster-300">
            Create draft assessments manually, manage questions, and configure exam rules before publishing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setForm(INITIAL_QUIZ_FORM);
              setFormError('');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-5 py-2.5 text-sm font-semibold text-white shadow-editorial transition hover:bg-jade-800"
          >
            <Plus className="h-4 w-4" />
            New Manual Quiz
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(INITIAL_QUIZ_FORM);
              setFormError('');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-jade-600/40 bg-jade-50 px-3.5 py-2.5 text-xs font-semibold text-jade-800 transition hover:bg-jade-100 dark:bg-jade-500/15 dark:text-jade-400"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Import Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(INITIAL_QUIZ_FORM);
              setFormError('');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amberburn-500/40 bg-amberburn-50 px-3.5 py-2.5 text-xs font-semibold text-amberburn-700 transition hover:bg-amberburn-100 dark:bg-amberburn-500/15 dark:text-amberburn-400"
          >
            <BrainCircuit className="h-4 w-4" />
            AI Generator
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3.5 rounded-2xl border border-alabaster-300 bg-white px-5 py-4 dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-alabaster-200 text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200">
            <ClipboardList className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-600 dark:text-alabaster-300/75">
              Total Quizzes
            </p>
            <p className="tabular-timer text-2xl font-extrabold">{counts.total}</p>
          </div>
        </div>
        <div className="flex items-center gap-3.5 rounded-2xl border border-alabaster-300 bg-white px-5 py-4 dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/15 dark:text-amberburn-400">
            <FileEdit className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-600 dark:text-alabaster-300/75">
              Drafts
            </p>
            <p className="tabular-timer text-2xl font-extrabold text-amberburn-600 dark:text-amberburn-400">
              {counts.draft}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3.5 rounded-2xl border border-alabaster-300 bg-white px-5 py-4 dark:border-obsidian-800 dark:bg-obsidian-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-jade-100 text-jade-700 dark:bg-jade-500/15 dark:text-jade-400">
            <Send className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-600 dark:text-alabaster-300/75">
              Published / Live
            </p>
            <p className="tabular-timer text-2xl font-extrabold text-jade-700 dark:text-jade-400">
              {counts.published}
            </p>
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-alabaster-300 bg-white p-4 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-obsidian-600/60 dark:text-alabaster-300/60" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quizzes by title or subject..."
            className="w-full rounded-xl border border-alabaster-300 bg-alabaster-50 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
          {['all', 'draft', 'scheduled', 'active', 'completed', 'archived'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                statusFilter === st
                  ? 'bg-obsidian-900 text-white dark:bg-jade-700'
                  : 'text-obsidian-700 hover:text-obsidian-900 dark:text-alabaster-300 dark:hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Quizzes Grid */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-obsidian-600 dark:text-alabaster-300">
          <Loader2 className="h-5 w-5 animate-spin text-jade-600" />
          Loading quizzes...
        </div>
      ) : quizzes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-alabaster-300 bg-white py-16 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
          <BookOpen className="mx-auto h-10 w-10 text-jade-600/60 dark:text-jade-400/60" />
          <p className="mt-3 font-display text-base font-bold text-obsidian-900 dark:text-white">
            No quizzes found
          </p>
          <p className="mt-1 text-xs text-obsidian-600 dark:text-alabaster-300/75">
            Start by creating your first draft quiz and adding MCQ, True/False, or Multiple Select questions.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-jade-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-jade-800"
          >
            <Plus className="h-4 w-4" />
            Create Your First Quiz
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {quizzes.map((quiz, idx) => (
            <motion.article
              key={quiz.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: idx * 0.04 }}
              className="flex flex-col justify-between rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-jade-500/50 hover:shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-lg bg-alabaster-200 px-2.5 py-1 text-[11px] font-bold text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200">
                    {quiz.subject}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      STATUS_STYLE[quiz.status] || STATUS_STYLE.draft
                    }`}
                  >
                    {quiz.status}
                  </span>
                </div>

                <h3 className="mt-3.5 font-display text-lg font-extrabold text-obsidian-900 dark:text-white">
                  {quiz.title}
                </h3>
                {quiz.description && (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-obsidian-600 dark:text-alabaster-300/80">
                    {quiz.description}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-alabaster-50 p-3 text-center dark:bg-obsidian-800/60">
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
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-obsidian-600 dark:text-alabaster-300/70">
                      Duration
                    </p>
                    <p className="tabular-timer mt-0.5 flex items-center justify-center gap-1 text-sm font-extrabold">
                      <Clock className="h-3 w-3 text-amberburn-600" />
                      {quiz.duration_minutes}m
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-medium text-obsidian-600 dark:text-alabaster-300/80">
                  {quiz.randomize_questions && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-alabaster-300 px-2 py-0.5 dark:border-obsidian-700">
                      <Shuffle className="h-3 w-3 text-jade-600" /> Shuffled Qs
                    </span>
                  )}
                  {quiz.negative_marking && (
                    <span className="rounded-md border border-crimson-500/30 bg-crimson-50 px-2 py-0.5 text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
                      -{Number(quiz.negative_mark_value)} Neg. Marking
                    </span>
                  )}
                  <span className="rounded-md border border-alabaster-300 px-2 py-0.5 dark:border-obsidian-700">
                    Pass: {Number(quiz.passing_marks)}
                  </span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-alabaster-200 pt-4 dark:border-obsidian-800">
                <button
                  type="button"
                  onClick={() => navigate(`/admin/quizzes/${quiz.id}/builder`)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-obsidian-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-jade-700 dark:bg-jade-700 dark:hover:bg-jade-600"
                >
                  Open Builder
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <div className="flex items-center gap-1.5">
                  {quiz.status !== 'draft' && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await copyToClipboard(getQuizShareUrl(quiz.id));
                          showToast(`Direct link for '${quiz.title}' copied!`, 'success');
                        } catch {
                          showToast('Unable to copy quiz link.', 'error');
                        }
                      }}
                      title="Copy Shareable Student Link"
                      className="inline-flex items-center gap-1 rounded-lg border border-jade-600/40 bg-jade-50 px-2.5 py-2 text-xs font-semibold text-jade-800 transition hover:bg-jade-100 dark:bg-jade-500/15 dark:text-jade-400"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Share
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(quiz)}
                    title="Delete Quiz"
                    className="rounded-lg border border-alabaster-300 p-2 text-crimson-600 transition hover:border-crimson-500 hover:bg-crimson-50 dark:border-obsidian-700 dark:hover:bg-crimson-500/15"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      )}

      {/* Create New Quiz Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Manual Draft Quiz"
        subtitle="New quizzes are always saved as Drafts until you add questions and publish."
      >
        <form onSubmit={handleCreateQuiz} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-crimson-500/40 bg-crimson-50 px-4 py-3 text-xs font-medium text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Quiz Title *
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Operating Systems Midterm"
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Subject *
              </label>
              <input
                type="text"
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="e.g. Computer Science"
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
              Description
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Brief overview or exam instructions for students..."
              className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Duration (Mins) *
              </label>
              <input
                type="number"
                min={1}
                max={600}
                required
                value={form.duration_minutes}
                onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
                className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Passing Marks
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={form.passing_marks}
                onChange={(e) => setForm({ ...form, passing_marks: e.target.value })}
                className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Max Attempts
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={form.max_attempts}
                onChange={(e) => setForm({ ...form, max_attempts: e.target.value })}
                className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid gap-2.5 rounded-xl border border-alabaster-200 bg-alabaster-50 p-4 sm:grid-cols-2 dark:border-obsidian-800 dark:bg-obsidian-800/50">
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.randomize_questions}
                onChange={(e) => setForm({ ...form, randomize_questions: e.target.checked })}
                className="h-4 w-4 accent-jade-700"
              />
              Randomize Question Order
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.randomize_options}
                onChange={(e) => setForm({ ...form, randomize_options: e.target.checked })}
                className="h-4 w-4 accent-jade-700"
              />
              Randomize Answer Options
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.negative_marking}
                onChange={(e) => setForm({ ...form, negative_marking: e.target.checked })}
                className="h-4 w-4 accent-jade-700"
              />
              Enable Negative Marking
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.result_visible}
                onChange={(e) => setForm({ ...form, result_visible: e.target.checked })}
                className="h-4 w-4 accent-jade-700"
              />
              Auto-Release Results
            </label>
          </div>

          {form.negative_marking && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Penalty per Wrong Answer (Marks)
              </label>
              <input
                type="number"
                min={0}
                step="0.25"
                value={form.negative_mark_value}
                onChange={(e) => setForm({ ...form, negative_mark_value: e.target.value })}
                className="tabular-timer mt-1.5 w-40 rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2 text-sm outline-none focus:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          )}

          <div className="flex justify-end gap-2.5 border-t border-alabaster-200 pt-4 dark:border-obsidian-800">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-alabaster-300 px-4 py-2 text-sm font-semibold text-obsidian-700 dark:border-obsidian-700 dark:text-alabaster-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-5 py-2 text-sm font-semibold text-white hover:bg-jade-800 disabled:opacity-60"
            >
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              Create &amp; Add Questions
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Quiz"
        subtitle="All questions, options, and related assignments for this quiz will be permanently deleted."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-obsidian-700 dark:text-alabaster-300">
          Are you sure you want to delete <strong className="text-obsidian-900 dark:text-white">{deleteTarget?.title}</strong>?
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
            Delete Quiz
          </button>
        </div>
      </Modal>
    </div>
  );
}
