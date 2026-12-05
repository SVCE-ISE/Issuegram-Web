import { useId, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Edit3,
  Inbox,
  LogOut,
  Monitor,
  Moon,
  Shield,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { deleteIssue, editIssue } from '../lib/firestore';
import { useThemePreference, type ThemePreference } from '../lib/theme';
import { compressImageToDataUri, formatRelativeTime } from '../lib/utils';
import { STATUS_LABELS, type Issue } from '../types/models';
import { ModalDialog } from '../components/ModalDialog';

export function ProfilePage() {
  const navigate = useNavigate();
  const {
    profile,
    canOpenAdminPanel,
    signOut,
    updateDisplayName,
    updateAvatar,
    deleteCurrentAccount,
  } = useAuth();
  const { issues } = useData();
  const { preference, setPreference, systemDark } = useThemePreference();

  const [copiedUid, setCopiedUid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/');
  };

  const [editNameOpen, setEditNameOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const [editingIssue, setEditingIssue] = useState<Issue | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editLocation, setEditLocation] = useState('');

  const [deletingIssue, setDeletingIssue] = useState<Issue | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);

  const avatarInputId = useId();

  const myIssues = useMemo(
    () => (profile ? issues.filter((i) => i.reporterId === profile.id) : []),
    [issues, profile],
  );

  const adminCounts = useMemo(() => {
    let open = 0;
    let ack = 0;
    let assigned = 0;
    let inProgress = 0;
    let resolved = 0;
    for (const issue of issues) {
      if (issue.status === 'Open') open++;
      else if (issue.status === 'Acknowledged' || issue.status === 'Reopened') ack++;
      else if (issue.status === 'Assigned') assigned++;
      else if (issue.status === 'InProgress') inProgress++;
      else if (issue.status === 'Resolved') resolved++;
    }
    return { open, ack, assigned, inProgress, resolved };
  }, [issues]);

  if (!profile) return null;

  const solvedCount = myIssues.filter((i) => i.status === 'Resolved').length;
  const uidPreview =
    profile.id.length > 12 ? `${profile.id.slice(0, 8)}…${profile.id.slice(-4)}` : profile.id;

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(profile.id);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // Clipboard denied
    }
  };

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Choose an image (JPEG, PNG, or WebP).');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const dataUri = await compressImageToDataUri(file, 360, 64_000);
      await updateAvatar(dataUri);
    } catch {
      setErrorMsg('Could not update profile picture.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameDraft.trim();
    if (clean.length < 2 || clean.length > 36) return;
    setBusy(true);
    setModalError(null);
    try {
      await updateDisplayName(clean);
      setEditNameOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to update display name.');
    } finally {
      setBusy(false);
    }
  };

  const openEditIssue = (issue: Issue) => {
    setModalError(null);
    setEditingIssue(issue);
    setEditTitle(issue.title);
    setEditDesc(issue.description);
    setEditLocation(issue.locationName);
  };

  const handleSaveIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIssue) return;
    if (editTitle.trim().length < 3 || editDesc.trim().length < 5) return;
    setBusy(true);
    setModalError(null);
    try {
      await editIssue(editingIssue.ticketId, editTitle, editDesc, editLocation);
      setEditingIssue(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to update issue.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteIssue = async () => {
    if (!deletingIssue || busy) return;
    const id = deletingIssue.ticketId;
    setBusy(true);
    setModalError(null);
    setErrorMsg(null);
    try {
      await deleteIssue(id);
      setDeletingIssue(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to delete issue.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setBusy(true);
    setModalError(null);
    try {
      await deleteCurrentAccount();
      setDeleteAccountOpen(false);
    } catch (err: unknown) {
      const code = (err as { code?: string } | null)?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        setModalError('Google verification was cancelled. Confirm in the popup to delete your account.');
      } else if (code === 'auth/popup-blocked') {
        setModalError('Allow popups to re-verify your Google account, or sign out and sign in again.');
      } else if (code === 'auth/requires-recent-login') {
        setModalError('Please sign out and sign back in recently, then retry account deletion.');
      } else {
        setModalError(
          err instanceof Error
            ? err.message
            : 'Could not delete account. Sign out and sign back in, then try again.',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const themeOptions: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
    { value: 'system', label: `Auto (${systemDark ? 'Dark' : 'Light'})`, icon: Monitor },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
  ];

  const displayedIssues = profile.isAdmin ? issues : myIssues;

  return (
    <div className="lg:h-dvh lg:overflow-hidden lg:w-full lg:max-w-[1600px] lg:mx-auto p-4 sm:p-5 xl:p-6 flex flex-col gap-5">
      {/* Mobile Header */}
      <div className="relative flex md:hidden items-center justify-center h-11 shrink-0">
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          className="absolute left-0 inline-flex h-11 w-11 items-center justify-center rounded-full cursor-pointer"
          style={{ backgroundColor: 'var(--surface-high)', color: 'var(--on-surface)' }}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h1 className="text-base font-semibold">Profile</h1>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl px-4 py-3 text-sm flex items-center justify-between gap-2 shrink-0"
          style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
        >
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-xs font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Calm 16:9 Borderless Bento Grid (>=1024px) */}
      <div className="flex flex-col gap-5 lg:flex-1 lg:min-h-0 lg:grid lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)] lg:gap-5">
        {/* LEFT COLUMN (4 cols): Identity + Theme Switcher + Account Actions */}
        <div className="flex flex-col gap-5 min-w-0 lg:col-span-4 lg:h-full lg:min-h-0">
          {/* BENTO 1: Avatar & Identity */}
          <section
            aria-label="Account profile"
            className="rounded-[28px] p-6 flex flex-col items-center text-center gap-2.5 shrink-0"
            style={{ backgroundColor: 'var(--surface-low)' }}
          >
            <input
              id={avatarInputId}
              type="file"
              accept="image/*"
              disabled={busy}
              className="visually-hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleAvatarUpload(file);
              }}
            />
            <label
              htmlFor={avatarInputId}
              className={`relative group h-24 w-24 rounded-full overflow-hidden ${busy ? 'opacity-60 pointer-events-none' : 'cursor-pointer'}`}
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
              }}
            >
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="h-full w-full flex items-center justify-center text-2xl font-bold">
                  {profile.displayName[0]?.toUpperCase() || 'U'}
                </span>
              )}
              <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                <Camera className="h-5 w-5" aria-hidden="true" />
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setNameDraft(profile.displayName);
                  setEditNameOpen(true);
                }}
                className="text-xl font-bold hover:underline cursor-pointer"
              >
                {profile.displayName}
              </button>
              {profile.isAdmin && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase"
                  style={{
                    backgroundColor: 'var(--primary-container)',
                    color: 'var(--on-primary-container)',
                  }}
                >
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Admin
                </span>
              )}
            </div>

            <p className="text-sm truncate max-w-full" style={{ color: 'var(--on-surface-variant)' }}>
              {profile.email || `@${profile.username}`}
            </p>

            <button
              type="button"
              onClick={handleCopyUid}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--surface-container)',
                color: 'var(--on-surface-variant)',
              }}
            >
              <span>UID: {uidPreview}</span>
              {copiedUid ? (
                <Check className="h-3.5 w-3.5" style={{ color: 'var(--positive)' }} aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              )}
            </button>
          </section>

          {/* BENTO 2: Appearance Segmented Pill */}
          <section
            aria-label="Appearance"
            className="grid grid-cols-3 gap-1.5 p-2 rounded-[24px] shrink-0"
            style={{ backgroundColor: 'var(--surface-low)' }}
          >
            {themeOptions.map(({ value, label, icon: Icon }) => {
              const active = preference === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPreference(value)}
                  className="flex items-center justify-center gap-1.5 rounded-2xl py-2.5 px-2 text-xs font-semibold transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--primary-container)' : 'transparent',
                    color: active ? 'var(--on-primary-container)' : 'var(--on-surface-variant)',
                  }}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </section>

          {/* BENTO 3: Account Actions (stretches cleanly to match right column bottom) */}
          <section
            aria-label="Account actions"
            className="rounded-[28px] p-3 flex flex-col justify-between gap-2 lg:flex-1"
            style={{ backgroundColor: 'var(--surface-low)' }}
          >
            <div className="space-y-1">
              {canOpenAdminPanel && (
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('issuegram:open-admin-panel'))}
                  className="surface-action-hover w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-start cursor-pointer"
                  style={{ color: 'var(--primary)' }}
                >
                  <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">Admin Management Panel</span>
                  <ChevronRight className="h-4 w-4 opacity-60" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setPrivacyOpen(true)}
                className="surface-action-hover w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-start cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
                <span className="flex-1">Privacy Policy</span>
                <ChevronRight className="h-4 w-4 opacity-50" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => signOut()}
                className="surface-action-hover w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-start cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
                <span className="flex-1">Sign Out</span>
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setModalError(null);
                setDeleteAccountOpen(true);
              }}
              className="surface-action-hover w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-start cursor-pointer"
              style={{ color: 'var(--error)' }}
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">Delete Account</span>
            </button>
          </section>
        </div>

        {/* RIGHT COLUMN (8 cols): Metrics Strip + Full-Height Reports Bento */}
        <div className="flex flex-col gap-5 min-w-0 lg:col-span-8 lg:h-full lg:min-h-0">
          {/* BENTO 4: Metrics Strip */}
          {profile.isAdmin ? (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 shrink-0">
              {[
                { label: 'Open', count: adminCounts.open, dot: 'var(--error)' },
                { label: 'Acknowledged', count: adminCounts.ack, dot: 'var(--primary)' },
                { label: 'Assigned', count: adminCounts.assigned, dot: 'var(--secondary)' },
                { label: 'In Progress', count: adminCounts.inProgress, dot: 'var(--primary)' },
                { label: 'Resolved', count: adminCounts.resolved, dot: 'var(--positive)' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-[24px] p-4 sm:p-5 flex flex-col justify-between gap-2.5"
                  style={{ backgroundColor: 'var(--surface-low)' }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: stat.dot }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-medium truncate" style={{ color: 'var(--on-surface-variant)' }}>
                      {stat.label}
                    </span>
                  </div>
                  <p className="text-2xl xl:text-3xl font-bold tabular-nums tracking-tight">{stat.count}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 shrink-0">
              <div
                className="rounded-[24px] p-5 flex flex-col justify-between gap-2"
                style={{ backgroundColor: 'var(--surface-low)' }}
              >
                <span className="text-xs font-medium" style={{ color: 'var(--on-surface-variant)' }}>
                  Reported Issues
                </span>
                <p className="text-3xl font-bold tabular-nums tracking-tight">{myIssues.length}</p>
              </div>
              <div
                className="rounded-[24px] p-5 flex flex-col justify-between gap-2"
                style={{ backgroundColor: 'var(--surface-low)' }}
              >
                <span className="text-xs font-medium" style={{ color: 'var(--on-surface-variant)' }}>
                  Solved Issues
                </span>
                <p className="text-3xl font-bold tabular-nums tracking-tight">{solvedCount}</p>
              </div>
            </div>
          )}

          {/* BENTO 5: Full-Height Reports Tile */}
          <section
            aria-label={profile.isAdmin ? 'All Civic Reports' : 'Posted Issues'}
            className="rounded-[28px] p-5 sm:p-6 flex flex-col gap-4 min-h-[280px] lg:min-h-0 lg:flex-1"
            style={{ backgroundColor: 'var(--surface-low)' }}
          >
            <div className="flex items-center justify-between shrink-0">
              <h2 className="text-sm font-semibold">
                {profile.isAdmin ? 'All Civic Reports' : 'Posted Issues'}
              </h2>
              <span className="text-xs tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                {displayedIssues.length}
              </span>
            </div>

            {displayedIssues.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-10 text-center gap-2.5">
                <span
                  className="inline-flex h-11 w-11 items-center justify-center rounded-2xl"
                  style={{
                    backgroundColor: 'var(--surface-container)',
                    color: 'var(--on-surface-variant)',
                  }}
                >
                  <Inbox className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="text-sm" style={{ color: 'var(--on-surface-variant)' }}>
                  {profile.isAdmin ? 'No civic reports yet.' : "You haven't posted any reports yet."}
                </p>
              </div>
            ) : (
              <div className="scroll-pane flex-1 min-h-0 space-y-2 pe-0.5">
                {displayedIssues.map((issue) => {
                  const isResolved = issue.status === 'Resolved';
                  const canManage = Boolean(issue.reporterId && issue.reporterId === profile.id);

                  return (
                    <div
                      key={issue.ticketId}
                      className="flex items-center gap-3 rounded-2xl p-3"
                      style={{ backgroundColor: 'var(--surface-container)' }}
                    >
                      <Link
                        to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                        className="flex items-center gap-3 flex-1 min-w-0"
                      >
                        <div
                          className="h-12 w-12 rounded-xl overflow-hidden shrink-0"
                          style={{ backgroundColor: 'var(--surface-high)' }}
                        >
                          {issue.photoUri ? (
                            <img
                              src={issue.photoUri}
                              alt={issue.title}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                        </div>

                        <div className="flex-1 min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold truncate">{issue.title}</p>
                          {issue.locationName && (
                            <p
                              className="text-xs truncate"
                              style={{ color: 'var(--on-surface-variant)' }}
                            >
                              {issue.locationName}
                            </p>
                          )}
                          <p
                            className="flex items-center gap-1.5 text-[11px] truncate"
                            style={{ color: 'var(--on-surface-variant)' }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary)',
                              }}
                            />
                            <span className="truncate">
                              {STATUS_LABELS[issue.status]} · #{issue.ticketId} ·{' '}
                              {formatRelativeTime(issue.createdAt)}
                            </span>
                          </p>
                        </div>
                      </Link>

                      {canManage && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditIssue(issue)}
                            aria-label={`Edit ${issue.title}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-40 cursor-pointer"
                            style={{ color: 'var(--on-surface-variant)' }}
                          >
                            <Edit3 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setModalError(null);
                              setDeletingIssue(issue);
                            }}
                            aria-label={`Delete ${issue.title}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-40 cursor-pointer"
                            style={{ color: 'var(--error)' }}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Edit Name Dialog */}
      <ModalDialog
        open={editNameOpen}
        onClose={() => {
          setModalError(null);
          setEditNameOpen(false);
        }}
        title="Edit display name"
      >
        <form onSubmit={handleSaveName} className="space-y-4">
          {modalError && (
            <p
              role="alert"
              className="rounded-xl px-3 py-2 text-xs"
              style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
            >
              {modalError}
            </p>
          )}
          <div>
            <label htmlFor="display-name-input" className="block text-sm font-medium mb-1.5">
              Display name
            </label>
            <input
              id="display-name-input"
              type="text"
              required
              minLength={2}
              maxLength={36}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 outline-none"
              style={{
                backgroundColor: 'var(--surface-container)',
                border: '1px solid var(--outline-variant)',
              }}
            />
            <p className="text-xs mt-1" style={{ color: 'var(--on-surface-variant)' }}>
              2–36 characters.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setEditNameOpen(false);
              }}
              className="rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--surface-container)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || nameDraft.trim().length < 2}
              className="rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
            >
              Save
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Post Dialog */}
      <ModalDialog
        open={Boolean(editingIssue)}
        onClose={() => {
          setModalError(null);
          setEditingIssue(null);
        }}
        title="Edit Report"
        subtitle={editingIssue ? `#${editingIssue.ticketId}` : undefined}
      >
        <form onSubmit={handleSaveIssue} className="space-y-3.5">
          {modalError && (
            <p
              role="alert"
              className="rounded-xl px-3 py-2 text-xs"
              style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
            >
              {modalError}
            </p>
          )}
          <div>
            <label htmlFor="edit-title" className="block text-xs font-medium mb-1">
              Title
            </label>
            <input
              id="edit-title"
              type="text"
              required
              minLength={3}
              maxLength={100}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--surface-container)',
                border: '1px solid var(--outline-variant)',
              }}
            />
          </div>
          <div>
            <label htmlFor="edit-desc" className="block text-xs font-medium mb-1">
              Description
            </label>
            <textarea
              id="edit-desc"
              rows={3}
              required
              minLength={5}
              maxLength={500}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none resize-y"
              style={{
                backgroundColor: 'var(--surface-container)',
                border: '1px solid var(--outline-variant)',
              }}
            />
          </div>
          <div>
            <label htmlFor="edit-loc" className="block text-xs font-medium mb-1">
              Location
            </label>
            <input
              id="edit-loc"
              type="text"
              maxLength={160}
              value={editLocation}
              onChange={(e) => setEditLocation(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--surface-container)',
                border: '1px solid var(--outline-variant)',
              }}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setEditingIssue(null);
              }}
              className="rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--surface-container)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || editTitle.trim().length < 3 || editDesc.trim().length < 5}
              className="rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
            >
              Save
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Delete Post Dialog */}
      <ModalDialog
        open={Boolean(deletingIssue)}
        onClose={() => {
          if (!busy) {
            setModalError(null);
            setDeletingIssue(null);
          }
        }}
        title="Delete report?"
        subtitle={deletingIssue ? `#${deletingIssue.ticketId} — ${deletingIssue.title}` : undefined}
      >
        {modalError && (
          <p
            role="alert"
            className="rounded-xl px-3 py-2 text-xs mb-3"
            style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
          >
            {modalError}
          </p>
        )}
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={() => {
              setModalError(null);
              setDeletingIssue(null);
            }}
            className="rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDeleteIssue}
            className="rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--error)', color: 'var(--on-error)' }}
          >
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </ModalDialog>

      {/* Privacy Policy Dialog */}
      <ModalDialog open={privacyOpen} onClose={() => setPrivacyOpen(false)} title="Privacy Policy">
        <p className="text-sm leading-relaxed" style={{ color: 'var(--on-surface-variant)' }}>
          Issuegram uses your Google account to identify your reports, location access only when you
          tag an issue or view the map, and camera/file access only for photos you choose to attach.
          You can edit or delete your reports and delete your account anytime from Profile.
        </p>
        <div className="flex justify-end pt-4">
          <button
            type="button"
            onClick={() => setPrivacyOpen(false)}
            className="rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
          >
            Close
          </button>
        </div>
      </ModalDialog>

      {/* Delete Account Dialog */}
      <ModalDialog
        open={deleteAccountOpen}
        onClose={() => {
          if (!busy) {
            setModalError(null);
            setDeleteAccountOpen(false);
          }
        }}
        title="Delete your account?"
        subtitle={
          canOpenAdminPanel
            ? 'Warning: deleting the Owner account permanently forfeits Admin Management Panel access and signs you out.'
            : 'This permanently removes your Issuegram profile and authentication account and signs you out.'
        }
      >
        {modalError && (
          <p
            role="alert"
            className="rounded-xl px-3 py-2 text-xs mb-3"
            style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
          >
            {modalError}
          </p>
        )}
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={() => {
              setModalError(null);
              setDeleteAccountOpen(false);
            }}
            className="rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDeleteAccount}
            className="rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--error)', color: 'var(--on-error)' }}
          >
            {busy ? 'Deleting…' : 'Delete Account'}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
