import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, BellOff, LogIn, MessageSquare, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import {
  clearAllNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/firestore';
import { formatRelativeTime } from '../lib/utils';
import { STATUS_LABELS, type AppNotification } from '../types/models';
import { ModalDialog } from '../components/ModalDialog';

function bucketFor(iso: string): 'Today' | 'Yesterday' | 'Earlier' {
  const date = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startItem = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startToday - startItem) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return 'Earlier';
}

export function AlertsPage() {
  const navigate = useNavigate();
  const { profile, signInWithGoogle } = useAuth();
  const { notifications, notificationsLoading, unreadCount } = useData();
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const grouped = useMemo(() => {
    const map: Record<'Today' | 'Yesterday' | 'Earlier', AppNotification[]> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    };
    for (const item of notifications) {
      map[bucketFor(item.createdAt)].push(item);
    }
    return (['Today', 'Yesterday', 'Earlier'] as const)
      .map((label) => ({ label, items: map[label] }))
      .filter((g) => g.items.length > 0);
  }, [notifications]);

  if (!profile) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div
          className="rounded-3xl p-8 text-center space-y-4"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <span
            className="inline-flex h-12 w-12 items-center justify-center rounded-2xl mx-auto"
            style={{ backgroundColor: 'var(--primary-container)', color: 'var(--on-primary-container)' }}
          >
            <Bell className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-bold">Sign in to view alerts</h1>
          <p className="text-sm" style={{ color: 'var(--on-surface-variant)' }}>
            Receive real-time updates whenever an admin updates your issue status or replies to your thread.
          </p>
          <button
            type="button"
            onClick={() => signInWithGoogle().catch(() => {})}
            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
          >
            <LogIn className="h-4 w-4" />
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  const handleMarkAllRead = async () => {
    setBusy(true);
    try {
      await markAllNotificationsRead(notifications);
    } finally {
      setBusy(false);
    }
  };

  const handleClearAll = async () => {
    setConfirmClearOpen(false);
    setBusy(true);
    try {
      await clearAllNotifications(notifications);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-5">
      <button
        type="button"
        onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
        aria-label="Back"
        className="inline-flex h-11 w-11 items-center justify-center rounded-full cursor-pointer"
        style={{ backgroundColor: 'var(--surface-high)', color: 'var(--on-surface)' }}
      >
        <ArrowLeft className="h-5 w-5" />
      </button>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p
            className="text-xs font-semibold uppercase tracking-widest"
            style={{ color: 'var(--primary)' }}
          >
            Activity
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">Alerts</h1>
        </div>

        {notifications.length > 0 && (
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleMarkAllRead}
                className="rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer"
                style={{ color: 'var(--primary)' }}
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmClearOpen(true)}
              className="rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer"
              style={{ color: 'var(--error)' }}
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {notificationsLoading && notifications.length === 0 ? (
        <p className="text-sm py-10 text-center" style={{ color: 'var(--on-surface-variant)' }}>
          Loading alerts…
        </p>
      ) : notifications.length === 0 ? (
        <div
          className="rounded-3xl py-16 px-6 text-center space-y-2.5"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <BellOff
            className="h-8 w-8 mx-auto"
            style={{ color: 'var(--on-surface-variant)', opacity: 0.7 }}
          />
          <p className="text-base font-semibold">You're all caught up</p>
          <p className="text-sm max-w-xs mx-auto" style={{ color: 'var(--on-surface-variant)' }}>
            We'll let you know when an admin advances your report or posts a reply.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(({ label, items }) => (
            <section key={label} className="space-y-2">
              <h2
                className="text-[11px] font-semibold uppercase tracking-widest px-1"
                style={{ color: 'var(--on-surface-variant)' }}
              >
                {label}
              </h2>
              <div className="space-y-1">
                {items.map((item, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === items.length - 1;
                  const radius =
                    items.length === 1
                      ? '20px'
                      : isFirst
                        ? '20px 20px 6px 6px'
                        : isLast
                          ? '6px 6px 20px 20px'
                          : '6px';

                  return (
                    <Link
                      key={item.id}
                      to={`/issue/${encodeURIComponent(item.ticketId)}`}
                      onClick={() => {
                        if (!item.isRead) markNotificationRead(item.id).catch(() => {});
                      }}
                      className="flex items-start gap-3 p-4 transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--surface-low)',
                        borderRadius: radius,
                      }}
                    >
                      <span
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                        style={{
                          backgroundColor:
                            item.kind === 'Reply'
                              ? 'var(--secondary-container)'
                              : item.status === 'Resolved'
                                ? 'var(--positive-container)'
                                : 'var(--primary-container)',
                          color:
                            item.kind === 'Reply'
                              ? 'var(--on-secondary-container)'
                              : item.status === 'Resolved'
                                ? 'var(--on-positive-container)'
                                : 'var(--on-primary-container)',
                        }}
                      >
                        {item.kind === 'Reply' ? (
                          <MessageSquare className="h-4 w-4" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                      </span>

                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold truncate">{item.issueTitle}</p>
                          {!item.isRead && (
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: 'var(--primary)' }}
                              aria-label="Unread"
                            />
                          )}
                        </div>
                        <p
                          className="text-xs line-clamp-2"
                          style={{ color: 'var(--on-surface-variant)' }}
                        >
                          {item.message}
                        </p>
                        <p
                          className="text-[11px] pt-0.5"
                          style={{ color: 'var(--on-surface-variant)', opacity: 0.72 }}
                        >
                          {item.kind === 'Reply' ? 'New reply' : STATUS_LABELS[item.status]} · #
                          {item.ticketId} · {formatRelativeTime(item.createdAt)}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <ModalDialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Clear all alerts?"
        subtitle="This permanently deletes all of your notifications."
      >
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            autoFocus
            onClick={() => setConfirmClearOpen(false)}
            className="rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            className="rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--error)', color: 'var(--on-primary)' }}
          >
            Clear all
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
