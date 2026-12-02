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
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Shield,
  ShieldCheck,
  Sun,
  Trash2,
  User as UserIcon,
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
    signInWithGoogle,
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
            <UserIcon className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-bold">Sign in to your profile</h1>
          <p className="text-sm" style={{ color: 'var(--on-surface-variant)' }}>
            Manage your reported civic issues, update your profile, and sync with the Issuegram Android app.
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
    if (!file || !file.type.startsWith('image/')) return;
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
    setErrorMsg(null);
    try {
      await updateDisplayName(clean);
      setEditNameOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update display name.');
    } finally {
      setBusy(false);
    }
  };

  const openEditIssue = (issue: Issue) => {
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
    setErrorMsg(null);
    try {
      await editIssue(editingIssue.ticketId, editTitle, editDesc, editLocation);
      setEditingIssue(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update issue.');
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
    setErrorMsg(null);
    try {
      await deleteCurrentAccount();
      setDeleteAccountOpen(false);
    } catch (err) {
      setDeleteAccountOpen(false);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Please sign out and sign in again recently to confirm account deletion.',
      );
    } finally {
      setBusy(false);
    }
  };

  const themeOptions: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
    { value: 'system', label: `System (${systemDark ? 'Dark' : 'Light'})`, icon: Monitor },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
  ];

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-6">
      <div className="relative flex items-center justify-center h-11">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
          aria-label="Back"
          className="absolute left-0 inline-flex h-11 w-11 items-center justify-center rounded-full cursor-pointer"
          style={{ backgroundColor: 'var(--surface-high)', color: 'var(--on-surface)' }}
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-base font-semibold">Profile</h1>
      </div>

      {/* Avatar & Identity Header */}
      <div className="flex flex-col items-center text-center space-y-2.5">
        <input
          id={avatarInputId}
          type="file"
          accept="image/*"
          className="visually-hidden"
          onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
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
            <Camera className="h-5 w-5" />
          </span>
        </label>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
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
              <CheckCircle2 className="h-3 w-3" />
              Admin
            </span>
          )}
        </div>

        <p className="text-sm" style={{ color: 'var(--on-surface-variant)' }}>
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
            <Check className="h-3.5 w-3.5" style={{ color: 'var(--positive)' }} />
          ) : (
            <Copy className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} />
          )}
        </button>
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

      {/* Admin Metrics vs Citizen Metrics + Posted Issues */}
      {profile.isAdmin ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: 'Open', count: adminCounts.open, tone: 'var(--error-container)', fg: 'var(--on-error-container)' },
            { label: 'Acknowledged', count: adminCounts.ack, tone: 'var(--primary-container)', fg: 'var(--on-primary-container)' },
            { label: 'Assigned', count: adminCounts.assigned, tone: 'var(--secondary-container)', fg: 'var(--on-secondary-container)' },
            { label: 'Resolved', count: adminCounts.resolved, tone: 'var(--positive-container)', fg: 'var(--on-positive-container)' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl p-4 space-y-1"
              style={{ backgroundColor: 'var(--surface-low)' }}
            >
              <span
                className="inline-block h-2 w-6 rounded-full"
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
        <>
          <div className="grid grid-cols-2 gap-1.5">
            <div
              className="rounded-s-2xl rounded-e-md p-4"
              style={{ backgroundColor: 'var(--surface-low)' }}
            >
              <p className="text-xl font-bold tabular-nums">{myIssues.length}</p>
              <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                Reported
              </p>
            </div>
            <div
              className="rounded-e-2xl rounded-s-md p-4"
              style={{ backgroundColor: 'var(--surface-low)' }}
            >
              <p className="text-xl font-bold tabular-nums">{solvedCount}</p>
              <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                Solved
              </p>
            </div>
          </div>

          {/* Spacious Minimalist Posted Issues List */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-semibold">Posted Issues</h2>
              <span className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                {myIssues.length}
              </span>
            </div>

            {myIssues.length === 0 ? (
              <div
                className="rounded-2xl p-8 text-center space-y-2.5"
                style={{ backgroundColor: 'var(--surface-low)' }}
              >
                <p className="text-sm" style={{ color: 'var(--on-surface-variant)' }}>
                  You haven't posted any civic reports yet.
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
              <div className="space-y-1">
                {myIssues.map((issue, idx) => {
                  const isResolved = issue.status === 'Resolved';
                  const radius =
                    myIssues.length === 1
                      ? '20px'
                      : idx === 0
                        ? '20px 20px 6px 6px'
                        : idx === myIssues.length - 1
                          ? '6px 6px 20px 20px'
                          : '6px';

                  return (
                    <div
                      key={issue.ticketId}
                      className="flex items-center gap-3 p-3"
                      style={{ backgroundColor: 'var(--surface-low)', borderRadius: radius }}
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

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditIssue(issue)}
                          aria-label={`Edit ${issue.title}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer"
                          style={{ color: 'var(--on-surface-variant)' }}
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingIssue(issue)}
                          aria-label={`Delete ${issue.title}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer"
                          style={{ color: 'var(--error)' }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* Appearance Settings (3-state System / Light / Dark) */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold px-1">Appearance</h2>
        <div
          className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl"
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
                className="flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--primary-container)' : 'transparent',
                  color: active ? 'var(--on-primary-container)' : 'var(--on-surface-variant)',
                }}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Unified Minimalist Account Actions Card */}
      <section
        className="rounded-3xl overflow-hidden"
        style={{ backgroundColor: 'var(--surface-low)' }}
      >
        {canOpenAdminPanel && (
          <>
            <button
              type="button"
              onClick={() => setAdminPanelOpen(true)}
              className="w-full flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-start cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span className="flex-1">Admin Management Panel</span>
              <ChevronRight className="h-4 w-4 opacity-60" />
            </button>
            <hr className="mx-4 border-0 h-px" style={{ backgroundColor: 'var(--outline-variant)', opacity: 0.45 }} />
          </>
        )}

        <button
          type="button"
          onClick={() => setPrivacyOpen(true)}
          className="w-full flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-start cursor-pointer"
        >
          <ShieldCheck className="h-4 w-4 shrink-0 opacity-80" />
          <span className="flex-1">Privacy Policy</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </button>

        <hr className="mx-4 border-0 h-px" style={{ backgroundColor: 'var(--outline-variant)', opacity: 0.45 }} />

        <button
          type="button"
          disabled={busy}
          onClick={() => signOut()}
          className="w-full flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-start cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0 opacity-80" />
          <span className="flex-1">Sign Out</span>
        </button>

        <hr className="mx-4 border-0 h-px" style={{ backgroundColor: 'var(--outline-variant)', opacity: 0.45 }} />

        <button
          type="button"
          disabled={busy}
          onClick={() => setDeleteAccountOpen(true)}
          className="w-full flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-start cursor-pointer"
          style={{ color: 'var(--error)' }}
        >
          <Trash2 className="h-4 w-4 shrink-0" />
          <span className="flex-1">Delete Account</span>
        </button>
      </section>

      {/* Edit Name Dialog */}
      <ModalDialog open={editNameOpen} onClose={() => setEditNameOpen(false)} title="Edit display name">
        <form onSubmit={handleSaveName} className="space-y-4">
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
              onClick={() => setEditNameOpen(false)}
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
        onClose={() => setEditingIssue(null)}
        title="Edit Report"
        subtitle={editingIssue ? `#${editingIssue.ticketId}` : undefined}
      >
        <form onSubmit={handleSaveIssue} className="space-y-3.5">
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
              onClick={() => setEditingIssue(null)}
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
        onClose={() => setDeleteAccountOpen(false)}
        title="Delete your account?"
        subtitle="This permanently removes your Issuegram authentication account and signs you out."
      >
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            autoFocus
            onClick={() => setDeleteAccountOpen(false)}
            className="rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDeleteAccount}
            className="rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--error)', color: 'var(--on-primary)' }}
          >
            Delete Account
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
