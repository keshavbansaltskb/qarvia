import { useEffect, useState } from 'react';
import { Download, ExternalLink, Globe, Printer, QrCode, Trash2, Users } from 'lucide-react';
import type { Restaurant, TableConfig } from '../types';
import { buildPublicStorefrontUrl, generateQrDataUrl } from '../utils/qr';

interface QrCodeCardProps {
  restaurant: Restaurant;
  table: TableConfig;
  baseUrl: string;
  useCustomDomainForQr?: boolean;
  unpaidTotal: number;
  hasOpenCall: boolean;
  onSimulateScan: (slug: string, tableId: string, tableToken?: string) => void;
  onDeleteTable?: (tableId: string) => void;
}

export function QrCodeCard({
  restaurant,
  table,
  baseUrl,
  useCustomDomainForQr = false,
  unpaidTotal,
  hasOpenCall,
  onSimulateScan,
  onDeleteTable,
}: QrCodeCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const tableUrl = buildPublicStorefrontUrl(
    baseUrl,
    restaurant,
    table.id,
    useCustomDomainForQr,
    table.accessToken
  );
  // Printed cards show the friendly URL; the secret key lives inside the QR only.
  const displayUrl = tableUrl.replace(/\?.*$/, '');
  const usingCustom =
    useCustomDomainForQr &&
    restaurant.customDomain.status === 'verified' &&
    Boolean(restaurant.customDomain.domain);

  useEffect(() => {
    let cancelled = false;
    generateQrDataUrl(tableUrl, '#2A0A0A')
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [tableUrl]);

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${restaurant.slug}-${table.id}-qr.png`;
    a.click();
  };

  const handlePrintCard = () => {
    if (!qrDataUrl) return;
    const win = window.open('', '_blank', 'width=520,height=720');
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>${restaurant.name} - ${table.label} QR</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #fff; }
            .tent { width: 340px; border: 2px solid #2A0A0A; border-radius: 20px; padding: 28px; text-align: center; }
            .brand { font-size: 13px; letter-spacing: 2px; text-transform: uppercase; color: ${restaurant.accentColor}; font-weight: 700; }
            h1 { margin: 8px 0 4px; font-size: 24px; color: #2A0A0A; }
            .table { display: inline-block; margin-top: 6px; padding: 6px 16px; background: #FEF2F2; border: 1px solid #FECACA; border-radius: 999px; font-weight: 700; color: #991B1B; }
            img { width: 230px; height: 230px; margin: 20px auto; display: block; }
            p { font-size: 13px; color: #475569; margin: 4px 0; }
            .url { font-size: 10px; color: #94A3B8; word-break: break-all; margin-top: 12px; }
            .powered { display: flex; align-items: center; justify-content: center; gap: 6px; margin-top: 14px; padding-top: 10px; border-top: 1px solid #F1E4E4; font-size: 9px; letter-spacing: 1px; text-transform: uppercase; color: #94A3B8; }
            .powered img { width: 16px; height: 16px; margin: 0; display: inline-block; }
          </style>
        </head>
        <body>
          <div class="tent">
            <div class="brand">${restaurant.cuisineType}</div>
            <h1>${restaurant.name}</h1>
            <div class="table">${table.label} • ${table.zone}</div>
            <img src="${qrDataUrl}" alt="QR Code for ${table.label}" />
            <p><strong>Scan to view menu &amp; order</strong></p>
            <p>Call your waiter or pay at your table anytime</p>
            <div class="url">${displayUrl}</div>
            <div class="powered"><img src="${window.location.origin}/brand-logo.png" alt="" /> Powered by Qarvia</div>
          </div>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="group bg-white border border-[#F5D5D5] rounded-2xl p-4 shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#2A0A0A]">{table.label}</h3>
              {hasOpenCall && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-800 border border-red-200 animate-pulse">
                  Waiter Call
                </span>
              )}
            </div>
            <p className="text-xs text-[#645454] flex items-center gap-1.5 mt-0.5">
              <span>{table.zone}</span>
              <span aria-hidden="true">•</span>
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                {table.seats} seats
              </span>
            </p>
          </div>
          {onDeleteTable && (
            <button
              type="button"
              onClick={() => onDeleteTable(table.id)}
              aria-label={`Remove ${table.label}`}
              className="p-1.5 rounded-lg text-[#645454] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-3 bg-[#FFFDFB] border border-[#F5D5D5] rounded-xl p-3 flex flex-col items-center">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR code for ${restaurant.name} ${table.label}`}
              className="w-40 h-40 object-contain rounded-lg"
            />
          ) : (
            <div className="w-40 h-40 flex items-center justify-center text-[#645454]">
              <QrCode className="w-10 h-10 animate-pulse" aria-hidden="true" />
            </div>
          )}
          <span
            className="mt-2 inline-flex items-center gap-1 text-[11px] text-[#645454] font-mono truncate max-w-full px-1"
            title={tableUrl}
          >
            {usingCustom && <Globe className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />}
            {usingCustom
              ? `${restaurant.customDomain.domain}/table/${table.id}`
              : `/r/${restaurant.slug}/${table.id}`}
          </span>
        </div>

        {unpaidTotal > 0 && (
          <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between text-xs font-medium text-amber-900">
            <span>Open Table Tab</span>
            <span className="font-bold">
              {restaurant.currency}
              {unpaidTotal.toFixed(2)}
            </span>
          </div>
        )}
      </div>

      <div className="mt-3 pt-3 border-t border-[#F5D5D5]/70 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onSimulateScan(restaurant.slug, table.id, table.accessToken)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] focus-visible:ring-offset-1"
        >
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          Open Table Menu
        </button>
        <button
          type="button"
          onClick={handleDownloadPng}
          disabled={!qrDataUrl}
          aria-label={`Download QR PNG for ${table.label}`}
          title="Download QR PNG"
          className="p-2 rounded-xl border border-[#F5D5D5] bg-white hover:bg-[#FEF2F2] text-[#2A0A0A] transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handlePrintCard}
          disabled={!qrDataUrl}
          aria-label={`Print table tent for ${table.label}`}
          title="Print Table Tent"
          className="p-2 rounded-xl border border-[#F5D5D5] bg-white hover:bg-[#FEF2F2] text-[#2A0A0A] transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
        >
          <Printer className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
