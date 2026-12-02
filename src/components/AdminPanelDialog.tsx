import { useId, useState } from 'react';
import { ShieldCheck, UserMinus, UserPlus } from 'lucide-react';
import { setTargetUserAdminStatus } from '../lib/firestore';
import { ModalDialog } from './ModalDialog';

interface AdminPanelDialogProps {
  open: boolean;
  onClose: () => void;
  defaultUid?: string;
}

export function AdminPanelDialog({ open, onClose, defaultUid = '' }: AdminPanelDialogProps) {
  const [targetUid, setTargetUid] = useState(defaultUid);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const uidInputId = useId();

  const handleAction = async (promote: boolean) => {
    const clean = targetUid.trim();
    if (!clean) {
      setFeedback({ type: 'err', text: 'Enter a valid Firebase User UID.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await setTargetUserAdminStatus(clean, promote);
      setFeedback({
        type: 'ok',
        text: promote ? `Promoted ${clean} to Admin.` : `Demoted ${clean} to citizen.`,
      });
    } catch (e) {
      setFeedback({
        type: 'err',
        text: e instanceof Error ? e.message : 'Failed to update admin status.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Admin Management"
      subtitle="Promote or demote users by Firebase UID"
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
              onClick={() => setTargetUid(defaultUid)}
              className="mt-1.5 text-xs font-medium cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              Fill my own UID
            </button>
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
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction(false)}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: 'var(--error-container)',
              color: 'var(--on-error-container)',
            }}
          >
            <UserMinus className="h-4 w-4" />
            Demote
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            <UserPlus className="h-4 w-4" />
            Promote
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
