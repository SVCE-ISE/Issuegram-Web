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
import { AdminPanelDialog } from '../components/AdminPanelDialog';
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
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);

  const avatarInputId = useId();

  const myIssues = useMemo(
    () => (profile ? issues.filter((i) => i.reporterId === profile.id) : []),
    [issues, profile],
  );

  const adminCounts = useMemo(() => {
    let open = 0;
    let ack = 0;
    let assigned = 0;
    let resolved = 0;
    for (const issue of issues) {
      if (issue.status === 'Open' || issue.status === 'Reopened') open++;
      else if (issue.status === 'Acknowledged') ack++;
      else if (issue.status === 'Assigned' || issue.status === 'InProgress') assigned++;
      else if (issue.status === 'Resolved') resolved++;
    }
    return { open, ack, assigned, resolved };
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
    if (!deletingIssue) return;
    const id = deletingIssue.ticketId;
    setDeletingIssue(null);
    setBusy(true);
    try {
      await deleteIssue(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete issue.');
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
    <div
      className="max-w-5xl mx-auto py-4 md:py-6 space-y-6"
      style={{ paddingInline: 'var(--page-gutter)' }}
    >
      {/* Mobile Header */}
      <div className="relative flex md:hidden items-center justify-center h-11">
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
          className="rounded-2xl px-4 py-3 text-sm flex items-center justify-between gap-2"
          style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
        >
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-xs font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Adaptive 2-Column Split on Desktop (>=1024px) */}
      <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-6 lg:gap-8 items-start">
        {/* Left Column: Identity, Appearance & Account Actions */}
        <div className="space-y-5 min-w-0 lg:sticky lg:top-6">
          {/* Avatar & Identity Card */}
          <section
            className="rounded-[28px] p-6 flex flex-col items-center text-center space-y-2.5"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <input
              id={avatarInputId}
              type="file"
              accept="image/*"
              className="visually-hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleAvatarUpload(file);
              }}
            />
            <label
              htmlFor={avatarInputId}
              className="relative group h-24 w-24 rounded-full overflow-hidden cursor-pointer"
              style={{
                backgroundColor: 'var(--surface-container)',
                border: '2px solid var(--outline-variant)',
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

            <div className="flex flex-wrap items-center justify-center gap-2">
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
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase"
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
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium cursor-pointer"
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

          {/* Appearance Settings (3-state System / Light / Dark) */}
          <section className="space-y-2">
            <h2 className="text-sm font-semibold px-1">Appearance</h2>
            <div
              className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              {themeOptions.map(({ value, label, icon: Icon }) => {
                const active = preference === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPreference(value)}
                    className="flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 text-xs font-semibold transition-colors cursor-pointer"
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
            </div>
          </section>

          {/* Unified Minimalist Account Actions Card */}
          <section
            className="rounded-3xl overflow-hidden"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            {canOpenAdminPanel && (
              <>
                <button
                  type="button"
                  onClick={() => setAdminPanelOpen(true)}
                  className="w-full flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-start cursor-pointer"
                  style={{ color: 'var(--primary)' }}
                >
                  <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">Admin Management Panel</span>
                  <ChevronRight className="h-4 w-4 opacity-60" aria-hidden="true" />
                </button>
                <hr className="mx-4 border-0 h-px" style={{ backgroundColor: 'var(--outline-variant)', opacity: 0.45 }} />
              </>
            )}

            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="w-full flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-start cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
              <span className="flex-1">Privacy Policy</span>
              <ChevronRight className="h-4 w-4 opacity-50" aria-hidden="true" />
            </button>

            <hr className="mx-4 border-0 h-px" style={{ backgroundColor: 'var(--outline-variant)', opacity: 0.45 }} />

            <button
              type="button"
              disabled={busy}
              onClick={() => signOut()}
              className="w-full flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-start cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
              <span className="flex-1">Sign Out</span>
            </button>

            <hr className="mx-4 border-0 h-px" style={{ backgroundColor: 'var(--outline-variant)', opacity: 0.45 }} />

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setModalError(null);
                setDeleteAccountOpen(true);
              }}
              className="w-full flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-start cursor-pointer"
              style={{ color: 'var(--error)' }}
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">Delete Account</span>
            </button>
          </section>
        </div>

        {/* Right Column: Stats + Issues List */}
        <div className="space-y-6 min-w-0">
          {/* Metrics */}
          {profile.isAdmin ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Open', count: adminCounts.open, tone: 'var(--error-container)' },
                { label: 'Acknowledged', count: adminCounts.ack, tone: 'var(--primary-container)' },
                { label: 'Assigned', count: adminCounts.assigned, tone: 'var(--secondary-container)' },
                { label: 'Resolved', count: adminCounts.resolved, tone: 'var(--positive-container)' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl p-4 space-y-1.5"
                  style={{
                    backgroundColor: 'var(--surface-low)',
                    border: '1px solid var(--outline-variant)',
                  }}
                >
                  <span
                    className="inline-block h-2 w-7 rounded-full"
                    style={{ backgroundColor: stat.tone }}
                  />
                  <p className="text-2xl font-bold tabular-nums">{stat.count}</p>
                  <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div
                className="rounded-3xl p-5"
                style={{
                  backgroundColor: 'var(--surface-low)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                <p className="text-2xl font-bold tabular-nums">{myIssues.length}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
                  Reported Issues
                </p>
              </div>
              <div
                className="rounded-3xl p-5"
                style={{
                  backgroundColor: 'var(--surface-low)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                <p className="text-2xl font-bold tabular-nums">{solvedCount}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
                  Solved Issues
                </p>
              </div>
            </div>
          )}

          {/* Posted Issues (or Community Overview for Admins) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-semibold">
                {profile.isAdmin ? 'All Civic Reports' : 'Posted Issues'}
              </h2>
              <span className="text-xs tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                {displayedIssues.length}
              </span>
            </div>

            {displayedIssues.length === 0 ? (
              <div
                className="rounded-3xl p-10 text-center space-y-2.5"
                style={{
                  backgroundColor: 'var(--surface-low)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                <p className="text-sm" style={{ color: 'var(--on-surface-variant)' }}>
                  {profile.isAdmin
                    ? 'No civic issues have been reported yet.'
                    : "You haven't posted any civic reports yet."}
                </p>
                <Link
                  to="/report"
                  className="inline-block text-sm font-semibold"
                  style={{ color: 'var(--primary)' }}
                >
                  Report an issue
                </Link>
              </div>
            ) : (
              <div className="space-y-1.5">
                {displayedIssues.map((issue, idx) => {
                  const isResolved = issue.status === 'Resolved';
                  const canManage = profile.isAdmin || issue.reporterId === profile.id;
                  const radius =
                    displayedIssues.length === 1
                      ? '24px'
                      : idx === 0
                        ? '24px 24px 8px 8px'
                        : idx === displayedIssues.length - 1
                          ? '8px 8px 24px 24px'
                          : '8px';

                  return (
                    <div
                      key={issue.ticketId}
                      className="flex items-center gap-3 p-3.5"
                      style={{
                        backgroundColor: 'var(--surface-low)',
                        border: '1px solid var(--outline-variant)',
                        borderRadius: radius,
                      }}
                    >
                      <Link
                        to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                        className="flex items-center gap-3 flex-1 min-w-0"
                      >
                        <div
                          className="h-14 w-14 rounded-xl overflow-hidden shrink-0"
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
                            style={{ color: 'var(--on-surface-variant)', opacity: 0.78 }}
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
                            onClick={() => openEditIssue(issue)}
                            aria-label={`Edit ${issue.title}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer"
                            style={{ color: 'var(--on-surface-variant)' }}
                          >
                            <Edit3 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingIssue(issue)}
                            aria-label={`Delete ${issue.title}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer"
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
        onClose={() => setDeletingIssue(null)}
        title="Delete report?"
        subtitle={deletingIssue ? `#${deletingIssue.ticketId} — ${deletingIssue.title}` : undefined}
      >
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            autoFocus
            onClick={() => setDeletingIssue(null)}
            className="rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDeleteIssue}
            className="rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--error)', color: 'var(--on-primary)' }}
          >
            Delete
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
          setModalError(null);
          setDeleteAccountOpen(false);
        }}
        title="Delete your account?"
        subtitle="This permanently removes your Issuegram profile and authentication account and signs you out."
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
            onClick={() => {
              setModalError(null);
              setDeleteAccountOpen(false);
            }}
            className="rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDeleteAccount}
            className="rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--error)', color: 'var(--on-primary)' }}
          >
            {busy ? 'Deleting…' : 'Delete Account'}
          </button>
        </div>
      </ModalDialog>

      {canOpenAdminPanel && (
        <AdminPanelDialog
          open={adminPanelOpen}
          onClose={() => setAdminPanelOpen(false)}
          defaultUid={profile.id}
        />
      )}
    </div>
  );
}
