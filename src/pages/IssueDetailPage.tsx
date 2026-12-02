import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  Calendar,
  Check,
  ExternalLink,
  Lock,
  MapPin,
  Share2,
  ThumbsUp,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  advanceIssueStatus,
  postIssueReply,
  resolveUserDisplayName,
  subscribeIssueById,
  subscribeReplies,
  toggleIssueLike,
} from '../lib/firestore';
import { CivicMapView } from '../components/CivicMapView';
import {
  formatDateOnly,
  formatEventTime,
  formatShortTime,
  isGenericReporterName,
} from '../lib/utils';
import {
  CANONICAL_STATUSES,
  nextLinearStatus,
  STATUS_LABELS,
  statusTimelineIndex,
  type Issue,
  type IssueReply,
  type IssueStatus,
} from '../types/models';

const CHAT_GROUP_WINDOW_MS = 5 * 60 * 1000;
const CHAT_INITIAL_VISIBLE = 30;

interface ChatItem {
  reply: IssueReply;
  isMine: boolean;
  showSender: boolean;
  isGroupEnd: boolean;
  dayLabel: string | null;
}

function getDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const yKey = `${y.getFullYear()}-${y.getMonth()}-${y.getDate()}`;
  const key = getDayKey(iso);
  if (key === todayKey) return 'Today';
  if (key === yKey) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function buildChatItems(replies: IssueReply[], viewerIsAdmin: boolean): ChatItem[] {
  const sorted = [...replies].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const isSideRight = (r: IssueReply) => (viewerIsAdmin ? r.isAdmin : !r.isAdmin);
  const sameGroup = (a: IssueReply, b: IssueReply) =>
    isSideRight(a) === isSideRight(b) &&
    a.senderId === b.senderId &&
    a.isAdmin === b.isAdmin &&
    Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) <= CHAT_GROUP_WINDOW_MS;

  return sorted.map((reply, i) => {
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    const dayKey = getDayKey(reply.createdAt);
    const startsNewDay = !prev || getDayKey(prev.createdAt) !== dayKey;
    const joinsPrev = Boolean(prev && !startsNewDay && sameGroup(prev, reply));
    const joinsNext = Boolean(next && getDayKey(next.createdAt) === dayKey && sameGroup(reply, next));

    return {
      reply,
      isMine: isSideRight(reply),
      showSender: !joinsPrev,
      isGroupEnd: !joinsNext,
      dayLabel: startsNewDay ? formatDayLabel(reply.createdAt) : null,
    };
  });
}

function buildTimeline(issue: Issue): Array<{ status: IssueStatus; at: string | null }> {
  const completed = new Map<IssueStatus, string>();
  for (const m of issue.milestones) {
    if (!m.isCompleted) continue;
    const lower = m.title.toLowerCase();
    let st: IssueStatus = 'Open';
    if (lower.includes('resolved') || m.stepOrder >= 5) st = 'Resolved';
    else if (lower.includes('progress') || m.stepOrder === 4) st = 'InProgress';
    else if (lower.includes('assigned') || m.stepOrder === 3) st = 'Assigned';
    else if (lower.includes('acknowledged') || m.stepOrder === 2) st = 'Acknowledged';
    completed.set(st, m.timestamp);
  }
  const activeIdx = statusTimelineIndex(issue.status);
  return CANONICAL_STATUSES.map((status, idx) => {
    if (idx === 0) return { status, at: completed.get('Open') || issue.createdAt };
    if (completed.has(status)) return { status, at: completed.get(status) || issue.createdAt };
    if (idx <= activeIdx) return { status, at: issue.createdAt };
    return { status, at: null };
  });
}

function MiniMapPreview({ lat, lng }: { lat: number; lng: number }) {
  const markers = useMemo(
    () => [{ id: 'issue-pin', lat, lng, color: '#006874', selected: false }],
    [lat, lng],
  );
  return <CivicMapView center={{ lat, lng }} zoom={15} interactive={false} markers={markers} />;
}

export function IssueDetailPage() {
  const { ticketId = '' } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [issue, setIssue] = useState<Issue | null>(null);
  const [loading, setLoading] = useState(true);
  const [replies, setReplies] = useState<IssueReply[]>([]);
  const [resolvedReporterName, setResolvedReporterName] = useState<string | null>(null);

  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [showAllReplies, setShowAllReplies] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLoading(true);
    setResolvedReporterName(null);
    const unsubIssue = subscribeIssueById(ticketId, (docIssue) => {
      setIssue(docIssue);
      setLoading(false);
    });
    const unsubReplies = subscribeReplies(ticketId, setReplies);
    return () => {
      unsubIssue();
      unsubReplies();
    };
  }, [ticketId]);

  useEffect(() => {
    if (!issue || !profile) return;
    if (isGenericReporterName(issue.authorName) && issue.reporterId) {
      resolveUserDisplayName(issue.reporterId).then((name) => {
        if (name) setResolvedReporterName(name);
      });
    }
  }, [issue, profile]);

  const isAdmin = profile?.isAdmin === true;
  const isReporter = Boolean(profile && issue && issue.reporterId === profile.id);
  const canReply = isAdmin || isReporter;
  const isLiked = Boolean(profile && issue && issue.confirmedUserIds.includes(profile.id));

  const timeline = useMemo(() => (issue ? buildTimeline(issue) : []), [issue]);
  const activeStepIdx = issue ? statusTimelineIndex(issue.status) : 0;
  const nextStatus = issue ? nextLinearStatus(issue.status) : null;

  const chatItems = useMemo(() => buildChatItems(replies, isAdmin), [replies, isAdmin]);
  const hiddenCount = Math.max(0, chatItems.length - CHAT_INITIAL_VISIBLE);
  const visibleChatItems =
    showAllReplies || hiddenCount === 0 ? chatItems : chatItems.slice(-CHAT_INITIAL_VISIBLE);

  const handleLike = async () => {
    if (!issue || !profile) return;
    await toggleIssueLike(issue.ticketId, profile.id);
  };

  const handleShare = async () => {
    if (!issue) return;
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: issue.title, text: `Issue #${issue.ticketId}: ${issue.title}`, url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Cancelled
    }
  };

  const handleAdvanceStatus = async () => {
    if (!issue || !nextStatus || !profile || updatingStatus) return;
    setUpdatingStatus(true);
    setStatusError(null);
    try {
      await advanceIssueStatus(issue, nextStatus, profile.id);
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : "Couldn't update status. Try again.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSendReply = async () => {
    if (!issue || !profile || !draft.trim() || sendingReply) return;
    setSendingReply(true);
    setReplyError(null);
    try {
      await postIssueReply({ issue, user: profile, message: draft });
      setDraft('');
    } catch (e) {
      setReplyError(e instanceof Error ? e.message : 'Failed to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  if (loading) {
    return (
      <div
        className="h-full flex items-center justify-center py-16 text-sm"
        style={{ color: 'var(--on-surface-variant)' }}
      >
        Loading…
      </div>
    );
  }

  if (!issue) {
    return (
      <div
        className="max-w-xl mx-auto py-12 space-y-4"
        style={{ paddingInline: 'var(--page-gutter)' }}
      >
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium cursor-pointer"
          style={{ backgroundColor: 'var(--surface-container)' }}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </button>
        <div
          className="rounded-3xl p-10 text-center"
          style={{ backgroundColor: 'var(--surface-low)', border: '1px solid var(--outline-variant)' }}
        >
          <p className="text-base font-semibold">Issue not found</p>
        </div>
      </div>
    );
  }

  const reporterDisplay =
    resolvedReporterName ||
    (!isGenericReporterName(issue.authorName) ? issue.authorName : issue.authorUsername || 'Citizen');
  const isResolved = issue.status === 'Resolved';

  return (
    <div className="lg:h-dvh lg:w-full lg:max-w-[1640px] lg:mx-auto sm:p-4 xl:p-5">
      {/*
        16:9 Laptop Bento Grid (>= 1024px):
        - Row 1 (56%): [Hero Photo: 5 cols] [Status & Stepper: 3 cols] [Conversation: 4 cols, row-span-2]
        - Row 2 (44%): [Description & Meta: 4 cols] [Live Map Tile: 4 cols] [Conversation cont.]
        Mobile & Tablet (< 1024px): Smooth vertical stack.
      */}
      <div className="grid grid-cols-1 gap-3.5 sm:gap-4 lg:h-full lg:grid-cols-12 lg:grid-rows-[minmax(0,1.18fr)_minmax(0,0.82fr)]">
        {/* BENTO TILE 1: Hero Photo + Floating Action Row + Title Scrim */}
        <article className="relative overflow-hidden bg-black h-[320px] sm:h-[380px] sm:rounded-[26px] lg:h-full lg:col-span-5 lg:row-start-1">
          {issue.photoUri ? (
            <img
              src={issue.photoUri}
              alt={issue.title}
              fetchPriority="high"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="h-full w-full flex items-center justify-center text-sm text-white/65">
              No photo
            </div>
          )}

          {/* Top Action Row */}
          <div className="absolute top-0 inset-x-0 flex items-center justify-between p-3.5">
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
              aria-label="Go back"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/75 cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLike}
                aria-pressed={isLiked}
                aria-label={isLiked ? 'Unlike issue' : 'Like issue'}
                className="inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/75 cursor-pointer"
              >
                <ThumbsUp
                  className="h-4 w-4"
                  style={{ color: isLiked ? 'var(--primary-dark)' : '#ffffff' }}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold tabular-nums">{issue.likes}</span>
              </button>

              <button
                type="button"
                onClick={handleShare}
                aria-label="Share issue"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/75 cursor-pointer"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Bottom Scrim & Title */}
          <div
            className="absolute bottom-0 inset-x-0 p-4 pt-16"
            style={{
              background:
                'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.45) 58%, transparent 100%)',
            }}
          >
            <div className="flex items-center gap-2 mb-1">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md"
                style={{
                  backgroundColor: isResolved
                    ? 'color-mix(in srgb, var(--positive-container) 92%, transparent)'
                    : 'rgba(255,255,255,0.16)',
                  color: isResolved ? 'var(--on-positive-container)' : '#ffffff',
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary-dark)' }}
                />
                {STATUS_LABELS[issue.status]}
              </span>
              <span className="text-[11px] font-semibold tracking-wider uppercase text-white/75">
                #{issue.ticketId} · {issue.category}
              </span>
            </div>
            <h1 className="text-lg xl:text-xl font-semibold text-white leading-snug line-clamp-2">
              {issue.title}
            </h1>
          </div>
        </article>

        {/* BENTO TILE 2: Status Timeline + Integrated Admin Stepper */}
        <section
          aria-labelledby="status-heading"
          className="mx-3.5 sm:mx-0 rounded-[26px] p-4 flex flex-col justify-between gap-3 min-h-0 lg:col-span-3 lg:row-start-1"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <div className="scroll-pane flex-1 min-h-0 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2
                id="status-heading"
                className="text-xs font-semibold uppercase tracking-widest"
                style={{ color: 'var(--primary)' }}
              >
                Status
              </h2>
              <span className="text-[11px] tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                {activeStepIdx + 1}/{CANONICAL_STATUSES.length}
              </span>
            </div>

            <ol className="space-y-0">
              {timeline.map((step, index) => {
                const isCurrent = index === activeStepIdx;
                const isFuture = index > activeStepIdx;
                const isLast = index === timeline.length - 1;
                return (
                  <li key={step.status} className="flex items-start gap-2.5">
                    <div className="flex flex-col items-center">
                      <span
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold"
                        style={{
                          backgroundColor: isFuture
                            ? 'var(--surface-highest)'
                            : step.status === 'Resolved'
                              ? 'var(--positive-container)'
                              : 'var(--primary-container)',
                          color: isFuture
                            ? 'var(--on-surface-variant)'
                            : step.status === 'Resolved'
                              ? 'var(--on-positive-container)'
                              : 'var(--on-primary-container)',
                        }}
                      >
                        {index + 1}
                      </span>
                      {!isLast && (
                        <span
                          className="w-0.5 h-4 my-0.5"
                          style={{
                            backgroundColor:
                              index < activeStepIdx ? 'var(--primary)' : 'var(--outline-variant)',
                            opacity: index < activeStepIdx ? 0.65 : 0.4,
                          }}
                        />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex items-center justify-between gap-1.5 min-h-5 pb-1">
                      <span className="inline-flex items-center gap-1.5 text-xs truncate">
                        {isCurrent && (
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0 animate-pulse-dot"
                            style={{ backgroundColor: 'var(--primary)' }}
                          />
                        )}
                        <span
                          className={`truncate ${isCurrent ? 'font-semibold' : 'font-medium'}`}
                          style={{
                            color: isFuture ? 'var(--on-surface-variant)' : 'var(--on-surface)',
                            opacity: isFuture ? 0.55 : 1,
                          }}
                        >
                          {STATUS_LABELS[step.status]}
                        </span>
                      </span>
                      <span
                        className="text-[11px] tabular-nums shrink-0"
                        style={{
                          color: 'var(--on-surface-variant)',
                          opacity: isFuture ? 0.4 : 0.8,
                        }}
                      >
                        {formatEventTime(step.at)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Admin Single-Step Linear Update Footer */}
          {isAdmin && (
            <div
              className="pt-3 space-y-2.5 shrink-0"
              style={{ borderTop: '1px solid var(--outline-variant)' }}
            >
              <div className="grid grid-cols-5 gap-1" aria-hidden="true">
                {CANONICAL_STATUSES.map((st, idx) => (
                  <span
                    key={st}
                    className="h-1 rounded-full transition-colors"
                    style={{
                      backgroundColor:
                        idx <= activeStepIdx ? 'var(--primary)' : 'var(--outline-variant)',
                      opacity: idx <= activeStepIdx ? 1 : 0.45,
                    }}
                  />
                ))}
              </div>

              {nextStatus ? (
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={handleAdvanceStatus}
                  className="w-full h-10 rounded-xl text-xs font-semibold transition-opacity disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  {updatingStatus ? 'Updating…' : `Mark as ${STATUS_LABELS[nextStatus]}`}
                </button>
              ) : (
                <p
                  className="flex items-center gap-1.5 text-[11px]"
                  style={{ color: 'var(--on-surface-variant)' }}
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Resolved · Locked</span>
                </p>
              )}

              {statusError && (
                <p role="alert" className="text-[11px]" style={{ color: 'var(--error)' }}>
                  {statusError}
                </p>
              )}
            </div>
          )}
        </section>

        {/* BENTO TILE 3: Full-Height Real-Time Conversation (Spans Both Rows on Laptop) */}
        <section
          aria-labelledby="conversation-heading"
          className="mx-3.5 sm:mx-0 rounded-[26px] p-4 flex flex-col gap-3 min-h-[340px] lg:min-h-0 lg:h-full lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:row-span-2"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <div className="flex items-center justify-between shrink-0">
            <h2
              id="conversation-heading"
              className="text-xs font-semibold uppercase tracking-widest"
              style={{ color: 'var(--primary)' }}
            >
              Conversation
            </h2>
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
              {replies.length}
            </span>
          </div>

          <div
            className="scroll-pane flex-1 min-h-0 rounded-2xl p-3"
            style={{ backgroundColor: 'var(--surface)' }}
          >
            {chatItems.length === 0 ? (
              <div className="h-full flex items-center justify-center py-8">
                <p className="text-center text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                  {isAdmin
                    ? 'Ask the reporter for details or post an update.'
                    : isReporter
                      ? 'Admin updates appear here.'
                      : 'No replies yet.'}
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {hiddenCount > 0 && !showAllReplies && (
                  <div className="text-center pb-2">
                    <button
                      type="button"
                      onClick={() => setShowAllReplies(true)}
                      className="text-xs font-semibold cursor-pointer"
                      style={{ color: 'var(--primary)' }}
                    >
                      Show {hiddenCount} earlier
                    </button>
                  </div>
                )}

                {visibleChatItems.map((item) => {
                  const isOwnSender = Boolean(profile && item.reply.senderId === profile.id);
                  const initial = item.reply.senderName.trim()[0]?.toUpperCase() || '?';
                  return (
                    <div key={item.reply.id}>
                      {item.dayLabel && (
                        <div className="text-center py-1.5">
                          <span
                            className="text-[10px] font-medium"
                            style={{ color: 'var(--on-surface-variant)', opacity: 0.72 }}
                          >
                            {item.dayLabel}
                          </span>
                        </div>
                      )}

                      <div
                        className={`flex items-end gap-2 ${item.isMine ? 'justify-end' : 'justify-start'} ${
                          item.showSender ? 'mt-2' : 'mt-0.5'
                        }`}
                      >
                        {!item.isMine && (
                          <div className="w-6 shrink-0">
                            {item.isGroupEnd && (
                              <span
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold"
                                style={{
                                  backgroundColor: item.reply.isAdmin
                                    ? 'var(--primary-container)'
                                    : 'var(--secondary-container)',
                                  color: item.reply.isAdmin
                                    ? 'var(--on-primary-container)'
                                    : 'var(--on-secondary-container)',
                                }}
                              >
                                {initial}
                              </span>
                            )}
                          </div>
                        )}

                        <div
                          className={`flex flex-col max-w-[82%] ${item.isMine ? 'items-end' : 'items-start'}`}
                        >
                          {item.showSender && (
                            <div className="flex items-center gap-1 px-1 mb-0.5 text-[11px]">
                              <span className="font-medium" style={{ color: 'var(--on-surface-variant)' }}>
                                {isOwnSender ? 'You' : item.reply.senderName}
                              </span>
                              {item.reply.isAdmin && (
                                <span className="font-semibold" style={{ color: 'var(--primary)' }}>
                                  · Admin
                                </span>
                              )}
                            </div>
                          )}

                          <div
                            className="px-3 py-1.5 text-sm leading-relaxed whitespace-pre-wrap break-words"
                            style={{
                              backgroundColor: item.isMine
                                ? 'var(--primary)'
                                : 'var(--surface-high)',
                              color: item.isMine ? 'var(--on-primary)' : 'var(--on-surface)',
                              borderRadius: item.isMine
                                ? `16px 16px ${item.isGroupEnd ? '4px' : '16px'} 16px`
                                : `16px 16px 16px ${item.isGroupEnd ? '4px' : '16px'}`,
                            }}
                          >
                            {item.reply.message}
                          </div>

                          {item.isGroupEnd && (
                            <span
                              className="px-1 mt-0.5 text-[10px]"
                              style={{ color: 'var(--on-surface-variant)', opacity: 0.65 }}
                            >
                              {formatShortTime(item.reply.createdAt)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {replyError && (
            <p role="alert" className="text-xs shrink-0" style={{ color: 'var(--error)' }}>
              {replyError}
            </p>
          )}

          {canReply ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendReply();
              }}
              className="flex items-end gap-2 shrink-0"
            >
              <label htmlFor="reply-composer" className="visually-hidden">
                Reply message
              </label>
              <textarea
                id="reply-composer"
                name="reply"
                rows={1}
                maxLength={500}
                value={draft}
                disabled={sendingReply}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (replyError) setReplyError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleSendReply();
                  }
                }}
                placeholder={isAdmin ? 'Reply…' : 'Write a reply…'}
                className="flex-1 resize-none rounded-full px-4 py-2.5 text-sm outline-none max-h-24"
                style={{
                  backgroundColor: 'var(--surface-high)',
                  color: 'var(--on-surface)',
                }}
              />
              <button
                type="submit"
                disabled={!draft.trim() || sendingReply}
                aria-label="Send reply"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-45 cursor-pointer"
                style={{
                  backgroundColor: draft.trim() ? 'var(--primary)' : 'var(--surface-highest)',
                  color: draft.trim() ? 'var(--on-primary)' : 'var(--on-surface-variant)',
                }}
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <p className="text-[11px] shrink-0" style={{ color: 'var(--on-surface-variant)' }}>
              Public thread between admins and reporter.
            </p>
          )}
        </section>

        {/* BENTO TILE 4: Description & Reporter/Date Meta */}
        <section
          aria-label="Issue description"
          className="mx-3.5 sm:mx-0 rounded-[26px] p-4 sm:p-5 flex flex-col justify-between gap-3 min-h-0 lg:col-span-4 lg:col-start-1 lg:row-start-2"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <div className="scroll-pane flex-1 min-h-0">
            <p className="text-sm sm:text-[15px] leading-relaxed">
              {issue.description || issue.title}
            </p>
          </div>

          <div
            className="flex flex-wrap items-center gap-2 pt-3 shrink-0"
            style={{ borderTop: '1px solid var(--outline-variant)' }}
          >
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--surface-container)' }}
            >
              <UserIcon className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              <span className="truncate max-w-[140px]">{reporterDisplay}</span>
            </span>

            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium tabular-nums"
              style={{ backgroundColor: 'var(--surface-container)' }}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              {formatDateOnly(issue.createdAt)}
            </span>
          </div>
        </section>

        {/* BENTO TILE 5: Full-Bleed Live Google Map + Floating Address Bar */}
        <section
          aria-label="Issue location"
          className="mx-3.5 sm:mx-0 relative rounded-[26px] overflow-hidden min-h-[210px] lg:min-h-0 lg:h-full lg:col-span-4 lg:col-start-5 lg:row-start-2"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <MiniMapPreview lat={issue.latitude} lng={issue.longitude} />

          <Link
            to={`/map?lat=${issue.latitude}&lng=${issue.longitude}&ticket=${encodeURIComponent(issue.ticketId)}`}
            aria-label="Open issue location on full map"
            className="absolute inset-0 z-10 flex flex-col justify-between p-3"
          >
            <div className="flex justify-end">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--surface) 92%, transparent)',
                  color: 'var(--primary)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                Map
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </span>
            </div>

            <div
              className="flex items-center gap-2.5 rounded-2xl px-3 py-2 shadow-sm backdrop-blur-md"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--surface) 92%, transparent)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <MapPin className="h-4 w-4 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{issue.locationName || 'Pinned Location'}</p>
                <p className="text-[10px] tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                  {issue.latitude.toFixed(5)}, {issue.longitude.toFixed(5)}
                </p>
              </div>
            </div>
          </Link>
        </section>
      </div>
    </div>
  );
}
