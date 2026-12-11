import type { PlanTier } from '../types';

/** Starter is free forever and includes exactly five table QR codes. */
export const STARTER_TABLE_LIMIT = 5;

export const PLAN_PRICING = {
  starter: {
    name: 'Starter',
    monthly: 0,
    feeLabel: 'Free forever • Up to 5 table QR codes',
    tableLimit: STARTER_TABLE_LIMIT,
  },
  pro: {
    name: 'Pro Growth',
    monthly: 499,
    feeLabel: '₹499/mo • Unlimited tables & kitchen display',
    tableLimit: null,
  },
  enterprise: {
    name: 'Custom Domain Pro',
    monthly: 999,
    feeLabel: '₹999/mo • Custom domain, SSL & priority support',
    tableLimit: null,
  },
} as const;

export function getTableLimit(plan: PlanTier): number | null {
  return plan === 'starter' ? STARTER_TABLE_LIMIT : null;
}
