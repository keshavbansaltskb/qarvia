import { useEffect, useState } from 'react';
import { BellRing, Download, ExternalLink, Printer, Trash2 } from 'lucide-react';
import type { Restaurant, TableConfig } from '../types';
import { escapeHtml, printDocument, safeColor } from '../utils/print';
import { formatMoney, generateQrDataUrl } from '../utils/qr';
import { toast } from '../utils/toast';

const INK = '#1b2429';

/** Prints one card per table, ready to cut and stand on the tables. */
export async function printQrCards(restaurant: Restaurant, cards: { table: TableConfig; url: string }[]) {
  const images = await Promise.all(cards.map((card) => generateQrDataUrl(card.url, INK)));
  const accent = safeColor(restaurant.accentColor);
  printDocument(
    `${restaurant.name} QR codes`,
    `body{font-family:"Instrument Sans",system-ui,sans-serif;color:${INK};margin:0;padding:18px}
     main{display:grid;grid-template-columns:repeat(${cards.length === 1 ? 1 : 2},minmax(0,340px));gap:18px;justify-content:center}
     article{border:2px solid ${INK};border-top:14px solid ${accent};border-radius:14px;padding:22px;text-align:center;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}
     h1{font-size:22px;margin:0}h2{font-size:34px;margin:4px 0 0;line-height:1.1}
     img{width:210px;height:210px;margin:12px auto;display:block}
     p{margin:0;font-size:16px;font-weight:600}small{display:block;margin-top:12px;color:#55616a}`,
    `<main>${cards
      .map(
        ({ table }, i) =>
          `<article><h1>${escapeHtml(restaurant.name)}</h1><h2>${escapeHtml(table.label)}</h2>
           <img src="${images[i]}" alt=""><p>Scan to see the menu and order</p><small>Powered by Qarvia</small></article>`
      )
      .join('')}</main>`
  );
}

interface QrCodeCardProps {
  restaurant: Restaurant;
  table: TableConfig;
  url: string;
  unpaidTotal: number;
  hasOpenCall: boolean;
  onOpen: () => void;
  onSettle: () => void;
  onDelete: () => void;
}

export function QrCodeCard({
  restaurant,
  table,
  url,
  unpaidTotal,
  hasOpenCall,
  onOpen,
  onSettle,
  onDelete,
}: QrCodeCardProps) {
  const [qr, setQr] = useState('');

  useEffect(() => {
    let current = true;
    generateQrDataUrl(url, INK)
      .then((data) => current && setQr(data))
      .catch(() => current && setQr(''));
    return () => {
      current = false;
    };
  }, [url]);

  const icon =
    'grid h-11 w-11 place-items-center rounded-xl border border-line bg-white hover:bg-glow disabled:opacity-50';

  return (
    <article className="flex h-full flex-col gap-4 rounded-2xl border border-line bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-bold">{table.label}</h2>
          <p className="text-sm text-slate">
            {table.zone}, {table.seats} {table.seats === 1 ? 'seat' : 'seats'}
          </p>
          {hasOpenCall && (
            <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-rust">
              <BellRing className="h-4 w-4" aria-hidden="true" /> Calling a waiter
            </p>
          )}
        </div>
        {qr ? (
          <img src={qr} alt={`QR code for ${table.label}`} className="h-28 w-28 shrink-0" />
        ) : (
          <div className="skeleton h-28 w-28 shrink-0 rounded-lg" />
        )}
      </div>
      {unpaidTotal > 0 && (
        <button
          type="button"
          onClick={onSettle}
          className="flex min-h-12 items-center justify-between rounded-xl bg-glow px-4 font-bold text-rust-deep hover:bg-glow-line/60"
        >
          <span className="tabular-nums">{formatMoney(unpaidTotal, restaurant.currency)} unpaid</span>
          <span className="underline underline-offset-4">Close bill</span>
        </button>
      )}
      <div className="mt-auto flex gap-2">
        <button type="button" onClick={onOpen} className="m-ghost flex-1">
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open
        </button>
        <button
          type="button"
          disabled={!qr}
          className={icon}
          aria-label={`Download the QR code for ${table.label}`}
          onClick={() => {
            const link = document.createElement('a');
            link.href = qr;
            link.download = `${restaurant.slug}-${table.label.replace(/[^\w-]+/g, '-').toLowerCase()}.png`;
            link.click();
          }}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={icon}
          aria-label={`Print the QR code for ${table.label}`}
          onClick={() =>
            void printQrCards(restaurant, [{ table, url }]).catch(() =>
              toast.error('The QR code could not be prepared. Please try again.')
            )
          }
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" className={`${icon} text-slate hover:text-red-700`} aria-label={`Remove ${table.label}`} onClick={onDelete}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
