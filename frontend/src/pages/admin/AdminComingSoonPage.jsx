import { Link } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';

export default function AdminComingSoonPage({ title, phase, description }) {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-alabaster-300 bg-white p-8 text-center shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/15 dark:text-amberburn-400">
        <Layers className="h-6 w-6" />
      </div>
      <span className="mt-4 inline-block rounded-full bg-jade-100 px-3 py-1 text-xs font-semibold text-jade-800 dark:bg-jade-500/20 dark:text-jade-400">
        Scheduled for {phase}
      </span>
      <h2 className="mt-3 font-display text-2xl font-extrabold text-obsidian-900 dark:text-white">{title}</h2>
      <p className="mt-2 text-sm text-obsidian-600 dark:text-alabaster-300">{description}</p>
      <Link
        to="/admin/dashboard"
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-obsidian-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-jade-700 dark:bg-jade-700 dark:hover:bg-jade-600"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Dashboard
      </Link>
    </div>
  );
}
