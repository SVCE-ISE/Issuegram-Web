export type IssueStatus = 'Open' | 'Acknowledged' | 'Assigned' | 'InProgress' | 'Resolved' | 'Reopened';

export const CANONICAL_STATUSES: IssueStatus[] = [
  'Open',
  'Acknowledged',
  'Assigned',
  'InProgress',
  'Resolved',
];

export const STATUS_LABELS: Record<IssueStatus, string> = {
  Open: 'Open',
  Acknowledged: 'Acknowledged',
  Assigned: 'Assigned',
  InProgress: 'In progress',
  Resolved: 'Resolved',
  Reopened: 'Reopened',
};

export const ISSUE_CATEGORIES = [
  'Pothole',
  'Streetlight',
  'Garbage',
  'Water',
  'Drainage',
  'Road',
  'Safety',
  'Other',
] as const;

export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export interface IssueMilestone {
  id: number;
  stepOrder: number;
  title: string;
  actor: string;
  timestamp: string;
  isCompleted: boolean;
}

export interface Issue {
  ticketId: string;
  reporterId: string;
  authorName: string;
  authorUsername: string;
  title: string;
  description: string;
  category: string;
  status: IssueStatus;
  area: string;
  locationName: string;
  latitude: number;
  longitude: number;
  photoUri: string | null;
  likes: number;
  confirmedUserIds: string[];
  milestones: IssueMilestone[];
  createdAt: string;
  updatedAt: string;
}

export interface IssueReply {
  id: string;
  senderId: string;
  senderName: string;
  isAdmin: boolean;
  message: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  ticketId: string;
  userId: string;
  actorId?: string;
  title: string;
  issueTitle: string;
  status: IssueStatus;
  kind: 'Status' | 'Reply';
  message: string;
  createdAt: string;
  isRead: boolean;
}

export interface UserProfile {
  id: string;
  displayName: string;
  username: string;
  email: string;
  avatarUrl: string | null;
  isAdmin: boolean;
}

export function normalizeStatus(raw: unknown): IssueStatus {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  switch (value) {
    case 'acknowledged':
      return 'Acknowledged';
    case 'assigned':
      return 'Assigned';
    case 'inprogress':
    case 'in_progress':
      return 'InProgress';
    case 'resolved':
      return 'Resolved';
    case 'reopened':
      return 'Reopened';
    default:
      return 'Open';
  }
}

export function statusTimelineIndex(status: IssueStatus): number {
  if (status === 'Reopened') return 1;
  const idx = CANONICAL_STATUSES.indexOf(status);
  return idx >= 0 ? idx : 0;
}

export function nextLinearStatus(status: IssueStatus): IssueStatus | null {
  switch (status) {
    case 'Open':
      return 'Acknowledged';
    case 'Acknowledged':
    case 'Reopened':
      return 'Assigned';
    case 'Assigned':
      return 'InProgress';
    case 'InProgress':
      return 'Resolved';
    case 'Resolved':
      return null;
  }
}

export function canTransitionLinearly(from: IssueStatus, to: IssueStatus): boolean {
  return nextLinearStatus(from) === to;
}
