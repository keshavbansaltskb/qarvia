import { useMemo, useState, type FormEvent } from 'react';
import { FileUp, Pencil, Plus, Search, Tag, Trash2 } from 'lucide-react';
import type { WorkspaceActions } from '../../store/useRestaurantStore';
import type { DietaryTag, MenuItem, Restaurant } from '../../types';
import { limitsFor } from '../../data/plans';
import { DishTags } from '../../guest/DishTags';
import { formatMoney } from '../../utils/qr';
import { toast } from '../../utils/toast';
import { ConfirmDialog } from '../ConfirmDialog';
import { LockedNotice } from '../Locked';
import { Modal } from '../Modal';
import { ImportMenuDialog } from './ImportMenuDialog';

const TAGS: { id: DietaryTag; label: string }[] = [
  { id: 'veg', label: 'Veg' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'gf', label: 'Gluten-free' },
  { id: 'spicy', label: 'Spicy' },
  { id: 'chef-special', label: 'Chef’s pick' },
];

const tidy = (name: string) => name.trim().replace(/\s+/g, ' ');

export function MenuPage({ restaurant, actions }: { restaurant: Restaurant; actions: WorkspaceActions }) {
  const [editing, setEditing] = useState<{ item?: MenuItem; category: string } | null>(null);
  const [deleting, setDeleting] = useState<MenuItem | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [search, setSearch] = useState('');

  const limit = limitsFor(restaurant.plan).menuItems;
  const room = limit - restaurant.menu.length;

  const groups = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const name of restaurant.categories ?? []) map.set(name, []);
    for (const item of restaurant.menu) map.set(item.category, [...(map.get(item.category) ?? []), item]);
    return [...map];
  }, [restaurant.menu, restaurant.categories]);
  const categories = groups.map(([name]) => name);

  const q = search.trim().toLowerCase();
  const shown = q
    ? groups
        .map(([name, items]) => [name, items.filter((i) => `${i.name} ${i.description}`.toLowerCase().includes(q))] as const)
        .filter(([, items]) => items.length > 0)
    : groups;

  const create = (category = categories[0] ?? 'Mains') => {
    if (room <= 0) toast.error(`Your plan includes ${limit} dishes. Delete one to add another.`);
    else setEditing({ category });
  };

  return (
    <div className="space-y-6">
      {room <= 0 && (
        <LockedNotice
          feature="More dishes"
          text={`Your plan includes ${limit} dishes and you are using ${restaurant.menu.length}.`}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search dishes"
            placeholder={`Search ${restaurant.menu.length} dishes`}
            className="m-field"
            style={{ paddingLeft: 40 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button type="button" className="m-ghost" onClick={() => setShowCategories(true)}>
          <Tag className="h-4 w-4" aria-hidden="true" /> Categories
        </button>
        <button type="button" className="m-ghost" disabled={room <= 0} onClick={() => setShowImport(true)}>
          <FileUp className="h-4 w-4" aria-hidden="true" /> Import
        </button>
        <button type="button" className="m-btn" onClick={() => create()}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Add dish
        </button>
      </div>

      {shown.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line px-5 py-14 text-center text-slate">
          {q ? `No dish matches “${search.trim()}”.` : 'Your menu is empty. Add a dish, or import the menu you already have.'}
        </p>
      )}

      {shown.map(([category, items]) => (
        <section key={category} className="rounded-2xl border border-line bg-white">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <h2 className="text-xl font-bold">
              {category} <span className="text-base font-normal text-slate">{items.length}</span>
            </h2>
            <button
              type="button"
              onClick={() => create(category)}
              aria-label={`Add a dish to ${category}`}
              className="grid h-11 w-11 place-items-center rounded-xl hover:bg-glow"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          {items.length === 0 ? (
            <p className="px-5 py-6 text-slate">No dishes here yet, so guests don’t see this category.</p>
          ) : (
            <ul className="divide-y divide-line">
              {items.map((item) => (
                <li key={item.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <div className={`min-w-0 flex-1 ${item.available ? '' : 'opacity-60'}`}>
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="font-bold">{item.name}</h3>
                      <span className="font-bold tabular-nums">{formatMoney(item.price, restaurant.currency)}</span>
                    </div>
                    <p className="text-sm text-slate">{item.description}</p>
                    <DishTags item={item} />
                  </div>
                  <div className="flex items-center gap-1.5 sm:pl-3">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.available}
                      aria-label={`${item.name} is available`}
                      onClick={() =>
                        void actions.updateMenuItem(
                          restaurant.id,
                          item.id,
                          { available: !item.available },
                          item.available ? `${item.name} is sold out.` : `${item.name} is back.`
                        )
                      }
                      className="mr-auto flex min-h-11 items-center gap-2 pr-2 text-sm font-semibold sm:w-32"
                    >
                      <span
                        className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${
                          item.available ? 'bg-emerald-700' : 'bg-mist'
                        }`}
                      >
                        <span className={`h-5 w-5 rounded-full bg-white transition-transform ${item.available ? 'translate-x-4' : ''}`} />
                      </span>
                      {item.available ? 'Available' : 'Sold out'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${item.name}`}
                      onClick={() => setEditing({ item, category: item.category })}
                      className="grid h-11 w-11 place-items-center rounded-xl border border-line hover:bg-glow"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${item.name}`}
                      onClick={() => setDeleting(item)}
                      className="grid h-11 w-11 place-items-center rounded-xl border border-line text-slate hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {editing && (
        <DishDialog
          item={editing.item}
          category={editing.category}
          categories={categories}
          currency={restaurant.currency}
          onClose={() => setEditing(null)}
          onSave={async (dish) => {
            const saved = editing.item
              ? await actions.updateMenuItem(restaurant.id, editing.item.id, dish)
              : await actions.addMenuItem(restaurant.id, dish);
            if (saved) setEditing(null);
          }}
        />
      )}
      {showImport && (
        <ImportMenuDialog
          currency={restaurant.currency}
          room={room}
          onClose={() => setShowImport(false)}
          onImport={(items) => actions.importMenuItems(restaurant.id, items)}
        />
      )}
      <CategoryDialog
        open={showCategories}
        onClose={() => setShowCategories(false)}
        groups={groups}
        restaurantId={restaurant.id}
        actions={actions}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete ${deleting?.name ?? ''}?`}
        description="It leaves your menu for good. To hide it for a while, switch it to sold out instead."
        confirmLabel="Delete dish"
        cancelLabel="Keep it"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) void actions.deleteMenuItem(restaurant.id, deleting.id);
          setDeleting(null);
        }}
      />
    </div>
  );
}

function DishDialog({
  item,
  category,
  categories,
  currency,
  onClose,
  onSave,
}: {
  item?: MenuItem;
  category: string;
  categories: string[];
  currency: string;
  onClose: () => void;
  onSave: (dish: Omit<MenuItem, 'id'>) => Promise<void>;
}) {
  const [form, setForm] = useState({
    name: item?.name ?? '',
    category,
    price: item ? String(item.price) : '',
    prep: String(item?.prepMinutes ?? 15),
    description: item?.description ?? '',
  });
  const [dietary, setDietary] = useState<DietaryTag[]>(item?.dietary ?? []);
  const [busy, setBusy] = useState(false);
  const field = (key: keyof typeof form) => ({
    id: `dish-${key}`,
    className: 'm-field',
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((prev) => ({ ...prev, [key]: e.target.value })),
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    await onSave({
      name: tidy(form.name),
      category: tidy(form.category),
      price: Number(form.price),
      prepMinutes: Math.max(1, Math.round(Number(form.prep)) || 15),
      calories: item?.calories,
      description: form.description.trim(),
      dietary,
      available: item?.available ?? true,
    });
    setBusy(false);
  };

  return (
    <Modal open onClose={onClose} title={item ? `Edit ${item.name}` : 'Add a dish'}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="m-label" htmlFor="dish-name">Name</label>
          <input {...field('name')} required maxLength={120} placeholder="Paneer Tikka" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="m-label" htmlFor="dish-price">Price ({currency})</label>
            <input {...field('price')} required type="number" inputMode="decimal" min={0} max={1000000} step="0.01" />
          </div>
          <div>
            <label className="m-label" htmlFor="dish-prep">Minutes to cook</label>
            <input {...field('prep')} type="number" inputMode="numeric" min={1} max={600} />
          </div>
        </div>
        <div>
          <label className="m-label" htmlFor="dish-category">Category</label>
          <input {...field('category')} required maxLength={60} list="dish-categories" />
          <datalist id="dish-categories">
            {categories.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>
        <div>
          <label className="m-label" htmlFor="dish-description">Description (optional)</label>
          <textarea {...field('description')} rows={2} maxLength={500} placeholder="Charred cottage cheese with mint chutney" />
        </div>
        <fieldset>
          <legend className="m-label">Labels</legend>
          <div className="flex flex-wrap gap-2">
            {TAGS.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className="m-chip"
                aria-pressed={dietary.includes(tag.id)}
                onClick={() =>
                  setDietary((prev) => (prev.includes(tag.id) ? prev.filter((t) => t !== tag.id) : [...prev, tag.id]))
                }
              >
                {tag.label}
              </button>
            ))}
          </div>
        </fieldset>
        <button type="submit" className="m-btn w-full" disabled={busy}>
          {busy ? 'Saving…' : item ? 'Save dish' : 'Add to menu'}
        </button>
      </form>
    </Modal>
  );
}

function CategoryDialog({
  open,
  onClose,
  groups,
  restaurantId,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  groups: [string, MenuItem[]][];
  restaurantId: string;
  actions: WorkspaceActions;
}) {
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null);

  const taken = (value: string, except?: string) => {
    const clash = groups.some(([g]) => g !== except && g.toLowerCase() === value.toLowerCase());
    if (clash) toast.error(`“${value}” already exists.`);
    return clash;
  };

  return (
    <>
    <Modal open={open} onClose={onClose} title="Categories" subtitle="Guests see them in this order.">
      <div className="space-y-5">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = tidy(name);
            if (!value || taken(value)) return;
            setName('');
            void actions.addCategory(restaurantId, value);
          }}
        >
          <input
            className="m-field"
            aria-label="New category"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tandoor"
          />
          <button type="submit" className="m-btn" disabled={!name.trim()}>
            Add
          </button>
        </form>
        <ul className="divide-y divide-line">
          {groups.map(([category, items]) => (
            <li key={category} className="flex min-h-14 items-center gap-2 py-1.5">
              {renaming?.from === category ? (
                <form
                  className="flex flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const value = tidy(renaming.to);
                    if (!value || taken(value, category)) return;
                    setRenaming(null);
                    if (value !== category) void actions.renameCategory(restaurantId, category, value);
                  }}
                >
                  <input
                    autoFocus
                    className="m-field"
                    aria-label={`New name for ${category}`}
                    maxLength={60}
                    value={renaming.to}
                    onChange={(e) => setRenaming({ from: category, to: e.target.value })}
                  />
                  <button type="submit" className="m-btn">Save</button>
                </form>
              ) : (
                <>
                  <span className="flex-1 font-semibold">
                    {category} <span className="font-normal text-slate">{items.length}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Rename ${category}`}
                    onClick={() => setRenaming({ from: category, to: category })}
                    className="grid h-11 w-11 place-items-center rounded-xl hover:bg-glow"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${category}`}
                    onClick={() =>
                      items.length > 0
                        ? toast.error(`Move or delete the dishes in “${category}” first.`)
                        : setRemoving(category)
                    }
                    className="grid h-11 w-11 place-items-center rounded-xl text-slate hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
      <ConfirmDialog
        open={removing !== null}
        title={`Remove ${removing ?? ''}?`}
        description="This empty category disappears from your menu."
        confirmLabel="Remove category"
        cancelLabel="Keep it"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void actions.deleteCategory(restaurantId, removing);
          setRemoving(null);
        }}
      />
    </>
  );
}
