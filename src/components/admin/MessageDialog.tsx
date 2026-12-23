import { useState } from 'react';
import { Modal } from '../Modal';

const MAX = 500;

/** Writes to one restaurant. It lands in the owner's notifications. */
export function MessageDialog({
  to,
  onClose,
  onSend,
}: {
  to: string;
  onClose: () => void;
  onSend: (message: string) => Promise<boolean>;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={`Message ${to}`} subtitle="Only the owner sees it, in their notifications.">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || !message.trim()) return;
          setBusy(true);
          void onSend(message.trim()).then((sent) => (sent ? onClose() : setBusy(false)));
        }}
      >
        <div>
          <label htmlFor="admin-message" className="m-label">
            Message
          </label>
          <textarea
            id="admin-message"
            className="m-field min-h-32"
            required
            maxLength={MAX}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <p className="m-hint mt-1.5">{MAX - message.length} characters left</p>
        </div>
        <button type="submit" className="m-btn w-full" disabled={busy || !message.trim()}>
          {busy ? 'Sending…' : 'Send message'}
        </button>
      </form>
    </Modal>
  );
}
