import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  lightDismiss?: boolean;
  children: ReactNode;
}

/**
 * Native <dialog> modal following Modern Web Guidance:
 * - Uses showModal() without redundant role="dialog"/aria-modal
 * - Progressive closedby="any" + pointer-bounds fallback when unsupported
 * - Cleans dialog.returnValue on close
 */
export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  lightDismiss = true,
  children,
}: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Light-dismiss fallback for browsers without native dialog closedby
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    const needsFallback = lightDismiss && !('closedBy' in HTMLDialogElement.prototype);
    if (needsFallback) {
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (needsFallback) {
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [onClose, lightDismiss]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      {...(lightDismiss ? ({ closedby: 'any' } as Record<string, string>) : {})}
    >
      <div
        className="rounded-3xl p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--surface-high)',
          color: 'var(--on-surface)',
          border: '1px solid var(--outline-variant)',
        }}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h1 id={titleId} className="text-lg font-semibold leading-snug">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs mt-1" style={{ color: 'var(--on-surface-variant)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Close dialog"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer"
            style={{ backgroundColor: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
