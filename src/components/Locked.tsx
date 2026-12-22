import { Lock } from 'lucide-react';
import { openUpgrade, type UpgradeContext } from '../utils/upgrade';

export function ComingSoonTag() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-glow px-2 py-1 text-xs font-bold text-rust">
      <Lock className="h-3 w-3" aria-hidden="true" />
      Coming soon
    </span>
  );
}

/** A paid feature stays visible, says so plainly, and leads to a person. */
export function LockedNotice({
  feature,
  text,
  plan = 'pro',
}: {
  feature: string;
  text: string;
  plan?: UpgradeContext['plan'];
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-glow-line bg-glow p-4 sm:flex-row sm:items-center">
      <div className="flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="font-bold">{feature}</strong>
          <ComingSoonTag />
        </div>
        <p className="mt-1 text-sm text-slate">{text}</p>
      </div>
      <button
        type="button"
        onClick={() => openUpgrade({ plan, feature })}
        className="min-h-11 rounded-xl bg-ink px-4 text-sm font-bold text-white hover:bg-ink-soft"
      >
        Upgrade
      </button>
    </div>
  );
}
