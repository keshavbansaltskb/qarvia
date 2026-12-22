import { useState, type FormEvent } from 'react';
import { Plus, Printer } from 'lucide-react';
import type { TableConfig } from '../../types';
import type { Workspace, WorkspaceActions } from '../../store/useRestaurantStore';
import { limitsFor } from '../../data/plans';
import { billTotal, openOrders } from '../../utils/bill';
import { buildPublicStorefrontUrl, formatMoney } from '../../utils/qr';
import { toast } from '../../utils/toast';
import { ConfirmDialog } from '../ConfirmDialog';
import { LockedNotice } from '../Locked';
import { printQrCards, QrCodeCard } from '../QrCodeCard';
import { SettleDialog } from './SettleDialog';

export function TablesPage({
  workspace,
  actions,
  onOpenTable,
}: {
  workspace: Workspace;
  actions: WorkspaceActions;
  onOpenTable: (table: TableConfig) => void;
}) {
  const { restaurant, orders, waiterCalls, payments } = workspace;
  const { domain, status } = restaurant.customDomain;
  const canUseDomain = status === 'verified' && Boolean(domain);
  const [useDomain, setUseDomain] = useState(canUseDomain);
  const [label, setLabel] = useState('');
  const [zone, setZone] = useState('');
  const [seats, setSeats] = useState('4');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<TableConfig | null>(null);
  const [settling, setSettling] = useState<TableConfig | null>(null);

  const limit = limitsFor(restaurant.plan).tables;
  const full = restaurant.tables.length >= limit;
  const urlFor = (table: TableConfig) =>
    buildPublicStorefrontUrl(
      window.location.origin,
      restaurant,
      table.id,
      canUseDomain && useDomain,
      table.accessToken
    );
  const unpaid = openOrders(orders, payments);
  const billOf = (table: TableConfig) => billTotal(unpaid.filter((o) => o.tableId === table.id));

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const added = await actions.addTable(restaurant.id, {
      label: label.trim() || `Table ${restaurant.tables.length + 1}`,
      zone: zone.trim() || restaurant.tables[0]?.zone || 'Main hall',
      seats: Math.min(50, Math.max(1, Math.round(Number(seats)) || 4)),
    });
    setBusy(false);
    if (added) setLabel('');
  };

  return (
    <div className="space-y-6">
      {full ? (
        <LockedNotice
          feature="More tables"
          text={`Your plan includes ${limit} tables and you are using ${restaurant.tables.length}.`}
        />
      ) : (
        <form
          onSubmit={add}
          className="grid grid-cols-2 items-end gap-3 rounded-2xl border border-line bg-white p-5 lg:grid-cols-[1fr_1fr_100px_auto]"
        >
          <div className="col-span-2 sm:col-span-1">
            <label className="m-label" htmlFor="table-label">Table name</label>
            <input
              id="table-label"
              className="m-field"
              maxLength={40}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={`Table ${restaurant.tables.length + 1}`}
            />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="m-label" htmlFor="table-zone">Area</label>
            <input
              id="table-zone"
              className="m-field"
              maxLength={40}
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              placeholder={restaurant.tables[0]?.zone ?? 'Garden'}
            />
          </div>
          <div>
            <label className="m-label" htmlFor="table-seats">Seats</label>
            <input
              id="table-seats"
              className="m-field"
              type="number"
              inputMode="numeric"
              min={1}
              max={50}
              value={seats}
              onChange={(e) => setSeats(e.target.value)}
            />
          </div>
          <button type="submit" className="m-btn" disabled={busy}>
            <Plus className="h-4 w-4" aria-hidden="true" /> {busy ? 'Adding…' : 'Add table'}
          </button>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-slate">
          {restaurant.tables.length} of {limit} tables used
        </p>
        <div className="flex flex-wrap items-center gap-4">
          {canUseDomain && (
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                className="h-5 w-5 accent-[#1b2429]"
                checked={useDomain}
                onChange={(e) => setUseDomain(e.target.checked)}
              />
              Use {domain} in the codes
            </label>
          )}
          <button
            type="button"
            className="m-ghost"
            disabled={restaurant.tables.length === 0}
            onClick={() =>
              void printQrCards(
                restaurant,
                restaurant.tables.map((table) => ({ table, url: urlFor(table) }))
              ).catch(() => toast.error('The QR codes could not be prepared. Please try again.'))
            }
          >
            <Printer className="h-4 w-4" aria-hidden="true" /> Print all codes
          </button>
        </div>
      </div>

      {restaurant.tables.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-5 py-14 text-center text-slate">
          No tables yet. Add the first one and its QR code appears here.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {restaurant.tables.map((table) => (
            <li key={table.id}>
              <QrCodeCard
                restaurant={restaurant}
                table={table}
                url={urlFor(table)}
                unpaidTotal={billOf(table)}
                hasOpenCall={waiterCalls.some((c) => c.tableId === table.id && c.status !== 'resolved')}
                onOpen={() => onOpenTable(table)}
                onSettle={() => setSettling(table)}
                onDelete={() =>
                  billOf(table) > 0
                    ? toast.error(`${table.label} still has an unpaid bill. Close it first.`)
                    : setRemoving(table)
                }
              />
            </li>
          ))}
        </ul>
      )}

      <SettleDialog
        table={settling}
        amount={settling ? formatMoney(billOf(settling), restaurant.currency) : ''}
        onClose={() => setSettling(null)}
        onSettle={(tableId, method) => void actions.settleTable(restaurant.id, tableId, method)}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Remove ${removing?.label ?? ''}?`}
        description="Its printed QR code stops working for good. Past orders and payments stay in your records."
        confirmLabel="Remove table"
        cancelLabel="Keep it"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void actions.deleteTable(restaurant.id, removing.id);
          setRemoving(null);
        }}
      />
    </div>
  );
}
