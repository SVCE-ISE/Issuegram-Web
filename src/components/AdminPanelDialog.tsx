import { useEffect, useId, useState } from 'react';
import { AlertCircle, ShieldCheck, UserMinus, UserPlus } from 'lucide-react';
import { setTargetUserAdminStatus } from '../lib/firestore';
import { ModalDialog } from './ModalDialog';

interface AdminPanelDialogProps {
  open: boolean;
  onClose: () => void;
  defaultUid?: string;
}

export function AdminPanelDialog({ open, onClose, defaultUid = '' }: AdminPanelDialogProps) {
  const [targetUid, setTargetUid] = useState('');
  const [busyAction, setBusyAction] = useState<'promote' | 'demote' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const uidInputId = useId();
  const busy = busyAction !== null;

  useEffect(() => {
    if (open) {
      setTargetUid('');
      setFeedback(null);
      setBusyAction(null);
    }
  }, [open]);

  const trimmedUid = targetUid.trim();
  const isSelf = Boolean(defaultUid && trimmedUid === defaultUid);

  const handleAction = async (promote: boolean) => {
    if (!trimmedUid) {
      setFeedback({ type: 'err', text: 'Enter a valid Firebase User UID.' });
      return;
    }
    if (!promote && isSelf) {
      setFeedback({ type: 'err', text: 'You cannot demote your own account.' });
      return;
    }
    setBusyAction(promote ? 'promote' : 'demote');
    setFeedback(null);
    try {
      await setTargetUserAdminStatus(trimmedUid, promote, defaultUid);
      setFeedback({
        type: 'ok',
        text: promote ? `Promoted ${trimmedUid} to Admin.` : `Demoted ${trimmedUid} to citizen.`,
      });
    } catch (e) {
      setFeedback({
        type: 'err',
        text: e instanceof Error ? e.message : 'Failed to update admin status.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Admin Management"
      subtitle="Promote or demote registered users by Firebase UID"
    >
      <div className="space-y-4">
        <div>
          <label htmlFor={uidInputId} className="block text-sm font-medium mb-1.5">
            Target User UID
          </label>
          <input
            id={uidInputId}
            name="target_uid"
            type="text"
            value={targetUid}
            onChange={(e) => {
              setTargetUid(e.target.value);
              if (feedback) setFeedback(null);
            }}
            placeholder="Paste Firebase UID..."
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none"
            style={{
              backgroundColor: 'var(--surface-container)',
              border: '1px solid var(--outline-variant)',
              color: 'var(--on-surface)',
            }}
          />
          {defaultUid && targetUid !== defaultUid && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setTargetUid(defaultUid);
                if (feedback) setFeedback(null);
              }}
              className="mt-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              Fill my own UID
            </button>
          )}
          {isSelf && (
            <p className="mt-1.5 text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              Self-demotion is disabled to prevent losing admin access.
            </p>
          )}
        </div>

        {feedback && (
          <p
            role="status"
            aria-live="polite"
            className="text-xs rounded-xl px-3 py-2 flex items-center gap-2"
            style={{
              backgroundColor:
                feedback.type === 'ok' ? 'var(--positive-container)' : 'var(--error-container)',
              color:
                feedback.type === 'ok'
                  ? 'var(--on-positive-container)'
                  : 'var(--on-error-container)',
            }}
          >
            {feedback.type === 'ok' ? (
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            disabled={busy || !trimmedUid || isSelf}
            onClick={() => handleAction(false)}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: 'var(--error-container)',
              color: 'var(--on-error-container)',
            }}
          >
            <UserMinus className="h-4 w-4" aria-hidden="true" />
            {busyAction === 'demote' ? 'Demoting…' : 'Demote'}
          </button>
          <button
            type="button"
            disabled={busy || !trimmedUid}
            onClick={() => handleAction(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {busyAction === 'promote' ? 'Promoting…' : 'Promote'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
