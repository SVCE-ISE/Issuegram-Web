import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  Calendar,
  Check,
  ExternalLink,
  Lock,
  MapPin,
  MessageSquare,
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
import { ModalDialog } from '../components/ModalDialog';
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

const SHORT_STATUS_LABELS: Record<IssueStatus, string> = {
  Open: 'Open',
  Acknowledged: 'Ack',
  Assigned: 'Assigned',
  InProgress: 'Active',
  Resolved: 'Resolved',
  Reopened: 'Reopened',
};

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

function buildChatItems(
  replies: IssueReply[],
  currentUserId: string | null,
  viewerIsAdmin: boolean,
): ChatItem[] {
  const sorted = [...replies].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const isSideRight = (r: IssueReply) =>
    currentUserId ? r.senderId === currentUserId : viewerIsAdmin ? r.isAdmin : !r.isAdmin;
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
    if (idx > activeIdx) return { status, at: null };
    if (completed.has(status)) return { status, at: completed.get(status) || issue.createdAt };
    return { status, at: issue.updatedAt || issue.createdAt };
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
  const [confirmResolveOpen, setConfirmResolveOpen] = useState(false);

  const [draft, setDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [showAllReplies, setShowAllReplies] = useState(false);
  const [copied, setCopied] = useState(false);
  const [liking, setLiking] = useState(false);
  const [likeError, setLikeError] = useState<string | null>(null);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const prevReplyCountRef = useRef(0);

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/');
  };

  useEffect(() => {
    setLoading(true);
    setIssue(null);
    setReplies([]);
    setDraft('');
    setConfirmResolveOpen(false);
    setShowAllReplies(false);
    setReplyError(null);
    setStatusError(null);
    setLikeError(null);
    setResolvedReporterName(null);
    prevReplyCountRef.current = 0;

    const unsubIssue = subscribeIssueById(
      ticketId,
      (docIssue) => {
        setIssue(docIssue);
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );
    const unsubReplies = subscribeReplies(ticketId, setReplies, () => {});
    return () => {
      unsubIssue();
      unsubReplies();
    };
  }, [ticketId]);

  useEffect(() => {
    if (replies.length > prevReplyCountRef.current && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
    prevReplyCountRef.current = replies.length;
  }, [replies.length]);

  useEffect(() => {
    if (!issue || !profile) return;
    let cancelled = false;
    if (isGenericReporterName(issue.authorName) && issue.reporterId) {
      resolveUserDisplayName(issue.reporterId).then((name) => {
        if (!cancelled && name) setResolvedReporterName(name);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [issue, profile]);

  const isAdmin = profile?.isAdmin === true;
  const isReporter = Boolean(profile && issue && issue.reporterId === profile.id);
  const canReply = isAdmin || isReporter;
  const isLiked = Boolean(profile && issue && issue.confirmedUserIds.includes(profile.id));

  const timeline = useMemo(() => (issue ? buildTimeline(issue) : []), [issue]);
  const activeStepIdx = issue ? statusTimelineIndex(issue.status) : 0;
  const activeStepTime =
    issue?.status === 'Reopened'
      ? issue.updatedAt || issue.createdAt
      : (timeline[activeStepIdx]?.at ?? issue?.updatedAt ?? issue?.createdAt ?? null);
  const nextStatus = issue ? nextLinearStatus(issue.status) : null;

  const chatItems = useMemo(
    () => buildChatItems(replies, profile?.id ?? null, isAdmin),
    [replies, profile?.id, isAdmin],
  );
  const hiddenCount = Math.max(0, chatItems.length - CHAT_INITIAL_VISIBLE);
  const visibleChatItems =
    showAllReplies || hiddenCount === 0 ? chatItems : chatItems.slice(-CHAT_INITIAL_VISIBLE);

  const handleLike = async () => {
    if (!issue || !profile || liking) return;
    setLiking(true);
    setLikeError(null);
    try {
      await toggleIssueLike(issue.ticketId, profile.id);
    } catch {
      setLikeError("Couldn't update like. Please try again.");
    } finally {
      setLiking(false);
    }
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
          onClick={goBack}
          className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium cursor-pointer"
          style={{ backgroundColor: 'var(--surface-container)' }}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </button>
        <div
          className="rounded-3xl p-10 text-center"
          style={{ backgroundColor: 'var(--surface-low)' }}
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
    <div className="lg:h-dvh lg:overflow-hidden lg:w-full lg:max-w-[1600px] lg:mx-auto sm:p-5 xl:p-6">
      {/*
        Calm 16:9 Bento Grid (>= 1024px) — locked strictly to 100dvh with soft tonal elevation & zero harsh borders:
        - Left (7/12):  Row 1 (1.3fr) Cinema Hero Photo (absolute inset-0 so portrait photos never blow out height)
                        Row 2 (0.7fr) Equal 50/50 Description + Live Google Map
        - Right (5/12): Compact Horizontal 5-Step Status + Seamless Full-Height Conversation
      */}
      <div className="flex flex-col gap-5 lg:h-full lg:min-h-0 lg:grid lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)] lg:gap-5">
        {/* LEFT COLUMN (7 cols): Locked 2-Row Bento on desktop; unwraps on mobile for Hero -> Description -> Status -> Location -> Chats */}
        <div className="contents lg:col-span-7 lg:h-full lg:min-h-0 lg:grid lg:grid-rows-[minmax(0,1.28fr)_minmax(0,0.72fr)] lg:gap-5">
          {/* BENTO 1: Cinema Hero Photo (strictly bounded inside row 1) */}
          <article
            className="order-1 lg:order-none relative overflow-hidden h-[300px] sm:h-[360px] sm:rounded-[28px] lg:h-full lg:min-h-0"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            {issue.photoUri ? (
              <img
                src={issue.photoUri}
                alt={issue.title}
                fetchPriority="high"
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <div
                className="h-full w-full flex items-center justify-center text-sm"
                style={{ color: 'var(--on-surface-variant)' }}
              >
                No photo
              </div>
            )}

            {/* Soft Glass Action Bar */}
            <div className="relative z-10 flex items-center justify-between p-4">
              <button
                type="button"
                onClick={goBack}
                aria-label="Go back"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md transition-colors hover:bg-black/80 cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLike}
                  disabled={liking}
                  aria-pressed={isLiked}
                  aria-label={isLiked ? 'Unlike issue' : 'Like issue'}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 backdrop-blur-md transition-colors disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: isLiked ? 'var(--primary)' : 'rgba(7,12,13,0.68)',
                    color: isLiked ? 'var(--on-primary)' : '#ffffff',
                  }}
                >
                  <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                  <span className="text-xs font-semibold tabular-nums">{issue.likes}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Share issue"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md transition-colors cursor-pointer"
                  style={{
                    backgroundColor: copied ? 'var(--positive)' : 'rgba(7,12,13,0.68)',
                    color: copied ? 'var(--on-positive)' : '#ffffff',
                  }}
                >
                  {copied ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {likeError && (
              <div
                role="alert"
                className="relative z-10 mx-4 rounded-xl px-3 py-1.5 text-xs font-medium backdrop-blur-md"
                style={{
                  backgroundColor: 'var(--error-container)',
                  color: 'var(--on-error-container)',
                }}
              >
                {likeError}
              </div>
            )}

            {/* Gentle Bottom Gradient & Title */}
            <div
              className="absolute bottom-0 inset-x-0 z-10 p-5 pt-20"
              style={{
                background:
                  'linear-gradient(to top, rgba(7,12,13,0.92) 0%, rgba(7,12,13,0.56) 60%, transparent 100%)',
              }}
            >
              <div className="flex items-center gap-2 mb-1.5">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md"
                  style={{
                    backgroundColor: isResolved
                      ? 'color-mix(in srgb, var(--positive-container) 92%, transparent)'
                      : 'color-mix(in srgb, var(--surface) 90%, transparent)',
                    color: isResolved ? 'var(--on-positive-container)' : 'var(--on-surface)',
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary)' }}
                  />
                  {STATUS_LABELS[issue.status]}
                </span>
                <span className="text-xs text-white/90 font-medium">
                  #{issue.ticketId} · {issue.category}
                </span>
              </div>
              <h1 className="text-xl xl:text-2xl font-semibold text-white leading-snug line-clamp-2">
                {issue.title}
              </h1>
            </div>
          </article>

          {/* BOTTOM ROW: Calm 50/50 Bento Pair (Description + Live Map) */}
          <div className="contents lg:grid lg:grid-cols-2 lg:gap-5 lg:h-full lg:min-h-0">
            {/* BENTO 2: Description & Quiet Metadata */}
            <section
              aria-label="Description"
              className="order-2 lg:order-none mx-4 sm:mx-0 rounded-[28px] p-5 flex flex-col justify-between gap-3 min-h-[150px] lg:min-h-0 lg:h-full"
              style={{ backgroundColor: 'var(--surface-low)' }}
            >
              <div className="scroll-pane flex-1 min-h-0">
                <p
                  className="text-sm sm:text-[15px] leading-relaxed"
                  style={{ color: 'var(--on-surface)' }}
                >
                  {issue.description || issue.title}
                </p>
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs shrink-0"
                style={{ color: 'var(--on-surface-variant)' }}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <UserIcon className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                  <span className="truncate max-w-[140px]">{reporterDisplay}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums shrink-0">
                  <Calendar className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                  {formatDateOnly(issue.createdAt)}
                </span>
              </div>
            </section>

            {/* BENTO 3: Full-Bleed Live Google Map */}
            <section
              aria-label="Location"
              className="order-4 lg:order-none mx-4 sm:mx-0 relative rounded-[28px] overflow-hidden min-h-[180px] lg:min-h-0 lg:h-full"
              style={{ backgroundColor: 'var(--surface-low)' }}
            >
              <div className="absolute inset-0">
                <MiniMapPreview lat={issue.latitude} lng={issue.longitude} />
              </div>

              <Link
                to={`/map?lat=${issue.latitude}&lng=${issue.longitude}&ticket=${encodeURIComponent(issue.ticketId)}`}
                aria-label="Open issue on map"
                className="absolute inset-0 z-10 flex flex-col justify-between px-3 pt-3 pb-7"
              >
                <div className="flex justify-end">
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium backdrop-blur-md"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--surface) 88%, transparent)',
                      color: 'var(--on-surface)',
                    }}
                  >
                    Map
                    <ExternalLink className="h-3 w-3 opacity-75" aria-hidden="true" />
                  </span>
                </div>

                <div
                  className="flex items-center gap-2 rounded-2xl px-3 py-2 backdrop-blur-md"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--surface) 88%, transparent)',
                  }}
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  <p className="text-xs font-medium truncate">
                    {issue.locationName || `${issue.latitude.toFixed(4)}, ${issue.longitude.toFixed(4)}`}
                  </p>
                </div>
              </Link>
            </section>
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): Calm Status Card + Seamless Full-Height Chats */}
        <div className="contents lg:flex lg:flex-col lg:gap-5 lg:min-w-0 lg:col-span-5 lg:h-full lg:min-h-0">
          {/* BENTO 4: Calm Horizontal 5-Step Status */}
          <section
            aria-labelledby="status-heading"
            className="order-3 lg:order-none mx-4 sm:mx-0 rounded-[28px] p-5 space-y-3.5 shrink-0"
            style={{ backgroundColor: 'var(--surface-low)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${isResolved ? '' : 'animate-pulse-dot'}`}
                  style={{ backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary)' }}
                />
                <h2 id="status-heading" className="text-sm font-semibold">
                  {STATUS_LABELS[issue.status]}
                </h2>
              </div>
              <span className="text-xs tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                {formatEventTime(activeStepTime)}
              </span>
            </div>

            <ol className="grid grid-cols-5 gap-1.5" aria-label="Status timeline">
              {timeline.map((step, idx) => {
                const done = idx <= activeStepIdx;
                const current = idx === activeStepIdx;
                const resolvedStep = step.status === 'Resolved' && done;
                return (
                  <li key={step.status} className="flex flex-col items-center gap-1.5 min-w-0">
                    <span
                      className="w-full h-1.5 rounded-full transition-colors"
                      style={{
                        backgroundColor: resolvedStep
                          ? 'var(--positive)'
                          : done
                            ? 'var(--primary)'
                            : 'var(--outline-variant)',
                      }}
                    />
                    <span
                      className={`text-[11px] truncate max-w-full ${current ? 'font-semibold' : 'font-normal'}`}
                      style={{
                        color: done ? 'var(--on-surface)' : 'var(--on-surface-variant)',
                      }}
                      title={`${STATUS_LABELS[step.status]} · ${formatEventTime(step.at)}`}
                    >
                      {SHORT_STATUS_LABELS[step.status]}
                    </span>
                  </li>
                );
              })}
            </ol>

            {isAdmin && (
              <div className="pt-0.5">
                {nextStatus ? (
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => {
                      if (nextStatus === 'Resolved') {
                        setConfirmResolveOpen(true);
                      } else {
                        handleAdvanceStatus();
                      }
                    }}
                    className="w-full h-10 rounded-full text-xs font-semibold transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--primary-container)',
                      color: 'var(--on-primary-container)',
                    }}
                  >
                    {updatingStatus ? 'Updating…' : `Mark as ${STATUS_LABELS[nextStatus]}`}
                  </button>
                ) : (
                  <p
                    className="flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--surface-container)',
                      color: 'var(--on-surface-variant)',
                    }}
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Resolved · Locked</span>
                  </p>
                )}

                {statusError && (
                  <p role="alert" className="text-xs mt-2" style={{ color: 'var(--error)' }}>
                    {statusError}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* BENTO 5: Seamless Borderless Chats (Zero Box-Inside-Box) */}
          <section
            aria-labelledby="chats-heading"
            className="order-5 lg:order-none mx-4 sm:mx-0 rounded-[28px] p-5 flex flex-col gap-3 min-h-[280px] lg:min-h-0 lg:flex-1"
            style={{ backgroundColor: 'var(--surface-low)' }}
          >
            <div className="flex items-center justify-between shrink-0">
              <h2 id="chats-heading" className="text-sm font-semibold">
                Chats
              </h2>
              <span className="text-xs tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                {replies.length}
              </span>
            </div>

            <div ref={chatScrollRef} className="scroll-pane flex-1 min-h-0 pe-1">
              {chatItems.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 py-8">
                  <MessageSquare
                    className="h-5 w-5 opacity-45"
                    style={{ color: 'var(--on-surface-variant)' }}
                    aria-hidden="true"
                  />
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
                          <div className="text-center py-2">
                            <span
                              className="text-[11px] font-medium"
                              style={{ color: 'var(--on-surface-variant)' }}
                            >
                              {item.dayLabel}
                            </span>
                          </div>
                        )}

                        <div
                          className={`flex items-end gap-2 ${item.isMine ? 'justify-end' : 'justify-start'} ${
                            item.showSender ? 'mt-2.5' : 'mt-0.5'
                          }`}
                        >
                          {!item.isMine && (
                            <div className="w-7 shrink-0">
                              {item.isGroupEnd && (
                                <span
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold"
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
                              className="px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap break-words"
                              style={{
                                backgroundColor: item.isMine
                                  ? 'var(--primary-container)'
                                  : 'var(--surface-container)',
                                color: item.isMine
                                  ? 'var(--on-primary-container)'
                                  : 'var(--on-surface)',
                                borderRadius: item.isMine
                                  ? `18px 18px ${item.isGroupEnd ? '4px' : '18px'} 18px`
                                  : `18px 18px 18px ${item.isGroupEnd ? '4px' : '18px'}`,
                              }}
                            >
                              {item.reply.message}
                            </div>

                            {item.isGroupEnd && (
                              <span
                                className="px-1 mt-0.5 text-[10px]"
                                style={{ color: 'var(--on-surface-variant)' }}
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
                className="flex items-end gap-2 pt-1 shrink-0"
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
                    backgroundColor: 'var(--surface-container)',
                    color: 'var(--on-surface)',
                  }}
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sendingReply}
                  aria-label="Send reply"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40 cursor-pointer"
                  style={{
                    backgroundColor: draft.trim() ? 'var(--primary)' : 'var(--surface-high)',
                    color: draft.trim() ? 'var(--on-primary)' : 'var(--on-surface-variant)',
                  }}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            ) : (
              <p className="text-xs shrink-0" style={{ color: 'var(--on-surface-variant)' }}>
                Public thread between admins and reporter.
              </p>
            )}
          </section>
        </div>
      </div>

      <ModalDialog
        open={confirmResolveOpen}
        onClose={() => {
          if (!updatingStatus) setConfirmResolveOpen(false);
        }}
        title="Mark report as Resolved?"
        subtitle={`#${issue.ticketId} — ${issue.title}`}
      >
        <p className="text-sm leading-relaxed" style={{ color: 'var(--on-surface-variant)' }}>
          Resolving permanently locks this report's timeline and notifies the reporter. This cannot be undone.
        </p>
        <div className="flex justify-end gap-2.5 pt-4">
          <button
            type="button"
            disabled={updatingStatus}
            onClick={() => setConfirmResolveOpen(false)}
            className="rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={updatingStatus}
            onClick={async () => {
              await handleAdvanceStatus();
              setConfirmResolveOpen(false);
            }}
            className="rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--positive)', color: 'var(--on-positive)' }}
          >
            {updatingStatus ? 'Resolving…' : 'Mark Resolved'}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
