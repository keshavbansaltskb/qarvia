import type { PlanTier } from '../types';

export interface UpgradeContext {
  plan: Exclude<PlanTier, 'starter'>;
  /** The locked feature the person tapped, shown at the top of the dialog. */
  feature?: string;
}

type Listener = (context: UpgradeContext) => void;
let listener: Listener | null = null;

export function onUpgradeRequested(next: Listener): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

/** Opens the "talk to us" dialog. There is no checkout behind it. */
export function openUpgrade(context: Partial<UpgradeContext> = {}) {
  listener?.({ plan: 'pro', ...context });
}
