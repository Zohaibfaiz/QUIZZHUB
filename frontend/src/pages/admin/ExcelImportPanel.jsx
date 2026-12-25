import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CheckSquare,
  CircleDot,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Square,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  commitImportedQuestions,
  downloadImportTemplate,
  previewImportFile,
} from '../../api/imports';
import { useToast } from '../../context/ToastContext';

const TYPE_OPTIONS = [
  { value: 'mcq', label: 'MCQ' },
  { value: 'true_false', label: 'True / False' },
  { value: 'multi_select', label: 'Multi-Select' },
];

export default function ExcelImportPanel({ quizId, onCommitted }) {
  const { showToast } = useToast();
  const fileInputRef = useRef(null);

  const [downloading, setDownloading] = useState('');
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [previewMeta, setPreviewMeta] = useState(null);
  const [editableQuestions, setEditableQuestions] = useState([]);
  const [rowErrors, setRowErrors] = useState([]);
  const [uploadError, setUploadError] = useState('');

  const handleDownloadTemplate = async (format) => {
    setDownloading(format);
    try {
      await downloadImportTemplate(format);
      showToast(`Downloaded sample .${format} template.`, 'success');
    } catch (err) {
      showToast(err?.response?.data?.detail || `Failed to download .${format} template.`, 'error');
    } finally {
      setDownloading('');
    }
  };

  const processFile = async (file) => {
    if (!file) return;
    setUploadError('');
    setUploading(true);
    try {
      const res = await previewImportFile(file);
      setPreviewMeta({
        filename: res.filename,
        file_format: res.file_format,
        total_rows: res.total_rows,
        valid_count: res.valid_count,
        invalid_count: res.invalid_count,
      });
      setEditableQuestions(
        (res.valid_questions || []).map((q, idx) => ({
          ...q,
          localId: `${q.row_number}-${idx}`,
          marks: Number(q.marks),
          explanation: q.explanation || '',
        }))
      );
      setRowErrors(res.errors || []);
      if (res.invalid_count > 0) {
        showToast(
          `Parsed ${res.valid_count} valid question(s) and flagged ${res.invalid_count} invalid row(s).`,
          'warning'
        );
      } else {
        showToast(`All ${res.valid_count} question(s) passed validation! Review and save below.`, 'success');
      }
    } catch (err) {
      setPreviewMeta(null);
      setEditableQuestions([]);
      setRowErrors([]);
      const detail = err?.response?.data?.detail;
      setUploadError(typeof detail === 'string' ? detail : 'Failed to parse uploaded spreadsheet.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateQuestionField = (localId, field, value) => {
    setEditableQuestions((prev) =>
      prev.map((q) => (q.localId === localId ? { ...q, [field]: value } : q))
    );
  };

  const updateOptionText = (localId, optIdx, text) => {
    setEditableQuestions((prev) =>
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

  const toggleOptionCorrect = (localId, optIdx) => {
    setEditableQuestions((prev) =>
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

  const addOptionToPreview = (localId) => {
    setEditableQuestions((prev) =>
      prev.map((q) =>
        q.localId === localId && q.options.length < 8
          ? { ...q, options: [...q.options, { option_text: '', is_correct: false }] }
          : q
      )
    );
  };

  const removePreviewQuestion = (localId) => {
    setEditableQuestions((prev) => prev.filter((q) => q.localId !== localId));
  };

  const handleCommitImport = async () => {
    if (editableQuestions.length === 0) return;

    // Client-side pre-check before hitting backend
    for (let i = 0; i < editableQuestions.length; i += 1) {
      const q = editableQuestions[i];
      if (!q.statement.trim() || q.statement.trim().length < 3) {
        showToast(`Preview Question #${i + 1}: Statement must be at least 3 characters.`, 'error');
        return;
      }
      if (q.options.some((o) => !o.option_text.trim())) {
        showToast(`Preview Question #${i + 1}: Remove or fill empty option fields.`, 'error');
        return;
      }
      const correctCnt = q.options.filter((o) => o.is_correct).length;
      if ((q.question_type === 'mcq' || q.question_type === 'true_false') && correctCnt !== 1) {
        showToast(`Preview Question #${i + 1}: Select exactly 1 correct answer.`, 'error');
        return;
      }
      if (q.question_type === 'multi_select' && correctCnt < 1) {
        showToast(`Preview Question #${i + 1}: Select at least 1 correct answer.`, 'error');
        return;
      }
    }

    setCommitting(true);
    try {
      const payload = editableQuestions.map((q) => ({
        question_type: q.question_type,
        statement: q.statement.trim(),
        marks: Number(q.marks) || 1,
        explanation: q.explanation.trim() || null,
        source: 'import',
        options: q.options.map((o) => ({
          option_text: o.option_text.trim(),
          is_correct: Boolean(o.is_correct),
        })),
      }));

      const res = await commitImportedQuestions(quizId, payload);
      showToast(res.message, 'success');
      setPreviewMeta(null);
      setEditableQuestions([]);
      setRowErrors([]);
      if (onCommitted) await onCommitted();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      showToast(
        typeof detail === 'string' ? detail : 'Failed to save imported questions. Check validation rules.',
        'error'
      );
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Step 1: Template Download & Upload Card */}
      <div className="rounded-2xl border border-alabaster-300 bg-white p-6 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="font-display text-lg font-extrabold text-obsidian-900 dark:text-white">
              Excel / CSV Bulk Question Import
            </h3>
            <p className="mt-1 text-xs text-obsidian-600 dark:text-alabaster-300">
              Download the official template, fill your MCQ / True-False / Multi-Select rows, upload for validation,
              review &amp; edit, then save to this quiz. Invalid rows are never imported silently.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={Boolean(downloading)}
              onClick={() => handleDownloadTemplate('xlsx')}
              className="inline-flex items-center gap-2 rounded-xl border border-jade-600/40 bg-jade-50 px-4 py-2 text-xs font-semibold text-jade-800 transition hover:bg-jade-100 dark:bg-jade-500/15 dark:text-jade-400"
            >
              {downloading === 'xlsx' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Excel Template (.xlsx)
            </button>
            <button
              type="button"
              disabled={Boolean(downloading)}
              onClick={() => handleDownloadTemplate('csv')}
              className="inline-flex items-center gap-2 rounded-xl border border-alabaster-300 bg-alabaster-50 px-4 py-2 text-xs font-semibold text-obsidian-800 transition hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200"
            >
              {downloading === 'csv' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              CSV Template (.csv)
            </button>
          </div>
        </div>

        {/* Drag & Drop Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) processFile(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
            dragActive
              ? 'border-jade-500 bg-jade-50/70 dark:bg-jade-500/10'
              : 'border-alabaster-300 bg-alabaster-50 hover:border-jade-600/60 dark:border-obsidian-700 dark:bg-obsidian-800/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv"
            className="hidden"
            onChange={(e) => processFile(e.target.files?.[0])}
          />
          {uploading ? (
            <div className="flex flex-col items-center">
              <Loader2 className="h-9 w-9 animate-spin text-jade-600" />
              <p className="mt-3 text-sm font-semibold">Validating columns, options &amp; answer keys...</p>
            </div>
          ) : (
            <>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-obsidian-900 text-jade-400">
                <UploadCloud className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-bold text-obsidian-900 dark:text-white">
                Click to choose or drag &amp; drop an Excel (.xlsx) or CSV (.csv) file
              </p>
              <p className="mt-1 text-xs text-obsidian-600 dark:text-alabaster-300/75">
                Required columns: <code className="font-mono">question_type, statement, option_a, option_b, correct_answer</code> (max 5 MB)
              </p>
            </>
          )}
        </div>

        {uploadError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-crimson-500/40 bg-crimson-50 px-4 py-3 text-xs font-medium text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}
      </div>

      {/* Validation Summary Banner */}
      {previewMeta && (
        <div className="flex flex-col gap-4 rounded-2xl border border-obsidian-700/60 bg-obsidian-900 p-5 text-alabaster-100 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="h-7 w-7 text-jade-400" />
            <div>
              <p className="text-sm font-bold text-white">{previewMeta.filename}</p>
              <p className="text-xs text-alabaster-300/80">
                Total rows: <strong className="tabular-timer text-white">{previewMeta.total_rows}</strong> •
                Valid ready to import:{' '}
                <strong className="tabular-timer text-jade-400">{editableQuestions.length}</strong> •
                Flagged invalid rows:{' '}
                <strong className="tabular-timer text-crimson-500">{previewMeta.invalid_count}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={committing || editableQuestions.length === 0}
            onClick={handleCommitImport}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-jade-600 px-5 py-2.5 text-xs font-bold text-white shadow-glowJade transition hover:bg-jade-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {committing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Save {editableQuestions.length} Validated Question(s) to Quiz
          </button>
        </div>
      )}

      {/* Validation Errors Report */}
      {rowErrors.length > 0 && (
        <div className="rounded-2xl border border-crimson-500/40 bg-white p-5 shadow-sm dark:border-crimson-500/30 dark:bg-obsidian-900">
          <div className="flex items-center gap-2 text-crimson-600 dark:text-crimson-500">
            <AlertTriangle className="h-5 w-5" />
            <h4 className="font-display text-sm font-extrabold">
              Validation Errors Detected ({rowErrors.length}) — Skipped Rows Will Not Be Imported
            </h4>
          </div>
          <div className="mt-3 overflow-x-auto rounded-xl border border-alabaster-200 dark:border-obsidian-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-crimson-50/70 font-bold uppercase text-crimson-700 dark:bg-crimson-500/10 dark:text-crimson-500">
                <tr>
                  <th className="px-4 py-2.5">Row #</th>
                  <th className="px-3 py-2.5">Field</th>
                  <th className="px-3 py-2.5">Question Preview</th>
                  <th className="px-4 py-2.5">Error Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-alabaster-200 dark:divide-obsidian-800">
                {rowErrors.map((err, idx) => (
                  <tr key={`${err.row_number}-${err.field}-${idx}`}>
                    <td className="tabular-timer px-4 py-2.5 font-bold text-crimson-600">Row {err.row_number}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">{err.field}</td>
                    <td className="max-w-xs truncate px-3 py-2.5 text-obsidian-600 dark:text-alabaster-300">
                      {err.raw_statement || '—'}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-obsidian-900 dark:text-alabaster-100">
                      {err.message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Editable Preview Questions */}
      {editableQuestions.length > 0 && (
        <div className="space-y-4">
          <h4 className="font-display text-sm font-extrabold uppercase tracking-wider text-obsidian-700 dark:text-alabaster-300">
            Editable Import Preview ({editableQuestions.length} Questions Ready)
          </h4>
          {editableQuestions.map((q, idx) => (
            <article
              key={q.localId}
              className="rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm dark:border-obsidian-800 dark:bg-obsidian-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tabular-timer rounded-lg bg-obsidian-900 px-2.5 py-1 text-xs font-bold text-jade-400">
                    #{idx + 1} (Row {q.row_number})
                  </span>
                  <select
                    value={q.question_type}
                    onChange={(e) => updateQuestionField(q.localId, 'question_type', e.target.value)}
                    className="rounded-lg border border-alabaster-300 bg-alabaster-50 px-2.5 py-1 text-xs font-semibold dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                  >
                    {TYPE_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-semibold text-obsidian-600 dark:text-alabaster-300">Marks:</span>
                    <input
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={q.marks}
                      onChange={(e) => updateQuestionField(q.localId, 'marks', e.target.value)}
                      className="tabular-timer w-16 rounded-lg border border-alabaster-300 bg-alabaster-50 px-2 py-1 text-xs font-bold dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => removePreviewQuestion(q.localId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-alabaster-300 px-2.5 py-1 text-xs font-semibold text-crimson-600 hover:bg-crimson-50 dark:border-obsidian-700 dark:hover:bg-crimson-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>

              <textarea
                rows={2}
                value={q.statement}
                onChange={(e) => updateQuestionField(q.localId, 'statement', e.target.value)}
                className="mt-3 w-full rounded-xl border border-alabaster-300 bg-alabaster-50 px-3.5 py-2 text-sm font-medium outline-none focus:border-jade-600 focus:bg-white dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-white"
              />

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {q.options.map((opt, optIdx) => (
                  <div key={optIdx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleOptionCorrect(q.localId, optIdx)}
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
                  onChange={(e) => updateQuestionField(q.localId, 'explanation', e.target.value)}
                  placeholder="Optional explanation..."
                  className="flex-1 rounded-lg border border-alabaster-200 bg-alabaster-50 px-3 py-1.5 text-xs outline-none focus:border-jade-600 dark:border-obsidian-800 dark:bg-obsidian-800/60 dark:text-alabaster-200"
                />
                {q.question_type !== 'true_false' && q.options.length < 8 && (
                  <button
                    type="button"
                    onClick={() => addOptionToPreview(q.localId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-jade-700 hover:underline dark:text-jade-400"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Option
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
