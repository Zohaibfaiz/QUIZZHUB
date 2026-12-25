import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

export default function Modal({ isOpen, onClose, title, subtitle, maxWidth = 'max-w-xl', children }) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-obsidian-950/70 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2 }}
            className={`relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-2xl border border-alabaster-300 bg-white shadow-2xl dark:border-obsidian-700 dark:bg-obsidian-900 ${maxWidth}`}
          >
            <div className="flex items-start justify-between gap-3 border-b border-alabaster-200 px-4 py-3.5 dark:border-obsidian-800 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <h2 className="font-display text-base font-extrabold text-obsidian-900 dark:text-white sm:text-lg">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 text-xs text-obsidian-600 dark:text-alabaster-300">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="shrink-0 rounded-lg p-1.5 text-obsidian-600 transition hover:bg-alabaster-200 hover:text-obsidian-900 dark:text-alabaster-300 dark:hover:bg-obsidian-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
