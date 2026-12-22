import { useState, type FormEvent } from 'react';
import { ChefHat, Copy, HandPlatter, Link2, MessageCircle, Trash2, UserPlus } from 'lucide-react';
import type { Workspace, WorkspaceActions } from '../../store/useRestaurantStore';
import type { StaffMember, StaffRole } from '../../types';
import { limitsFor } from '../../data/plans';
import { formatRelativeTime } from '../../utils/qr';
import { toast } from '../../utils/toast';
import { ConfirmDialog } from '../ConfirmDialog';
import { LockedNotice } from '../Locked';
import { Modal } from '../Modal';

const ROLES: { id: StaffRole; label: string; text: string; icon: typeof ChefHat }[] = [
  { id: 'kitchen', label: 'Kitchen', text: 'Sees orders and moves them along', icon: ChefHat },
  { id: 'waiter', label: 'Waiter', text: 'Sees waiter calls and orders', icon: HandPlatter },
];

export function StaffPage({ workspace, actions }: { workspace: Workspace; actions: WorkspaceActions }) {
  const { restaurant, staff, staffReady } = workspace;
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('kitchen');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [resetting, setResetting] = useState<StaffMember | null>(null);
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const limit = limitsFor(restaurant.plan).staff;
  const full = staff.length >= limit;

  const show = (person: string, token: string | null) => {
    if (token) setLink({ name: person, url: `${window.location.origin}/staff#${token}` });
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const person = name.trim();
    if (!person || busy) return;
    setBusy(true);
    const token = await actions.addStaff(person, role);
    setBusy(false);
    if (token) setName('');
    show(person, token);
  };

  if (restaurant.isDemo || !staffReady) {
    return (
      <p className="rounded-2xl border border-line bg-white p-6 text-slate">
        {restaurant.isDemo
          ? 'Staff links work on a real account. In the demo, run the shift from the Orders page.'
          : 'Staff links are not switched on yet. Please contact Qarvia support.'}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {full ? (
        <LockedNotice
          feature="More staff"
          text={`Your plan includes ${limit} staff members and you are using all of them.`}
        />
      ) : (
        <form onSubmit={add} className="space-y-4 rounded-2xl border border-line bg-white p-5">
          <h2 className="text-lg font-bold">Add someone</h2>
          <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr_auto] lg:items-end">
            <div>
              <label className="m-label" htmlFor="staff-name">
                Name
              </label>
              <input
                id="staff-name"
                className="m-field"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ramesh"
              />
            </div>
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="m-label">Works in</legend>
              {ROLES.map(({ id, label, text, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={role === id}
                  onClick={() => setRole(id)}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left ${
                    role === id ? 'border-ink bg-ink text-white' : 'border-line bg-white'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-bold">{label}</span>
                    <span className="block text-xs opacity-80">{text}</span>
                  </span>
                </button>
              ))}
            </fieldset>
            <button type="submit" className="m-btn" disabled={busy}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {busy ? 'Adding…' : 'Create link'}
            </button>
          </div>
          <p className="text-sm text-slate">
            They open their link on their own phone. They can move orders and answer calls, but cannot see payments,
            prices settings or change your menu. {staff.length} of {limit} used.
          </p>
        </form>
      )}

      {staff.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-5 py-12 text-center text-slate">
          Nobody added yet. Create a link for your kitchen first.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-white">
          {staff.map((member) => {
            const Icon = member.role === 'kitchen' ? ChefHat : HandPlatter;
            return (
              <li key={member.id} className="flex flex-wrap items-center gap-3 p-4">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-glow text-rust">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{member.name}</div>
                  <div className="text-sm text-slate">
                    {member.role === 'kitchen' ? 'Kitchen' : 'Waiter'}
                    {member.lastSeenAt ? `, active ${formatRelativeTime(member.lastSeenAt).toLowerCase()}` : ', not opened yet'}
                  </div>
                </div>
                <button type="button" className="m-ghost" onClick={() => setResetting(member)}>
                  <Link2 className="h-4 w-4" aria-hidden="true" /> New link
                </button>
                <button
                  type="button"
                  onClick={() => setRemoving(member)}
                  aria-label={`Remove ${member.name}`}
                  className="grid h-11 w-11 place-items-center rounded-xl border border-line text-slate hover:text-red-700"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={Boolean(link)}
        onClose={() => setLink(null)}
        title={`Link for ${link?.name ?? ''}`}
        subtitle="Send it now. For safety it is shown only once."
      >
        {link && (
          <div className="space-y-4">
            <p className="m-note break-all font-mono text-sm">{link.url}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                className="m-btn"
                onClick={() =>
                  navigator.clipboard
                    .writeText(link.url)
                    .then(() => toast.success('Link copied.'))
                    .catch(() => toast.error('Could not copy. Select the link and copy it yourself.'))
                }
              >
                <Copy className="h-4 w-4" aria-hidden="true" /> Copy link
              </button>
              <a
                className="m-ghost"
                target="_blank"
                rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(`${restaurant.name} staff board: ${link.url}`)}`}
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> Send on WhatsApp
              </a>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={Boolean(resetting)}
        title={`New link for ${resetting?.name ?? ''}?`}
        description="The link they use now stops working at once."
        confirmLabel="Create new link"
        tone="default"
        onCancel={() => setResetting(null)}
        onConfirm={() => {
          const member = resetting;
          setResetting(null);
          if (member) void actions.resetStaffLink(member.id).then((token) => show(member.name, token));
        }}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Remove ${removing?.name ?? ''}?`}
        description="Their link stops working at once. You can add them again later."
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void actions.removeStaff(removing.id);
          setRemoving(null);
        }}
      />
    </div>
  );
}
