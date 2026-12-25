import { Award, CheckCircle2, Loader2, MinusCircle, XCircle } from 'lucide-react';
import Modal from './Modal';

export default function ScorecardModal({ isOpen, onClose, loading, scorecard }) {
  const summary = scorecard?.summary;
  const questions = scorecard?.questions || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={summary ? `${summary.quiz_title} — Detailed Scorecard` : 'Loading Scorecard...'}
      subtitle={
        summary
          ? `${summary.student_name} (${summary.registration_number}) • Attempt #${summary.attempt_number}`
          : ''
      }
      maxWidth="max-w-3xl"
    >
      {loading || !summary ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs">
          <Loader2 className="h-5 w-5 animate-spin text-jade-600" />
          Loading evaluated breakdown...
        </div>
      ) : (
        <div className="space-y-5">
          {/* Top Metrics Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl bg-alabaster-50 p-3 text-center dark:bg-obsidian-800/60">
              <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Marks</p>
              <p className="tabular-timer mt-1 text-base font-extrabold">
                {Number(summary.obtained_marks)} / {Number(summary.total_marks)}
              </p>
            </div>
            <div className="rounded-xl bg-alabaster-50 p-3 text-center dark:bg-obsidian-800/60">
              <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Score</p>
              <p className="tabular-timer mt-1 text-base font-extrabold text-jade-700 dark:text-jade-400">
                {Number(summary.percentage)}%
              </p>
            </div>
            <div className="rounded-xl bg-alabaster-50 p-3 text-center dark:bg-obsidian-800/60">
              <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Correct</p>
              <p className="tabular-timer mt-1 text-base font-extrabold text-jade-700 dark:text-jade-400">
                {summary.correct_answers}
              </p>
            </div>
            <div className="rounded-xl bg-alabaster-50 p-3 text-center dark:bg-obsidian-800/60">
              <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Wrong / Skip</p>
              <p className="tabular-timer mt-1 text-base font-extrabold text-crimson-600">
                {summary.incorrect_answers} / {summary.unanswered_questions}
              </p>
            </div>
            <div className="col-span-2 rounded-xl bg-alabaster-50 p-3 text-center dark:bg-obsidian-800/60 sm:col-span-1">
              <p className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300">Outcome</p>
              <p
                className={`mt-1 inline-flex items-center gap-1 text-xs font-extrabold ${
                  summary.is_passed ? 'text-jade-700 dark:text-jade-400' : 'text-crimson-600'
                }`}
              >
                <Award className="h-3.5 w-3.5" />
                {summary.is_passed ? 'PASSED' : 'FAILED'}
              </p>
            </div>
          </div>

          {/* Question-by-Question Review */}
          <div className="space-y-3">
            {questions.map((q) => (
              <article
                key={q.question_id}
                className={`rounded-xl border p-4 text-xs ${
                  q.is_correct
                    ? 'border-jade-500/35 bg-jade-50/40 dark:bg-jade-500/10'
                    : q.answered
                      ? 'border-crimson-500/30 bg-crimson-50/40 dark:bg-crimson-500/10'
                      : 'border-alabaster-300 bg-alabaster-50 dark:border-obsidian-800 dark:bg-obsidian-800/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="break-words font-bold text-obsidian-900 dark:text-white">
                    Q{q.question_number}. {q.statement}
                  </p>
                  <span className="tabular-timer shrink-0 inline-flex items-center gap-1 font-bold">
                    {q.is_correct ? (
                      <CheckCircle2 className="h-4 w-4 text-jade-600" />
                    ) : q.answered ? (
                      <XCircle className="h-4 w-4 text-crimson-600" />
                    ) : (
                      <MinusCircle className="h-4 w-4 text-obsidian-600/60" />
                    )}
                    {Number(q.marks_awarded) > 0 ? `+${Number(q.marks_awarded)}` : Number(q.marks_awarded)} /{' '}
                    {Number(q.marks)}
                  </span>
                </div>

                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-obsidian-600 dark:text-alabaster-300/75">
                      Selected Answer
                    </span>
                    <p className="mt-0.5 font-semibold">
                      {q.answered ? q.selected_options.join(', ') : 'Unanswered'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-jade-700 dark:text-jade-400">
                      Correct Answer
                    </span>
                    <p className="mt-0.5 font-semibold text-jade-800 dark:text-jade-400">
                      {q.correct_options.join(', ')}
                    </p>
                  </div>
                </div>

                {q.explanation && (
                  <p className="mt-2 rounded-lg bg-white/80 px-3 py-1.5 text-[11px] text-obsidian-700 dark:bg-obsidian-900/70 dark:text-alabaster-300">
                    <strong>Explanation:</strong> {q.explanation}
                  </p>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
