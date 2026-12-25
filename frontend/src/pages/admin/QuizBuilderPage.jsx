import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BrainCircuit,
  Check,
  CheckCircle2,
  CheckSquare,
  CircleDot,
  Edit3,
  FileSpreadsheet,
  HelpCircle,
  Loader2,
  Plus,
  Save,
  Send,
  Settings,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  addQuizQuestion,
  deleteQuizQuestion,
  fetchQuizDetail,
  reorderQuizQuestions,
  updateQuiz,
  updateQuizQuestion,
} from '../../api/quizzes';
import { useToast } from '../../context/ToastContext';
import AIGeneratorPanel from './AIGeneratorPanel';
import ExcelImportPanel from './ExcelImportPanel';
import QuizPublishPanel from './QuizPublishPanel';

const TYPE_META = {
  mcq: { label: 'MCQ (Single Correct)', short: 'MCQ' },
  true_false: { label: 'True / False', short: 'True / False' },
  multi_select: { label: 'Multiple Select', short: 'Multi-Select' },
};

function defaultOptionsForType(type) {
  if (type === 'true_false') {
    return [
      { option_text: 'True', is_correct: true },
      { option_text: 'False', is_correct: false },
    ];
  }
  return [
    { option_text: '', is_correct: true },
    { option_text: '', is_correct: false },
    { option_text: '', is_correct: false },
    { option_text: '', is_correct: false },
  ];
}

function createEmptyQuestion(type = 'mcq') {
  return {
    question_type: type,
    statement: '',
    marks: 1,
    explanation: '',
    options: defaultOptionsForType(type),
  };
}

function toDatetimeLocal(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function QuizBuilderPage() {
  const { quizId } = useParams();
  const { showToast } = useToast();

  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('questions');

  // Question editor state
  const [editingQuestionId, setEditingQuestionId] = useState(null);
  const [qForm, setQForm] = useState(() => createEmptyQuestion('mcq'));
  const [qError, setQError] = useState('');
  const [savingQuestion, setSavingQuestion] = useState(false);
  const [reordering, setReordering] = useState(false);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadQuiz = useCallback(async () => {
    try {
      const detail = await fetchQuizDetail(quizId);
      setQuiz(detail);
      setSettingsForm({
        title: detail.title,
        subject: detail.subject,
        description: detail.description || '',
        duration_minutes: detail.duration_minutes,
        passing_marks: Number(detail.passing_marks),
        max_attempts: detail.max_attempts,
        start_time: toDatetimeLocal(detail.start_time),
        end_time: toDatetimeLocal(detail.end_time),
        randomize_questions: detail.randomize_questions,
        randomize_options: detail.randomize_options,
        negative_marking: detail.negative_marking,
        negative_mark_value: Number(detail.negative_mark_value),
        allow_back_navigation: detail.allow_back_navigation,
        auto_submit: detail.auto_submit,
        result_visible: detail.result_visible,
      });
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to load quiz builder.', 'error');
    } finally {
      setLoading(false);
    }
  }, [quizId, showToast]);

  useEffect(() => {
    loadQuiz();
  }, [loadQuiz]);

  const handleTypeSwitch = (newType) => {
    setQError('');
    setQForm((prev) => {
      if (newType === 'true_false') {
        return { ...prev, question_type: newType, options: defaultOptionsForType('true_false') };
      }
      let nextOpts = prev.options.map((o) => ({ ...o }));
      if (prev.question_type === 'true_false') {
        nextOpts = defaultOptionsForType(newType);
      } else if (newType === 'mcq') {
        // Ensure exactly one option stays marked correct
        const firstCorrectIdx = Math.max(
          0,
          nextOpts.findIndex((o) => o.is_correct)
        );
        nextOpts = nextOpts.map((o, i) => ({ ...o, is_correct: i === firstCorrectIdx }));
      }
      return { ...prev, question_type: newType, options: nextOpts };
    });
  };

  const handleToggleCorrect = (index) => {
    setQForm((prev) => {
      if (prev.question_type === 'multi_select') {
        return {
          ...prev,
          options: prev.options.map((o, i) => (i === index ? { ...o, is_correct: !o.is_correct } : o)),
        };
      }
      return {
        ...prev,
        options: prev.options.map((o, i) => ({ ...o, is_correct: i === index })),
      };
    });
  };

  const handleOptionTextChange = (index, value) => {
    setQForm((prev) => ({
      ...prev,
      options: prev.options.map((o, i) => (i === index ? { ...o, option_text: value } : o)),
    }));
  };

  const handleAddOption = () => {
    if (qForm.options.length >= 8) return;
    setQForm((prev) => ({
      ...prev,
      options: [...prev.options, { option_text: '', is_correct: false }],
    }));
  };

  const handleRemoveOption = (index) => {
    if (qForm.options.length <= 2) return;
    setQForm((prev) => {
      const updated = prev.options.filter((_, i) => i !== index);
      if (!updated.some((o) => o.is_correct)) {
        updated[0].is_correct = true;
      }
      return { ...prev, options: updated };
    });
  };

  const resetQuestionEditor = () => {
    setEditingQuestionId(null);
    setQForm(createEmptyQuestion('mcq'));
    setQError('');
  };

  const startEditQuestion = (question) => {
    setEditingQuestionId(question.id);
    setQError('');
    setQForm({
      question_type: question.question_type,
      statement: question.statement,
      marks: Number(question.marks),
      explanation: question.explanation || '',
      options: question.options.map((o) => ({
        option_text: o.option_text,
        is_correct: o.is_correct,
      })),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveQuestion = async (e) => {
    e.preventDefault();
    setQError('');

    const trimmedStatement = qForm.statement.trim();
    if (trimmedStatement.length < 3) {
      setQError('Question statement must be at least 3 characters.');
      return;
    }

    const cleanedOptions = qForm.options.map((o) => ({
      option_text: o.option_text.trim(),
      is_correct: Boolean(o.is_correct),
    }));

    if (cleanedOptions.some((o) => !o.option_text)) {
      setQError('Please fill in all answer option fields or remove empty options.');
      return;
    }

    const correctCount = cleanedOptions.filter((o) => o.is_correct).length;
    if ((qForm.question_type === 'mcq' || qForm.question_type === 'true_false') && correctCount !== 1) {
      setQError('Select exactly one correct answer.');
      return;
    }
    if (qForm.question_type === 'multi_select' && correctCount < 1) {
      setQError('Select at least one correct answer for Multiple Select.');
      return;
    }

    setSavingQuestion(true);
    try {
      const payload = {
        question_type: qForm.question_type,
        statement: trimmedStatement,
        marks: Number(qForm.marks) || 1,
        explanation: qForm.explanation.trim() || null,
        source: 'manual',
        options: cleanedOptions,
      };

      if (editingQuestionId) {
        await updateQuizQuestion(quizId, editingQuestionId, payload);
        showToast('Question updated and total marks recalculated.', 'success');
      } else {
        await addQuizQuestion(quizId, payload);
        showToast('Question added to quiz.', 'success');
      }
      resetQuestionEditor();
      await loadQuiz();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setQError(typeof detail === 'string' ? detail : 'Validation failed. Please check your question fields.');
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleDeleteQuestion = async (questionId) => {
    try {
      await deleteQuizQuestion(quizId, questionId);
      if (editingQuestionId === questionId) resetQuestionEditor();
      showToast('Question removed.', 'info');
      await loadQuiz();
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to delete question.', 'error');
    }
  };

  const handleMoveQuestion = async (index, direction) => {
    if (!quiz?.questions) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= quiz.questions.length) return;

    const ids = quiz.questions.map((q) => q.id);
    [ids[index], ids[targetIdx]] = [ids[targetIdx], ids[index]];

    setReordering(true);
    try {
      const updated = await reorderQuizQuestions(quizId, ids);
      setQuiz(updated);
      showToast('Question order updated.', 'success', 2000);
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to reorder questions.', 'error');
    } finally {
      setReordering(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!settingsForm) return;
    setSavingSettings(true);
    try {
      const payload = {
        title: settingsForm.title.trim(),
        subject: settingsForm.subject.trim(),
        description: settingsForm.description.trim() || null,
        duration_minutes: Number(settingsForm.duration_minutes) || 30,
        passing_marks: Number(settingsForm.passing_marks) || 0,
        max_attempts: Number(settingsForm.max_attempts) || 1,
        start_time: settingsForm.start_time ? new Date(settingsForm.start_time).toISOString() : null,
        end_time: settingsForm.end_time ? new Date(settingsForm.end_time).toISOString() : null,
        randomize_questions: settingsForm.randomize_questions,
        randomize_options: settingsForm.randomize_options,
        negative_marking: settingsForm.negative_marking,
        negative_mark_value: settingsForm.negative_marking
          ? Number(settingsForm.negative_mark_value) || 0
          : 0,
        allow_back_navigation: settingsForm.allow_back_navigation,
        auto_submit: settingsForm.auto_submit,
        result_visible: settingsForm.result_visible,
      };
      const updated = await updateQuiz(quizId, payload);
      setQuiz(updated);
      showToast('Quiz settings saved.', 'success');
    } catch (err) {
      showToast(err?.response?.data?.detail || 'Failed to save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  if (loading || !quiz) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-obsidian-600 dark:text-alabaster-300">
        <Loader2 className="h-5 w-5 animate-spin text-jade-600" />
        Loading Quiz Builder...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Studio Top Bar */}
      <div className="rounded-2xl border border-obsidian-700/70 bg-obsidian-900 p-6 text-alabaster-100 shadow-editorial">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <Link
              to="/admin/quizzes"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-jade-400 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Quiz Library
            </Link>
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <h2 className="break-words font-display text-xl font-extrabold text-white sm:text-2xl">{quiz.title}</h2>
              <span className="rounded-full bg-amberburn-500/20 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amberburn-400">
                {quiz.status}
              </span>
            </div>
            <p className="mt-1 text-xs text-alabaster-300/80">
              {quiz.subject} {quiz.description ? `• ${quiz.description}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-800 px-4 py-2 text-center">
              <p className="text-[10px] uppercase tracking-wider text-alabaster-300/70">Questions</p>
              <p className="tabular-timer text-lg font-extrabold text-white">{quiz.questions_count}</p>
            </div>
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-800 px-4 py-2 text-center">
              <p className="text-[10px] uppercase tracking-wider text-alabaster-300/70">Total Marks</p>
              <p className="tabular-timer text-lg font-extrabold text-jade-400">{Number(quiz.total_marks)}</p>
            </div>
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-800 px-4 py-2 text-center">
              <p className="text-[10px] uppercase tracking-wider text-alabaster-300/70">Duration</p>
              <p className="tabular-timer text-lg font-extrabold text-amberburn-400">{quiz.duration_minutes}m</p>
            </div>
          </div>
        </div>

        {/* Studio Mode Tabs */}
        <div className="no-scrollbar mt-5 flex flex-nowrap gap-2 overflow-x-auto border-t border-obsidian-800 pt-4 sm:flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('questions')}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'questions'
                ? 'bg-jade-600 text-white shadow-glowJade'
                : 'bg-obsidian-800 text-alabaster-300 hover:text-white'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            Manual Questions ({quiz.questions_count})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'settings'
                ? 'bg-jade-600 text-white shadow-glowJade'
                : 'bg-obsidian-800 text-alabaster-300 hover:text-white'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            Quiz Details &amp; Rules
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'import'
                ? 'bg-jade-600 text-white shadow-glowJade'
                : 'bg-obsidian-800 text-alabaster-300 hover:text-white'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel / CSV Import
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'ai'
                ? 'bg-amberburn-600 text-white shadow-glowAmber'
                : 'bg-obsidian-800 text-alabaster-300 hover:text-white'
            }`}
          >
            <BrainCircuit className="h-3.5 w-3.5" />
            AI Generator
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('publish')}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'publish'
                ? 'bg-jade-600 text-white shadow-glowJade'
                : 'bg-obsidian-800 text-alabaster-300 hover:text-white'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            Assign &amp; Publish
          </button>
        </div>
      </div>

      {/* TAB 1: Manual Questions Workspace */}
      {activeTab === 'questions' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Question Composer */}
          <section className="lg:col-span-5">
            <div className="sticky top-20 rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
              <div className="flex items-center justify-between border-b border-alabaster-200 pb-3.5 dark:border-obsidian-800">
                <div>
                  <h3 className="font-display text-base font-extrabold text-obsidian-900 dark:text-white">
                    {editingQuestionId ? 'Edit Question' : 'Add New Question'}
                  </h3>
                  <p className="text-xs text-obsidian-600 dark:text-alabaster-300/75">
                    Supports MCQ, True/False, and Multiple Select
                  </p>
                </div>
                {editingQuestionId && (
                  <button
                    type="button"
                    onClick={resetQuestionEditor}
                    className="inline-flex items-center gap-1 rounded-lg border border-alabaster-300 px-2.5 py-1 text-xs font-semibold text-obsidian-700 hover:bg-alabaster-100 dark:border-obsidian-700 dark:text-alabaster-300"
                  >
                    <X className="h-3.5 w-3.5" /> Cancel
                  </button>
                )}
              </div>

              {qError && (
                <div className="mt-4 rounded-xl border border-crimson-500/40 bg-crimson-50 px-3.5 py-2.5 text-xs font-medium text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
                  {qError}
                </div>
              )}

              <form onSubmit={handleSaveQuestion} className="mt-4 space-y-4">
                {/* Question Type Switcher */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                    Question Type
                  </label>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
                    {Object.entries(TYPE_META).map(([key, meta]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleTypeSwitch(key)}
                        className={`rounded-lg py-2 text-xs font-semibold transition ${
                          qForm.question_type === key
                            ? 'bg-obsidian-900 text-white dark:bg-jade-700'
                            : 'text-obsidian-700 hover:text-obsidian-900 dark:text-alabaster-300'
                        }`}
                      >
                        {meta.short}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Statement */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                    Question Statement *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={qForm.statement}
                    onChange={(e) => setQForm({ ...qForm, statement: e.target.value })}
                    placeholder="Write the clear question prompt here..."
                    className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                  />
                </div>

                {/* Options */}
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                      Answer Options ({qForm.question_type === 'multi_select' ? 'Check all correct' : 'Select 1 correct'})
                    </label>
                    {qForm.question_type !== 'true_false' && qForm.options.length < 8 && (
                      <button
                        type="button"
                        onClick={handleAddOption}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-jade-700 hover:underline dark:text-jade-400"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Option
                      </button>
                    )}
                  </div>

                  <div className="mt-2 space-y-2">
                    {qForm.options.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleCorrect(idx)}
                          title="Mark as correct answer"
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
                            opt.is_correct
                              ? 'border-jade-600 bg-jade-600 text-white'
                              : 'border-alabaster-300 bg-alabaster-50 text-obsidian-600 hover:border-jade-500 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-300'
                          }`}
                        >
                          {qForm.question_type === 'multi_select' ? (
                            opt.is_correct ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />
                          ) : opt.is_correct ? (
                            <Check className="h-4 w-4" />
                          ) : (
                            <CircleDot className="h-4 w-4 opacity-40" />
                          )}
                        </button>
                        <input
                          type="text"
                          required
                          readOnly={qForm.question_type === 'true_false'}
                          value={opt.option_text}
                          onChange={(e) => handleOptionTextChange(idx, e.target.value)}
                          placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                          className={`flex-1 rounded-xl border px-3 py-2 text-sm outline-none transition ${
                            opt.is_correct
                              ? 'border-jade-500/60 bg-jade-50/60 dark:border-jade-500/50 dark:bg-jade-500/10 dark:text-white'
                              : 'border-alabaster-300 bg-alabaster-50 focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white'
                          }`}
                        />
                        {qForm.question_type !== 'true_false' && qForm.options.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveOption(idx)}
                            aria-label="Remove option"
                            className="rounded-lg p-2 text-obsidian-600 hover:bg-crimson-50 hover:text-crimson-600 dark:text-alabaster-300 dark:hover:bg-crimson-500/15"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Marks & Optional Explanation */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                      Marks *
                    </label>
                    <input
                      type="number"
                      min="0.5"
                      step="0.5"
                      required
                      value={qForm.marks}
                      onChange={(e) => setQForm({ ...qForm, marks: e.target.value })}
                      className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3 py-2 text-sm outline-none focus:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                      Explanation (Optional)
                    </label>
                    <input
                      type="text"
                      value={qForm.explanation}
                      onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })}
                      placeholder="Shown when results are reviewed..."
                      className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3 py-2 text-sm outline-none focus:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingQuestion}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-jade-700 px-5 py-2.5 text-sm font-semibold text-white shadow-editorial transition hover:bg-jade-800 disabled:opacity-60"
                >
                  {savingQuestion ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : editingQuestionId ? (
                    <Save className="h-4 w-4" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  {editingQuestionId ? 'Update Question' : 'Add Question to Quiz'}
                </button>
              </form>
            </div>
          </section>

          {/* Right Column: Ordered Question List */}
          <section className="space-y-4 lg:col-span-7">
            {quiz.questions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-alabaster-300 bg-white py-16 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
                <HelpCircle className="mx-auto h-10 w-10 text-amberburn-600/60" />
                <p className="mt-3 font-display text-base font-bold text-obsidian-900 dark:text-white">
                  No questions added yet
                </p>
                <p className="mt-1 text-xs text-obsidian-600 dark:text-alabaster-300/75">
                  Use the composer on the left to add your first MCQ, True/False, or Multiple Select question.
                </p>
              </div>
            ) : (
              quiz.questions.map((question, idx) => (
                <article
                  key={question.id}
                  className={`rounded-2xl border bg-white p-5 shadow-sm transition dark:bg-obsidian-900 ${
                    editingQuestionId === question.id
                      ? 'border-amberburn-500 ring-2 ring-amberburn-500/20'
                      : 'border-alabaster-300 dark:border-obsidian-800'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-timer flex h-7 w-7 items-center justify-center rounded-lg bg-obsidian-900 text-xs font-bold text-jade-400 dark:bg-obsidian-800">
                        {idx + 1}
                      </span>
                      <span className="rounded-md bg-jade-100 px-2 py-0.5 text-[11px] font-bold text-jade-800 dark:bg-jade-500/20 dark:text-jade-400">
                        {TYPE_META[question.question_type]?.short || question.question_type}
                      </span>
                      <span className="tabular-timer rounded-md bg-amberburn-100 px-2 py-0.5 text-[11px] font-bold text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400">
                        {Number(question.marks)} {Number(question.marks) === 1 ? 'mark' : 'marks'}
                      </span>
                      <span className="rounded-md bg-alabaster-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-300">
                        {question.source}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0 || reordering}
                        onClick={() => handleMoveQuestion(idx, -1)}
                        title="Move Up"
                        className="rounded-lg border border-alabaster-300 p-1.5 text-obsidian-700 hover:border-jade-600 disabled:opacity-35 dark:border-obsidian-700 dark:text-alabaster-300"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === quiz.questions.length - 1 || reordering}
                        onClick={() => handleMoveQuestion(idx, 1)}
                        title="Move Down"
                        className="rounded-lg border border-alabaster-300 p-1.5 text-obsidian-700 hover:border-jade-600 disabled:opacity-35 dark:border-obsidian-700 dark:text-alabaster-300"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditQuestion(question)}
                        title="Edit Question"
                        className="rounded-lg border border-alabaster-300 p-1.5 text-amberburn-600 hover:border-amberburn-500 dark:border-obsidian-700"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteQuestion(question.id)}
                        title="Delete Question"
                        className="rounded-lg border border-alabaster-300 p-1.5 text-crimson-600 hover:border-crimson-500 hover:bg-crimson-50 dark:border-obsidian-700 dark:hover:bg-crimson-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 text-sm font-semibold leading-relaxed text-obsidian-900 dark:text-white">
                    {question.statement}
                  </p>

                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {question.options.map((opt, optIdx) => (
                      <div
                        key={opt.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                          opt.is_correct
                            ? 'border-jade-500/50 bg-jade-50 text-jade-800 dark:bg-jade-500/15 dark:text-jade-400'
                            : 'border-alabaster-200 bg-alabaster-50 text-obsidian-700 dark:border-obsidian-800 dark:bg-obsidian-800/50 dark:text-alabaster-300'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="tabular-timer font-bold opacity-70">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <span>{opt.option_text}</span>
                        </span>
                        {opt.is_correct && <CheckCircle2 className="h-4 w-4 shrink-0 text-jade-600 dark:text-jade-400" />}
                      </div>
                    ))}
                  </div>

                  {question.explanation && (
                    <p className="mt-3 rounded-xl bg-alabaster-100 px-3.5 py-2 text-xs text-obsidian-700 dark:bg-obsidian-800/70 dark:text-alabaster-300">
                      <strong className="text-obsidian-900 dark:text-white">Explanation:</strong> {question.explanation}
                    </p>
                  )}
                </article>
              ))
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Excel / CSV Bulk Import */}
      {activeTab === 'import' && (
        <ExcelImportPanel
          quizId={quizId}
          onCommitted={async () => {
            await loadQuiz();
            setActiveTab('questions');
          }}
        />
      )}

      {/* TAB 3: AI Quiz Generator (Gemini + Mandatory Review Gate) */}
      {activeTab === 'ai' && (
        <AIGeneratorPanel
          quizId={quizId}
          defaultSubject={quiz.subject}
          onApproved={async () => {
            await loadQuiz();
            setActiveTab('questions');
          }}
        />
      )}

      {/* TAB 4: Assign, Security Rules & Publish */}
      {activeTab === 'publish' && (
        <QuizPublishPanel quiz={quiz} onUpdated={loadQuiz} />
      )}

      {/* TAB 5: Quiz Settings & Metadata */}
      {activeTab === 'settings' && settingsForm && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900 space-y-5 max-w-4xl"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Quiz Title *
              </label>
              <input
                type="text"
                required
                value={settingsForm.title}
                onChange={(e) => setSettingsForm({ ...settingsForm, title: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Subject *
              </label>
              <input
                type="text"
                required
                value={settingsForm.subject}
                onChange={(e) => setSettingsForm({ ...settingsForm, subject: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
              Description
            </label>
            <textarea
              rows={2}
              value={settingsForm.description}
              onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Duration (Minutes)
              </label>
              <input
                type="number"
                min={1}
                value={settingsForm.duration_minutes}
                onChange={(e) => setSettingsForm({ ...settingsForm, duration_minutes: e.target.value })}
                className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Passing Marks (Total: {Number(quiz.total_marks)})
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={settingsForm.passing_marks}
                onChange={(e) => setSettingsForm({ ...settingsForm, passing_marks: e.target.value })}
                className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Max Attempts
              </label>
              <input
                type="number"
                min={1}
                value={settingsForm.max_attempts}
                onChange={(e) => setSettingsForm({ ...settingsForm, max_attempts: e.target.value })}
                className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Start Date &amp; Time (Optional)
              </label>
              <input
                type="datetime-local"
                value={settingsForm.start_time}
                onChange={(e) => setSettingsForm({ ...settingsForm, start_time: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                End Date &amp; Time (Optional)
              </label>
              <input
                type="datetime-local"
                value={settingsForm.end_time}
                onChange={(e) => setSettingsForm({ ...settingsForm, end_time: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-alabaster-200 bg-alabaster-50 p-4 sm:grid-cols-3 dark:border-obsidian-800 dark:bg-obsidian-800/50">
            {[
              ['randomize_questions', 'Randomize Questions'],
              ['randomize_options', 'Randomize Options'],
              ['allow_back_navigation', 'Allow Back Navigation'],
              ['auto_submit', 'Auto-Submit on Timeout'],
              ['negative_marking', 'Negative Marking'],
              ['result_visible', 'Results Visible to Students'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm[key]}
                  onChange={(e) => setSettingsForm({ ...settingsForm, [key]: e.target.checked })}
                  className="h-4 w-4 accent-jade-700"
                />
                {label}
              </label>
            ))}
          </div>

          {settingsForm.negative_marking && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Negative Mark Deduction per Incorrect Answer
              </label>
              <input
                type="number"
                min={0}
                step="0.25"
                value={settingsForm.negative_mark_value}
                onChange={(e) => setSettingsForm({ ...settingsForm, negative_mark_value: e.target.value })}
                className="tabular-timer mt-1.5 w-44 rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-xl bg-jade-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-jade-800 disabled:opacity-60"
            >
              {savingSettings ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Settings
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
