import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpenCheck,
  CheckCheck,
  Info,
  PauseCircle,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  dismissNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/notifications';

const TYPE_STYLES = {
  quiz_assigned: {
    icon: BookOpenCheck,
    cls: 'bg-jade-100 text-jade-700 dark:bg-jade-500/20 dark:text-jade-400',
  },
  warning: {
    icon: AlertTriangle,
    cls: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
  },
  suspension: {
    icon: PauseCircle,
    cls: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-400',
  },
  reapproval_request: {
    icon: ShieldAlert,
    cls: 'bg-crimson-50 text-crimson-700 dark:bg-crimson-500/20 dark:text-crimson-400',
  },
  reapproval_decision: {
    icon: ShieldAlert,
    cls: 'bg-amberburn-100 text-amberburn-700 dark:bg-amberburn-500/20 dark:text-amberburn-400',
  },
  result_released: {
    icon: Award,
    cls: 'bg-jade-100 text-jade-700 dark:bg-jade-500/20 dark:text-jade-400',
  },
  info: {
    icon: Info,
    cls: 'bg-alabaster-200 text-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200',
  },
};

function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(isoString).toLocaleDateString();
}

export default function NotificationBell({ variant = 'admin' }) {
  const navigate = useNavigate();
  const containerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadNotifications = useCallback(
    async (silent = true) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetchNotifications({ unreadOnly, limit: 25 });
        setUnreadCount(res.unread_count ?? 0);
        setItems(res.items ?? []);
      } catch {
        // Keep silent on background polls so auth/network blips never spam toasts
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [unreadOnly],
  );

  useEffect(() => {
    loadNotifications(true);
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadNotifications(true);
      }
    }, 30000);
    return () => clearInterval(intervalId);
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    loadNotifications(false);
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open, loadNotifications]);

  const handleOpenNotification = async (notif) => {
    if (!notif.is_read) {
      try {
        const res = await markNotificationRead(notif.id);
        setUnreadCount(res.unread_count);
        setItems((prev) =>
          unreadOnly
            ? prev.filter((item) => item.id !== notif.id)
            : prev.map((item) => (item.id === notif.id ? { ...item, is_read: true } : item)),
        );
      } catch {
        // Ignore read update errors during navigation
      }
    }
    if (notif.link) {
      setOpen(false);
      navigate(notif.link);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setUnreadCount(0);
      setItems((prev) =>
        unreadOnly ? [] : prev.map((item) => ({ ...item, is_read: true })),
      );
    } catch {
      // Ignore
    }
  };

  const handleDismiss = async (event, notificationId) => {
    event.stopPropagation();
    try {
      const res = await dismissNotification(notificationId);
      setUnreadCount(res.unread_count);
      setItems((prev) => prev.filter((item) => item.id !== notificationId));
    } catch {
      // Ignore
    }
  };

  const buttonClasses =
    variant === 'student'
      ? 'relative flex h-9 w-9 items-center justify-center rounded-xl border border-obsidian-700 bg-obsidian-800 text-alabaster-200 transition hover:border-amberburn-400'
      : 'relative flex h-9 w-9 items-center justify-center rounded-xl border border-alabaster-300 bg-alabaster-50 text-obsidian-700 transition hover:border-jade-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-alabaster-200';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open notifications"
        className={buttonClasses}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="tabular-timer absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-crimson-600 px-1 text-[10px] font-extrabold text-white shadow">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl border border-alabaster-300 bg-white text-obsidian-900 shadow-2xl dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-alabaster-100 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2.5 sm:w-96"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-alabaster-200 px-4 py-3 dark:border-obsidian-800">
              <div>
                <h3 className="font-display text-sm font-extrabold text-obsidian-900 dark:text-white">
                  Notifications
                </h3>
                <p className="text-[11px] text-obsidian-600 dark:text-alabaster-300/75">
                  {unreadCount} unread alert{unreadCount === 1 ? '' : 's'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setUnreadOnly((v) => !v)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                    unreadOnly
                      ? 'bg-obsidian-900 text-white dark:bg-jade-700'
                      : 'bg-alabaster-100 text-obsidian-700 hover:bg-alabaster-200 dark:bg-obsidian-800 dark:text-alabaster-300'
                  }`}
                >
                  Unread
                </button>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    title="Mark all as read"
                    className="inline-flex items-center gap-1 rounded-lg bg-jade-50 px-2 py-1 text-[11px] font-semibold text-jade-700 transition hover:bg-jade-100 dark:bg-jade-500/15 dark:text-jade-400"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Read all
                  </button>
                )}
              </div>
            </div>

            {/* Body */}
            <div className="max-h-96 overflow-y-auto divide-y divide-alabaster-200 dark:divide-obsidian-800">
              {loading && items.length === 0 ? (
                <p className="py-10 text-center text-xs text-obsidian-600 dark:text-alabaster-300/75">
                  Loading notifications...
                </p>
              ) : items.length === 0 ? (
                <div className="py-10 text-center">
                  <Bell className="mx-auto h-7 w-7 text-obsidian-400/60" />
                  <p className="mt-2 text-xs font-semibold text-obsidian-700 dark:text-alabaster-200">
                    {unreadOnly ? 'No unread notifications' : 'You are all caught up'}
                  </p>
                </div>
              ) : (
                items.map((notif) => {
                  const style = TYPE_STYLES[notif.notification_type] || TYPE_STYLES.info;
                  const Icon = style.icon;
                  return (
                    <div
                      key={notif.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenNotification(notif)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') handleOpenNotification(notif);
                      }}
                      className={`group flex cursor-pointer items-start gap-3 px-4 py-3 text-left transition hover:bg-alabaster-50 dark:hover:bg-obsidian-800/70 ${
                        notif.is_read ? 'opacity-75' : 'bg-jade-50/40 dark:bg-jade-500/5'
                      }`}
                    >
                      <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.cls}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-bold text-obsidian-900 dark:text-white">
                            {notif.title}
                          </p>
                          <span className="shrink-0 text-[10px] text-obsidian-500 dark:text-alabaster-300/60">
                            {formatRelativeTime(notif.created_at)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-obsidian-700 dark:text-alabaster-300/85">
                          {notif.message}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Dismiss notification"
                        onClick={(e) => handleDismiss(e, notif.id)}
                        className="mt-0.5 rounded-md p-1 text-obsidian-400 opacity-0 transition hover:bg-crimson-50 hover:text-crimson-600 group-hover:opacity-100 dark:hover:bg-crimson-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
