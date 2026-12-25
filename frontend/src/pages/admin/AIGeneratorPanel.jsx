import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  BrainCircuit,
  Check,
  CheckCircle2,
  CheckSquare,
  CircleDot,
  Loader2,
  Plus,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { commitAIQuestions, fetchAIStatus, generateAIQuizPreview } from '../../api/ai';
import { useToast } from '../../context/ToastContext';

const DIFFICULTIES = [
  { value: 'easy', label: 'Easy', hint: 'Core concepts' },
  { value: 'medium', label: 'Medium', hint: 'Applied logic' },
  { value: 'hard', label: 'Hard', hint: 'Deep analysis' },
];

const QUESTION_TYPES = [
  { value: 'mcq', label: 'MCQ' },
  { value: 'true_false', label: 'True / False' },
  { value: 'multi_select', label: 'Multi-Select' },
];

export default function AIGeneratorPanel({ quizId, defaultSubject = '', onApproved }) {
  const { showToast } = useToast();

  const [aiStatus, setAiStatus] = useState(null);
  const [form, setForm] = useState({
    subject: defaultSubject || '',
    topic: '',
    num_questions: 5,
    difficulty: 'medium',
    question_type: 'mcq',
    marks_per_question: 1,
    topic_description: '',
    study_material: '',
  });

  const [generating, setGenerating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [genError, setGenError] = useState('');
  const [previewMeta, setPreviewMeta] = useState(null);
  const [draftQuestions, setDraftQuestions] = useState([]);

  useEffect(() => {
    fetchAIStatus()
      .then((res) => setAiStatus(res))
      .catch(() => setAiStatus(null));
  }, []);

  useEffect(() => {
    if (defaultSubject && !form.subject) {
      setForm((prev) => ({ ...prev, subject: defaultSubject }));
    }
  }, [defaultSubject, form.subject]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setGenError('');
    if (!form.subject.trim() || !form.topic.trim()) {
      setGenError('Subject and topic are required.');
      return;
    }

    setGenerating(true);
    try {
      const res = await generateAIQuizPreview({
        subject: form.subject.trim(),
        topic: form.topic.trim(),
        num_questions: Number(form.num_questions) || 5,
        difficulty: form.difficulty,
        question_type: form.question_type,
        marks_per_question: Number(form.marks_per_question) || 1,
        topic_description: form.topic_description.trim() || null,
        study_material: form.study_material.trim() || null,
      });
      setPreviewMeta({
        model_used: res.model_used,
        topic: res.topic,
        difficulty: res.difficulty,
        generated_count: res.generated_count,
        dropped_invalid_count: res.dropped_invalid_count,
        review_notice: res.review_notice,
      });
      setDraftQuestions(
        (res.questions || []).map((q, idx) => ({
          ...q,
          localId: `ai-${Date.now()}-${idx}`,
          marks: Number(q.marks),
          explanation: q.explanation || '',
        }))
      );
      showToast(
        `Generated ${res.generated_count} question(s) for review. Edit & approve below to save.`,
        'success'
      );
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setGenError(typeof detail === 'string' ? detail : 'AI generation failed. Please check backend logs.');
    } finally {
      setGenerating(false);
    }
  };

  const updateField = (localId, field, value) => {
    setDraftQuestions((prev) =>
      prev.map((q) => (q.localId === localId ? { ...q, [field]: value } : q))
    );
  };

  const updateOptionText = (localId, optIdx, text) => {
    setDraftQuestions((prev) =>
      prev.map((q) =>
        q.localId === localId
          ? {
              ...q,
              options: q.options.map((opt, idx) =>
                idx === optIdx ? { ...opt, option_text: text } : opt
              ),
            }
          : q
      )
    );
  };

  const toggleCorrect = (localId, optIdx) => {
    setDraftQuestions((prev) =>
      prev.map((q) => {
        if (q.localId !== localId) return q;
        if (q.question_type === 'multi_select') {
          return {
            ...q,
            options: q.options.map((opt, idx) =>
              idx === optIdx ? { ...opt, is_correct: !opt.is_correct } : opt
            ),
          };
        }
        return {
          ...q,
          options: q.options.map((opt, idx) => ({ ...opt, is_correct: idx === optIdx })),
        };
      })
    );
  };

  const addOption = (localId) => {
    setDraftQuestions((prev) =>
      prev.map((q) =>
        q.localId === localId && q.options.length < 8
          ? { ...q, options: [...q.options, { option_text: '', is_correct: false }] }
          : q
      )
    );
  };

  const removeQuestion = (localId) => {
    setDraftQuestions((prev) => prev.filter((q) => q.localId !== localId));
  };

  const handleApproveAndSave = async () => {
    if (draftQuestions.length === 0) return;

    for (let i = 0; i < draftQuestions.length; i += 1) {
      const q = draftQuestions[i];
      if (!q.statement.trim() || q.statement.trim().length < 3) {
        showToast(`AI Question #${i + 1}: Statement must be at least 3 characters.`, 'error');
        return;
      }
      if (q.options.some((o) => !o.option_text.trim())) {
        showToast(`AI Question #${i + 1}: Fill in all non-empty answer options.`, 'error');
        return;
      }
      const correctCount = q.options.filter((o) => o.is_correct).length;
      if ((q.question_type === 'mcq' || q.question_type === 'true_false') && correctCount !== 1) {
        showToast(`AI Question #${i + 1}: Select exactly 1 correct answer.`, 'error');
        return;
      }
      if (q.question_type === 'multi_select' && correctCount < 1) {
        showToast(`AI Question #${i + 1}: Select at least 1 correct answer.`, 'error');
        return;
      }
    }

    setCommitting(true);
    try {
      const payload = draftQuestions.map((q) => ({
        question_type: q.question_type,
        statement: q.statement.trim(),
        marks: Number(q.marks) || 1,
        explanation: q.explanation.trim() || null,
        source: 'ai',
        options: q.options.map((o) => ({
          option_text: o.option_text.trim(),
          is_correct: Boolean(o.is_correct),
        })),
      }));
      const res = await commitAIQuestions(quizId, payload);
      showToast(`Approved and saved ${res.imported_count} AI-generated question(s) into this draft quiz.`, 'success');
      setPreviewMeta(null);
      setDraftQuestions([]);
      if (onApproved) await onApproved();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      showToast(typeof detail === 'string' ? detail : 'Failed to save AI questions.', 'error');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* AI Configuration Banner + Generator Form */}
      <div className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
        <div className="flex flex-col gap-3 border-b border-alabaster-200 pb-4 dark:border-obsidian-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-amberburn-500 to-amberburn-700 text-white shadow-glowAmber">
              <BrainCircuit className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-display text-lg font-extrabold text-obsidian-900 dark:text-white">
                AI-Assisted Quiz Studio
              </h3>
              <p className="text-xs text-obsidian-600 dark:text-alabaster-300">
                Powered by Google Gemini Structured Outputs • Mandatory Admin Review Before Saving
              </p>
            </div>
          </div>

          {aiStatus && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                aiStatus.configured
                  ? 'bg-jade-100 text-jade-800 dark:bg-jade-500/20 dark:text-jade-400'
                  : 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  aiStatus.configured ? 'bg-jade-500 animate-pulse' : 'bg-amberburn-500'
                }`}
              />
              {aiStatus.configured
                ? `${aiStatus.provider} (${aiStatus.model}) Ready`
                : `Set GEMINI_API_KEY in backend/.env`}
            </span>
          )}
        </div>

        <form onSubmit={handleGenerate} className="mt-5 space-y-5">
          {genError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-crimson-500/40 bg-crimson-50 px-4 py-3 text-xs font-medium text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{genError}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Subject *
              </label>
              <input
                type="text"
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="e.g. Database Systems"
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-amberburn-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Topic *
              </label>
              <input
                type="text"
                required
                value={form.topic}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
                placeholder="e.g. ACID Transactions, Indexing & B-Trees"
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-amberburn-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Difficulty Selector */}
            <div className="lg:col-span-5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Difficulty Level
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setForm({ ...form, difficulty: d.value })}
                    className={`rounded-lg py-2 text-center transition ${
                      form.difficulty === d.value
                        ? 'bg-obsidian-900 text-white dark:bg-amberburn-600'
                        : 'text-obsidian-700 hover:text-obsidian-900 dark:text-alabaster-300'
                    }`}
                  >
                    <p className="text-xs font-bold">{d.label}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Question Type Selector */}
            <div className="lg:col-span-4">
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Question Type
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-alabaster-200/80 p-1 dark:bg-obsidian-800">
                {QUESTION_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setForm({ ...form, question_type: t.value })}
                    className={`rounded-lg py-2 text-xs font-semibold transition ${
                      form.question_type === t.value
                        ? 'bg-jade-700 text-white'
                        : 'text-obsidian-700 hover:text-obsidian-900 dark:text-alabaster-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Count & Marks */}
            <div className="grid grid-cols-2 gap-2.5 lg:col-span-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                  Count (1–25)
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={form.num_questions}
                  onChange={(e) => setForm({ ...form, num_questions: e.target.value })}
                  className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3 py-2 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                  Marks / Q
                </label>
                <input
                  type="number"
                  min={0.5}
                  step="0.5"
                  value={form.marks_per_question}
                  onChange={(e) => setForm({ ...form, marks_per_question: e.target.value })}
                  className="tabular-timer mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3 py-2 text-sm dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Optional Topic Description / Scope
              </label>
              <textarea
                rows={3}
                value={form.topic_description}
                onChange={(e) => setForm({ ...form, topic_description: e.target.value })}
                placeholder="e.g. Focus on isolation levels (Read Committed vs Serializable) and deadlock detection..."
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-amberburn-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
                Optional Study Material / Lecture Notes
              </label>
              <textarea
                rows={3}
                value={form.study_material}
                onChange={(e) => setForm({ ...form, study_material: e.target.value })}
                placeholder="Paste textbook paragraphs or lecture notes to ground AI questions directly in your syllabus..."
                className="mt-1.5 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2.5 text-sm outline-none focus:border-amberburn-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-alabaster-200 pt-4 dark:border-obsidian-800">
            <p className="flex items-center gap-1.5 text-xs text-obsidian-600 dark:text-alabaster-300/80">
              <ShieldAlert className="h-4 w-4 text-amberburn-600 dark:text-amberburn-400" />
              API keys remain strictly on the backend. Generated questions always require Admin review.
            </p>
            <button
              type="submit"
              disabled={generating}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amberburn-600 to-amberburn-700 px-6 py-2.5 text-sm font-bold text-white shadow-glowAmber transition hover:brightness-110 disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating with Gemini...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Quiz Preview
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Mandatory Human Review Gate Banner & Editable Preview */}
      {previewMeta && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-4"
        >
          <div className="flex flex-col gap-4 rounded-2xl border border-amberburn-500/40 bg-obsidian-900 p-5 text-alabaster-100 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amberburn-500/20 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amberburn-400">
                Review Gate Required • {previewMeta.model_used}
              </span>
              <p className="mt-2 text-sm font-bold text-white">
                {draftQuestions.length} AI Question(s) Ready for Review ({previewMeta.topic} • {previewMeta.difficulty})
              </p>
              <p className="mt-0.5 text-xs text-alabaster-300/80">
                {previewMeta.review_notice}
                {previewMeta.dropped_invalid_count > 0 &&
                  ` (${previewMeta.dropped_invalid_count} malformed item(s) were filtered out automatically.)`}
              </p>
            </div>

            <button
              type="button"
              disabled={committing || draftQuestions.length === 0}
              onClick={handleApproveAndSave}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-jade-600 px-5 py-2.5 text-xs font-bold text-white shadow-glowJade transition hover:bg-jade-500 disabled:opacity-50"
            >
              {committing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Approve &amp; Save {draftQuestions.length} Question(s)
            </button>
          </div>

          {draftQuestions.map((q, idx) => (
            <article
              key={q.localId}
              className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="tabular-timer rounded-lg bg-amberburn-100 px-2.5 py-1 text-xs font-bold text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400">
                    AI #{idx + 1}
                  </span>
                  <span className="rounded-md bg-alabaster-200 px-2 py-0.5 text-[11px] font-bold uppercase dark:bg-obsidian-800">
                    {q.question_type.replace('_', ' ')}
                  </span>
                  <div className="flex items-center gap-1 text-xs">
                    <span className="font-semibold text-obsidian-600 dark:text-alabaster-300">Marks:</span>
                    <input
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={q.marks}
                      onChange={(e) => updateField(q.localId, 'marks', e.target.value)}
                      className="tabular-timer w-16 rounded-lg border border-alabaster-300 bg-alabaster-50 px-2 py-1 text-xs font-bold dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => removeQuestion(q.localId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-alabaster-300 px-2.5 py-1 text-xs font-semibold text-crimson-600 hover:bg-crimson-50 dark:border-obsidian-700 dark:hover:bg-crimson-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Discard
                </button>
              </div>

              <textarea
                rows={2}
                value={q.statement}
                onChange={(e) => updateField(q.localId, 'statement', e.target.value)}
                className="mt-3 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2 text-sm font-medium outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {q.options.map((opt, optIdx) => (
                  <div key={optIdx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleCorrect(q.localId, optIdx)}
                      title="Toggle correct answer"
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ${
                        opt.is_correct
                          ? 'border-jade-600 bg-jade-600 text-white'
                          : 'border-alabaster-300 bg-alabaster-50 text-obsidian-600 dark:border-obsidian-700 dark:bg-obsidian-800'
                      }`}
                    >
                      {q.question_type === 'multi_select' ? (
                        opt.is_correct ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />
                      ) : opt.is_correct ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <CircleDot className="h-3.5 w-3.5 opacity-40" />
                      )}
                    </button>
                    <input
                      type="text"
                      value={opt.option_text}
                      onChange={(e) => updateOptionText(q.localId, optIdx, e.target.value)}
                      className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium outline-none ${
                        opt.is_correct
                          ? 'border-jade-500/60 bg-jade-50/70 dark:bg-jade-500/10 dark:text-white'
                          : 'border-alabaster-300 bg-alabaster-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white'
                      }`}
                    />
                  </div>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={q.explanation}
                  onChange={(e) => updateField(q.localId, 'explanation', e.target.value)}
                  placeholder="Optional explanation..."
                  className="flex-1 rounded-lg border border-alabaster-200 bg-alabaster-50 px-3 py-1.5 text-xs outline-none focus:border-jade-600 dark:border-obsidian-800 dark:bg-obsidian-800/60 dark:text-alabaster-200"
                />
                {q.question_type !== 'true_false' && q.options.length < 8 && (
                  <button
                    type="button"
                    onClick={() => addOption(q.localId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-jade-700 hover:underline dark:text-jade-400"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Option
                  </button>
                )}
              </div>
            </article>
          ))}
        </motion.div>
      )}
    </div>
  );
}
