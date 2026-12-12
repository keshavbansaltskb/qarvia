import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'default';
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Styled in-app confirmation. Never uses window.confirm, so it works on mobile
 * browsers, keeps the page focused and matches the product UI.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      maxWidthClass="max-w-md"
      autoFocusSelector="#confirm-dialog-cancel"
    >
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <span
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              tone === 'danger'
                ? 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </span>
          <p className="text-sm text-[#645454] leading-relaxed pt-0.5">{description}</p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            id="confirm-dialog-cancel"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl border border-[#F3D8D8] bg-white hover:bg-[#FEF2F2] text-sm font-semibold text-[#18181B]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2.5 rounded-xl text-white text-sm font-semibold ${
              tone === 'danger'
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#18181B] hover:bg-zinc-800'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
