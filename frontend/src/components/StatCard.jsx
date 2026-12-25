import { motion } from 'framer-motion';

const TONES = {
  jade: {
    iconWrap: 'bg-jade-100 text-jade-700 dark:bg-jade-500/15 dark:text-jade-400',
    border: 'hover:border-jade-500/50',
  },
  amber: {
    iconWrap: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/15 dark:text-amberburn-400',
    border: 'hover:border-amberburn-500/50',
  },
  crimson: {
    iconWrap: 'bg-crimson-50 text-crimson-600 dark:bg-crimson-500/15 dark:text-crimson-500',
    border: 'hover:border-crimson-500/50',
  },
  obsidian: {
    iconWrap: 'bg-alabaster-200 text-obsidian-800 dark:bg-obsidian-800 dark:text-alabaster-200',
    border: 'hover:border-obsidian-600',
  },
};

export default function StatCard({ label, value, hint, icon: Icon, tone = 'jade', delay = 0 }) {
  const style = TONES[tone] || TONES.jade;
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay }}
      className={`rounded-2xl border border-alabaster-300 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-editorial dark:border-obsidian-800 dark:bg-obsidian-900 ${style.border}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-600 dark:text-alabaster-300/80">
            {label}
          </p>
          <p className="tabular-timer mt-2 text-3xl font-extrabold text-obsidian-900 dark:text-white">
            {value}
          </p>
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.iconWrap}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {hint && <p className="mt-2.5 text-xs text-obsidian-600 dark:text-alabaster-300/75">{hint}</p>}
    </motion.div>
  );
}
