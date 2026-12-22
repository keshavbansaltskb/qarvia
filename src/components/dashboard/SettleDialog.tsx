import { Smartphone, Wallet } from 'lucide-react';
import { Modal } from '../Modal';

/** For when the money was handed over at the table or counter. */
export function SettleDialog({
  table,
  amount,
  onClose,
  onSettle,
}: {
  table: { id: string; label: string } | null;
  amount: string;
  onClose: () => void;
  onSettle: (tableId: string, method: 'cash' | 'upi') => void;
}) {
  const settle = (method: 'cash' | 'upi') => {
    if (table) onSettle(table.id, method);
    onClose();
  };
  return (
    <Modal
      open={Boolean(table)}
      onClose={onClose}
      title={`Close the bill for ${table?.label ?? ''}`}
      maxWidthClass="max-w-md"
      autoFocusSelector="[data-cancel]"
    >
      <div className="space-y-5">
        <p className="text-4xl font-extrabold tabular-nums">{amount}</p>
        <p className="text-slate">Only continue once you have the money. It cannot be taken back.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="m-btn" onClick={() => settle('cash')}>
            <Wallet className="h-4 w-4" aria-hidden="true" /> Paid in cash
          </button>
          <button type="button" className="m-btn" onClick={() => settle('upi')}>
            <Smartphone className="h-4 w-4" aria-hidden="true" /> Paid by UPI
          </button>
        </div>
        <button type="button" data-cancel className="m-ghost w-full" onClick={onClose}>
          Keep the bill open
        </button>
      </div>
    </Modal>
  );
}
