import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  canTransitionLinearly,
  normalizeStatus,
  statusTimelineIndex,
  type AppNotification,
  type Issue,
  type IssueMilestone,
  type IssueReply,
  type IssueStatus,
  type UserProfile,
} from '../types/models';
import { generateTicketId, isGenericReporterName } from './utils';

const userNameCache = new Map<string, string>();

function mapIssueDoc(id: string, data: Record<string, unknown>): Issue {
  const rawPhoto = typeof data.photoUri === 'string' && data.photoUri.trim() ? data.photoUri.trim() : null;
  // Filter out unreachable Android local file:// or content:// URIs
  const photoUri =
    rawPhoto && (rawPhoto.startsWith('http://') || rawPhoto.startsWith('https://') || rawPhoto.startsWith('data:image/'))
      ? rawPhoto
      : null;

  const rawMilestones = Array.isArray(data.milestones) ? data.milestones : [];
  const milestones: IssueMilestone[] = rawMilestones.map((m, idx) => {
    const obj = (m || {}) as Record<string, unknown>;
    return {
      id: typeof obj.id === 'number' ? obj.id : idx + 1,
      stepOrder: typeof obj.stepOrder === 'number' ? obj.stepOrder : idx + 1,
      title: typeof obj.title === 'string' ? obj.title : '',
      actor: typeof obj.actor === 'string' ? obj.actor : '',
      timestamp: typeof obj.timestamp === 'string' ? obj.timestamp : '',
      isCompleted: obj.isCompleted === true,
    };
  });

  const confirmedUserIds = Array.isArray(data.confirmedUserIds)
    ? data.confirmedUserIds.filter((x): x is string => typeof x === 'string')
    : [];

  return {
    ticketId: (typeof data.ticketId === 'string' && data.ticketId.trim()) || id,
    reporterId: typeof data.reporterId === 'string' ? data.reporterId : '',
    authorName: typeof data.authorName === 'string' ? data.authorName : 'Civic Reporter',
    authorUsername: typeof data.authorUsername === 'string' ? data.authorUsername : '',
    title: typeof data.title === 'string' ? data.title : 'Untitled Issue',
    description: typeof data.description === 'string' ? data.description : '',
    category: typeof data.category === 'string' ? data.category : 'Other',
    status: normalizeStatus(data.status),
    area: typeof data.area === 'string' ? data.area : '',
    locationName: typeof data.locationName === 'string' ? data.locationName : '',
    latitude: typeof data.latitude === 'number' ? data.latitude : 13.0827,
    longitude: typeof data.longitude === 'number' ? data.longitude : 80.2707,
    photoUri,
    likes: typeof data.likes === 'number' ? Math.max(0, data.likes) : confirmedUserIds.length,
    confirmedUserIds,
    milestones,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
  };
}

export function subscribeIssues(
  onChange: (issues: Issue[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'issues'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapIssueDoc(d.id, d.data()));
      onChange(list);
    },
    (err) => onError?.(err),
  );
}

export function subscribeIssueById(
  ticketId: string,
  onChange: (issue: Issue | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const cleanId = ticketId.replace(/^#/, '').trim();
  if (!cleanId) {
    onChange(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'issues', cleanId),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange(mapIssueDoc(snap.id, snap.data()));
    },
    (err) => onError?.(err),
  );
}

export function subscribeReplies(
  ticketId: string,
  onChange: (replies: IssueReply[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const cleanId = ticketId.replace(/^#/, '').trim();
  if (!cleanId) {
    onChange([]);
    return () => {};
  }
  const q = query(collection(db, 'issues', cleanId, 'replies'), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      const list: IssueReply[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          senderId: typeof data.senderId === 'string' ? data.senderId : '',
          senderName: typeof data.senderName === 'string' ? data.senderName : 'User',
          isAdmin: data.isAdmin === true,
          message: typeof data.message === 'string' ? data.message : '',
          createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
        };
      });
      onChange(list);
    },
    (err) => onError?.(err),
  );
}

export function subscribeNotifications(
  userId: string,
  onChange: (notifications: AppNotification[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'notifications'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items: AppNotification[] = snap.docs
        .map((d) => {
          const data = d.data();
          const kind = (data.kind === 'Reply' ? 'Reply' : 'Status') as 'Status' | 'Reply';
          const rawMessage = typeof data.message === 'string' ? data.message.trim() : '';
          const message = kind === 'Status' ? rawMessage.replace(/^Status updated:\s*/i, '') : rawMessage;
          return {
            id: d.id,
            ticketId: typeof data.ticketId === 'string' ? data.ticketId : '',
            userId: typeof data.userId === 'string' ? data.userId : '',
            actorId: typeof data.actorId === 'string' ? data.actorId : undefined,
            title: typeof data.title === 'string' ? data.title : 'Update',
            issueTitle: typeof data.issueTitle === 'string' ? data.issueTitle : (typeof data.title === 'string' ? data.title : 'Issue'),
            status: normalizeStatus(data.status),
            kind,
            message,
            createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
            isRead: data.isRead === true,
          };
        })
        .filter((n) => !n.actorId || n.actorId !== userId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onChange(items);
    },
    (err) => onError?.(err),
  );
}

export async function resolveUserDisplayName(userId: string): Promise<string | null> {
  if (!userId) return null;
  const cached = userNameCache.get(userId);
  if (cached) return cached;
  try {
    const snap = await getDoc(doc(db, 'users', userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    const name = typeof data.displayName === 'string' && !isGenericReporterName(data.displayName)
      ? data.displayName.trim()
      : typeof data.username === 'string' && data.username.trim()
        ? data.username.trim()
        : null;
    if (name) userNameCache.set(userId, name);
    return name;
  } catch {
    return null;
  }
}

export async function toggleIssueLike(ticketId: string, userId: string): Promise<void> {
  const cleanId = ticketId.replace(/^#/, '').trim();
  const ref = doc(db, 'issues', cleanId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const data = snap.data();
    const confirmed: string[] = Array.isArray(data.confirmedUserIds) ? data.confirmedUserIds : [];
    const currentLikes = typeof data.likes === 'number' ? data.likes : confirmed.length;
    if (confirmed.includes(userId)) {
      tx.update(ref, {
        likes: Math.max(0, currentLikes - 1),
        confirmedUserIds: arrayRemove(userId),
      });
    } else {
      tx.update(ref, {
        likes: currentLikes + 1,
        confirmedUserIds: arrayUnion(userId),
      });
    }
  });
}

export async function createIssue(params: {
  user: UserProfile;
  title: string;
  description: string;
  category: string;
  locationName: string;
  latitude: number;
  longitude: number;
  photoDataUri: string;
}): Promise<string> {
  const ticketId = generateTicketId();
  const nowIso = new Date().toISOString();
  const displayName = !isGenericReporterName(params.user.displayName)
    ? params.user.displayName.trim()
    : params.user.username || 'Citizen';

  const defaultMilestones: IssueMilestone[] = [
    { id: 1, stepOrder: 1, title: 'Issue Reported', actor: displayName, timestamp: nowIso, isCompleted: true },
    { id: 2, stepOrder: 2, title: 'Acknowledged by Authority', actor: 'Civic Control', timestamp: nowIso, isCompleted: false },
    { id: 3, stepOrder: 3, title: 'Assigned to Department', actor: 'Public Works', timestamp: nowIso, isCompleted: false },
    { id: 4, stepOrder: 4, title: 'Work In Progress', actor: 'Field Operations', timestamp: nowIso, isCompleted: false },
    { id: 5, stepOrder: 5, title: 'Issue Resolved', actor: 'Civic Authority', timestamp: nowIso, isCompleted: false },
  ];

  await setDoc(doc(db, 'issues', ticketId), {
    ticketId,
    reporterId: params.user.id,
    authorName: displayName,
    authorUsername: params.user.username || displayName,
    title: params.title.trim(),
    description: params.description.trim(),
    category: params.category,
    status: 'Open',
    area: params.locationName.split(',')[0]?.trim() || params.locationName.trim(),
    locationName: params.locationName.trim(),
    latitude: params.latitude,
    longitude: params.longitude,
    photoUri: params.photoDataUri,
    likes: 0,
    confirmedUserIds: [],
    milestones: defaultMilestones,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  return ticketId;
}

export async function editIssue(
  ticketId: string,
  title: string,
  description: string,
  locationName: string,
): Promise<void> {
  const cleanId = ticketId.replace(/^#/, '').trim();
  await updateDoc(doc(db, 'issues', cleanId), {
    title: title.trim(),
    description: description.trim(),
    locationName: locationName.trim(),
    area: locationName.split(',')[0]?.trim() || locationName.trim(),
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteIssue(ticketId: string): Promise<void> {
  const cleanId = ticketId.replace(/^#/, '').trim();
  if (!cleanId) return;
  // Clean up replies subcollection best-effort so deleted issues don't leave orphaned chats
  try {
    const repliesSnap = await getDocs(collection(db, 'issues', cleanId, 'replies'));
    if (!repliesSnap.empty) {
      for (let i = 0; i < repliesSnap.docs.length; i += BATCH_CHUNK_SIZE) {
        const batch = writeBatch(db);
        for (const replyDoc of repliesSnap.docs.slice(i, i + BATCH_CHUNK_SIZE)) {
          batch.delete(replyDoc.ref);
        }
        await batch.commit();
      }
    }
  } catch {
    // Non-blocking subcollection cleanup (citizen owners may only delete their own replies)
  }
  await deleteDoc(doc(db, 'issues', cleanId));
}

export async function advanceIssueStatus(
  issue: Issue,
  targetStatus: IssueStatus,
  actorUid: string,
): Promise<void> {
  if (!canTransitionLinearly(issue.status, targetStatus)) {
    throw new Error(`Cannot advance status from ${issue.status} to ${targetStatus}.`);
  }

  const cleanId = issue.ticketId.replace(/^#/, '').trim();
  const ref = doc(db, 'issues', cleanId);
  const nowIso = new Date().toISOString();
  const targetStep = statusTimelineIndex(targetStatus) + 1;

  const existingByStep = new Map(issue.milestones.map((m) => [m.stepOrder, m]));
  const defaultSteps: IssueMilestone[] = [
    { id: 1, stepOrder: 1, title: 'Issue Reported', actor: issue.authorName, timestamp: issue.createdAt, isCompleted: true },
    { id: 2, stepOrder: 2, title: 'Acknowledged by Authority', actor: 'Civic Control', timestamp: issue.createdAt, isCompleted: false },
    { id: 3, stepOrder: 3, title: 'Assigned to Department', actor: 'Public Works', timestamp: issue.createdAt, isCompleted: false },
    { id: 4, stepOrder: 4, title: 'Work In Progress', actor: 'Field Operations', timestamp: issue.createdAt, isCompleted: false },
    { id: 5, stepOrder: 5, title: 'Issue Resolved', actor: 'Civic Authority', timestamp: issue.createdAt, isCompleted: false },
  ];
  const baseMilestones: IssueMilestone[] = defaultSteps.map((step) => existingByStep.get(step.stepOrder) ?? step);

  const updatedMilestones = baseMilestones.map((m) => {
    if (m.stepOrder === 1) return { ...m, isCompleted: true, timestamp: issue.createdAt };
    if (m.stepOrder < targetStep) return { ...m, isCompleted: true, timestamp: m.isCompleted ? m.timestamp : nowIso };
    if (m.stepOrder === targetStep) return { ...m, isCompleted: true, timestamp: nowIso };
    return { ...m, isCompleted: false };
  });

  const meta = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Issue no longer exists.');
    const remoteStatus = normalizeStatus(snap.data().status);
    if (!canTransitionLinearly(remoteStatus, targetStatus)) {
      throw new Error(`Timeline locked: cannot move from ${remoteStatus} to ${targetStatus}.`);
    }
    tx.update(ref, {
      status: targetStatus,
      milestones: updatedMilestones,
      updatedAt: nowIso,
    });
    return {
      reporterId: typeof snap.data().reporterId === 'string' ? snap.data().reporterId : '',
      issueTitle: typeof snap.data().title === 'string' ? snap.data().title : issue.title,
    };
  });

  // Notify reporter (never self-notify admin)
  if (meta.reporterId && meta.reporterId !== actorUid) {
    const statusMessages: Record<IssueStatus, string> = {
      Open: 'Report submitted',
      Acknowledged: 'Acknowledged by authority',
      Assigned: 'Assigned to field team',
      InProgress: 'Work is now in progress',
      Resolved: 'Marked as resolved',
      Reopened: 'Reopened for review',
    };
    try {
      await addDoc(collection(db, 'notifications'), {
        ticketId: cleanId,
        userId: meta.reporterId,
        actorId: actorUid,
        title: meta.issueTitle,
        issueTitle: meta.issueTitle,
        status: targetStatus,
        kind: 'Status',
        message: statusMessages[targetStatus] || targetStatus,
        createdAt: nowIso,
        isRead: false,
      });
    } catch {
      // Non-blocking notification failure
    }
  }
}

export async function postIssueReply(params: {
  issue: Issue;
  user: UserProfile;
  message: string;
}): Promise<void> {
  const trimmed = params.message.trim().slice(0, 500);
  if (!trimmed) return;
  const cleanId = params.issue.ticketId.replace(/^#/, '').trim();
  const nowIso = new Date().toISOString();
  const senderName = (
    (!isGenericReporterName(params.user.displayName) ? params.user.displayName : params.user.username) ||
    (params.user.isAdmin ? 'Civic Admin' : 'Reporter')
  ).slice(0, 80);

  await addDoc(collection(db, 'issues', cleanId, 'replies'), {
    senderId: params.user.id,
    senderName,
    isAdmin: params.user.isAdmin,
    message: trimmed,
    createdAt: nowIso,
  });

  if (params.user.isAdmin && params.issue.reporterId && params.issue.reporterId !== params.user.id) {
    try {
      await addDoc(collection(db, 'notifications'), {
        ticketId: cleanId,
        userId: params.issue.reporterId,
        actorId: params.user.id,
        senderName,
        title: params.issue.title,
        issueTitle: params.issue.title,
        status: params.issue.status,
        kind: 'Reply',
        message: `${senderName}: ${trimmed.slice(0, 140)}`,
        createdAt: nowIso,
        isRead: false,
      });
    } catch {
      // Non-blocking notification failure
    }
  }
}

const BATCH_CHUNK_SIZE = 450;

export async function markAllNotificationsRead(notifications: AppNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.isRead);
  if (unread.length === 0) return;
  for (let i = 0; i < unread.length; i += BATCH_CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const n of unread.slice(i, i + BATCH_CHUNK_SIZE)) {
      batch.update(doc(db, 'notifications', n.id), { isRead: true });
    }
    await batch.commit();
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  await updateDoc(doc(db, 'notifications', id), { isRead: true });
}

export async function clearAllNotifications(notifications: AppNotification[]): Promise<void> {
  if (notifications.length === 0) return;
  for (let i = 0; i < notifications.length; i += BATCH_CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const n of notifications.slice(i, i + BATCH_CHUNK_SIZE)) {
      batch.delete(doc(db, 'notifications', n.id));
    }
    await batch.commit();
  }
}

export async function updateUserProfileFields(
  userId: string,
  fields: { displayName?: string; avatarUrl?: string | null },
): Promise<void> {
  await setDoc(
    doc(db, 'users', userId),
    {
      ...fields,
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );
  if (fields.displayName) {
    userNameCache.set(userId, fields.displayName);
  }
}

const VALID_FIREBASE_UID = /^[A-Za-z0-9_-]{10,128}$/;

export async function setTargetUserAdminStatus(
  targetUid: string,
  isAdmin: boolean,
  currentUid?: string,
): Promise<void> {
  const clean = targetUid.trim();
  if (!clean || !VALID_FIREBASE_UID.test(clean)) {
    throw new Error('Enter a valid Firebase User UID (letters/numbers only, no spaces or slashes).');
  }
  if (!isAdmin && currentUid && clean === currentUid) {
    throw new Error('You cannot demote your own account.');
  }
  const userRef = doc(db, 'users', clean);
  const existing = await getDoc(userRef);
  if (!existing.exists() && clean !== currentUid) {
    throw new Error('No registered user found with that UID. Have them sign in to Issuegram first.');
  }
  await setDoc(userRef, { isAdmin }, { merge: true });
}
