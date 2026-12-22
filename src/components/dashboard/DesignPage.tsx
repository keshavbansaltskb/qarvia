import { useState } from 'react';
import { Check, Eye } from 'lucide-react';
import type { WorkspaceActions } from '../../store/useRestaurantStore';
import type { Restaurant } from '../../types';
import { limitsFor } from '../../data/plans';
import { MENU_DESIGNS, useDesignFonts, type MenuDesign } from '../../guest/designs';
import { MenuPreview } from '../../guest/MenuPreview';
import { openUpgrade } from '../../utils/upgrade';
import { ComingSoonTag } from '../Locked';
import { Modal } from '../Modal';

export function DesignPage({ restaurant, actions }: { restaurant: Restaurant; actions: WorkspaceActions }) {
  useDesignFonts(MENU_DESIGNS);
  const [open, setOpen] = useState<MenuDesign | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const current = restaurant.menuDesign ?? 'classic';
  const allowed = limitsFor(restaurant.plan).premiumDesigns;

  const choose = async (design: MenuDesign) => {
    if (design.premium && !allowed) {
      openUpgrade({ feature: `The ${design.name} design` });
      return;
    }
    setSaving(design.id);
    await actions.updateSettings(restaurant.id, { menuDesign: design.id }, `Guests now see the ${design.name} menu.`);
    setSaving(null);
  };

  const button = (design: MenuDesign) =>
    current === design.id ? (
      <span className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-emerald-800">
        <Check className="h-4 w-4" aria-hidden="true" /> In use
      </span>
    ) : (
      <button
        type="button"
        className={design.premium && !allowed ? 'm-ghost' : 'm-btn'}
        disabled={saving !== null}
        onClick={() => void choose(design)}
      >
        {saving === design.id ? 'Saving…' : design.premium && !allowed ? 'Upgrade' : 'Use this'}
      </button>
    );

  return (
    <>
      <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {MENU_DESIGNS.map((design) => (
          <li
            key={design.id}
            className={`flex flex-col overflow-hidden rounded-3xl bg-white ${
              current === design.id ? 'ring-2 ring-ink' : 'ring-1 ring-line'
            }`}
          >
            <button type="button" onClick={() => setOpen(design)} className="block w-full text-left" aria-label={`Preview ${design.name}`}>
              <MenuPreview restaurant={restaurant} design={design} />
            </button>
            <div className="flex flex-1 flex-col gap-3 border-t border-line p-4">
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">{design.name}</h2>
                  {design.premium && !allowed && <ComingSoonTag />}
                </div>
                <p className="mt-1 text-sm text-slate">{design.blurb}</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                {button(design)}
                <button
                  type="button"
                  onClick={() => setOpen(design)}
                  className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold text-slate hover:text-ink"
                >
                  <Eye className="h-4 w-4" aria-hidden="true" /> Preview
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open?.name ?? ''} subtitle={open?.blurb} maxWidthClass="max-w-md">
        {open && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl ring-1 ring-line">
              <MenuPreview restaurant={restaurant} design={open} height={560} />
            </div>
            <div className="flex justify-end">{button(open)}</div>
          </div>
        )}
      </Modal>
    </>
  );
}
