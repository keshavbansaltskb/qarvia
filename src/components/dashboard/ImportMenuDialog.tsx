import { useState } from 'react';
import { Upload, X } from 'lucide-react';
import type { MenuItem } from '../../types';
import { parseMenuText, type ParsedMenuItem } from '../../utils/menuPdf';
import { formatMoney } from '../../utils/qr';
import { Modal } from '../Modal';

const MAX_BYTES = 10 * 1024 * 1024;

/** The file is read inside this browser and never uploaded anywhere. */
async function readPdf(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error('This file is over 10 MB. Try a smaller PDF.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  // The name and type can lie. A real PDF always starts with these letters.
  const header = new TextDecoder('latin1').decode(bytes.slice(0, 1024));
  if (!header.includes('%PDF-')) throw new Error('This is not a PDF file.');
  try {
    const { extractText } = await import('unpdf');
    const { text } = await extractText(bytes, { mergePages: false });
    return text.join('\n');
  } catch {
    throw new Error('We could not read this PDF. Paste the menu text instead.');
  }
}

export function ImportMenuDialog({
  currency,
  room,
  onClose,
  onImport,
}: {
  currency: string;
  /** How many more dishes the plan allows. */
  room: number;
  onClose: () => void;
  onImport: (items: Omit<MenuItem, 'id'>[]) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<ParsedMenuItem[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const parse = (raw: string) => {
    const items = parseMenuText(raw);
    setFound(items);
    setError(
      items.length === 0 ? 'We found no dishes with a price. Put one dish and its price on each line.' : ''
    );
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    setFound([]);
    try {
      parse(await readPdf(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not read this file.');
    } finally {
      setBusy(false);
    }
  };

  const adding = found.slice(0, Math.max(0, room));

  return (
    <Modal open onClose={onClose} title="Import a menu" subtitle="You can check everything before it is added.">
      {found.length > 0 ? (
        <div className="space-y-4">
          <p className="text-slate">
            We found {found.length} {found.length === 1 ? 'dish' : 'dishes'}. Remove any that look wrong.
          </p>
          {found.length > room && (
            <p className="m-note font-semibold">
              Your plan has room for {room} more, so only the first {room} will be added.
            </p>
          )}
          <ul className="max-h-[45vh] divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {found.map((item, i) => (
              <li key={i} className={`flex items-center gap-3 py-1.5 pl-4 pr-1.5 ${i >= room ? 'opacity-50' : ''}`}>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{item.name}</div>
                  <div className="text-sm text-slate">{item.category}</div>
                </div>
                <span className="font-bold tabular-nums">{formatMoney(item.price, currency)}</span>
                <button
                  type="button"
                  aria-label={`Leave out ${item.name}`}
                  onClick={() => setFound((prev) => prev.filter((_, index) => index !== i))}
                  className="grid h-11 w-11 place-items-center rounded-xl text-slate hover:text-red-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button type="button" className="m-ghost" onClick={() => setFound([])}>
              Go back
            </button>
            <button
              type="button"
              className="m-btn flex-1"
              disabled={busy || adding.length === 0}
              onClick={async () => {
                setBusy(true);
                const added = await onImport(
                  adding.map((item) => ({
                    name: item.name,
                    description: '',
                    price: item.price,
                    category: item.category || 'Menu',
                    dietary: [],
                    prepMinutes: 15,
                    available: true,
                  }))
                );
                setBusy(false);
                if (added) onClose();
              }}
            >
              {busy ? 'Adding…' : `Add ${adding.length} to the menu`}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-glow-line bg-glow p-7 text-center focus-within:border-ink hover:border-ember">
            <Upload className="mx-auto h-7 w-7 text-rust" aria-hidden="true" />
            <span className="mt-2 block text-lg font-bold">{busy ? 'Reading the PDF…' : 'Choose a PDF menu'}</span>
            <span className="block text-sm text-slate">Up to 10 MB. Scanned photos cannot be read.</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <div>
            <label className="m-label" htmlFor="import-text">Or paste the menu</label>
            <textarea
              id="import-text"
              rows={6}
              maxLength={60000}
              className="m-field font-mono"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'STARTERS\nPaneer Tikka 320\nHara Bhara Kebab 260'}
            />
          </div>
          {error && (
            <p role="alert" className="m-note font-semibold">
              {error}
            </p>
          )}
          <button type="button" className="m-btn w-full" disabled={!text.trim() || busy} onClick={() => parse(text)}>
            Find the dishes
          </button>
        </div>
      )}
    </Modal>
  );
}
