/**
 * Single source of truth for plans. The API enforces these limits; the browser
 * imports the same file only to show them.
 */
export type PlanId = 'starter' | 'pro' | 'enterprise';
export const PLAN_IDS: readonly PlanId[] = ['starter', 'pro', 'enterprise'];

export interface PlanLimits {
  tables: number;
  menuItems: number;
  staff: number;
  razorpay: boolean;
  customDomain: boolean;
  premiumDesigns: boolean;
}

/** The numbers on paid plans are abuse ceilings, not product limits. */
export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  starter: {
    tables: 10,
    menuItems: 60,
    staff: 5,
    razorpay: false,
    customDomain: false,
    premiumDesigns: false,
  },
  pro: {
    tables: 300,
    menuItems: 1000,
    staff: 50,
    razorpay: true,
    customDomain: false,
    premiumDesigns: true,
  },
  enterprise: {
    tables: 300,
    menuItems: 1000,
    staff: 50,
    razorpay: true,
    customDomain: true,
    premiumDesigns: true,
  },
};

export const PLAN_MONTHLY_INR: Record<PlanId, number> = {
  starter: 0,
  pro: 499,
  enterprise: 999,
};

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && (PLAN_IDS as readonly string[]).includes(value);
}

/** Unknown or damaged plan values always fall back to the free limits. */
export function limitsFor(plan: unknown): PlanLimits {
  return PLAN_LIMITS[isPlanId(plan) ? plan : 'starter'];
}

export const FREE_MENU_DESIGNS = ['classic', 'courtyard', 'chai-stall', 'night-market'] as const;
export const PRO_MENU_DESIGNS = ['botanica', 'print-room', 'coastline'] as const;
export const MENU_DESIGN_IDS = [...FREE_MENU_DESIGNS, ...PRO_MENU_DESIGNS] as const;
export type MenuDesignId = (typeof MENU_DESIGN_IDS)[number];

export function isMenuDesignId(value: unknown): value is MenuDesignId {
  return typeof value === 'string' && (MENU_DESIGN_IDS as readonly string[]).includes(value);
}

export function isPremiumDesign(value: MenuDesignId): boolean {
  return (PRO_MENU_DESIGNS as readonly string[]).includes(value);
}
