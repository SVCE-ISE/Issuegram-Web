import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { subscribeIssues, subscribeNotifications } from '../lib/firestore';
import type { AppNotification, Issue } from '../types/models';
import { useAuth } from './AuthContext';

interface DataContextValue {
  issues: Issue[];
  issuesLoading: boolean;
  issuesError: string | null;
  notifications: AppNotification[];
  notificationsLoading: boolean;
  unreadCount: number;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [issuesLoading, setIssuesLoading] = useState(true);
  const [issuesError, setIssuesError] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  useEffect(() => {
    setIssuesLoading(true);
    const unsub = subscribeIssues(
      (list) => {
        setIssues(list);
        setIssuesError(null);
        setIssuesLoading(false);
      },
      (err) => {
        setIssuesError(err.message || 'Could not load issues.');
        setIssuesLoading(false);
      },
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!profile?.id) {
      setNotifications([]);
      setNotificationsLoading(false);
      return;
    }
    setNotificationsLoading(true);
    const unsub = subscribeNotifications(
      profile.id,
      (list) => {
        setNotifications(list);
        setNotificationsLoading(false);
      },
      () => {
        setNotificationsLoading(false);
      },
    );
    return () => unsub();
  }, [profile?.id]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications],
  );

  const value = useMemo<DataContextValue>(
    () => ({
      issues,
      issuesLoading,
      issuesError,
      notifications,
      notificationsLoading,
      unreadCount,
    }),
    [issues, issuesLoading, issuesError, notifications, notificationsLoading, unreadCount],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
