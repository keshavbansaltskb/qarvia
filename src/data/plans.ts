import {
  limitsFor,
  PLAN_LIMITS,
  PLAN_MONTHLY_INR,
  type PlanLimits,
} from '../../api/_lib/plans';
import type { PlanTier } from '../types';

/** The API enforces the limits. The browser reads the same file to explain them. */
export { limitsFor, type PlanLimits };

export const PLAN_NAMES: Record<PlanTier, string> = {
  starter: 'Starter',
  pro: 'Pro Growth',
  enterprise: 'Custom Domain Pro',
};

export const PLAN_PRICES = PLAN_MONTHLY_INR;
export const FREE = PLAN_LIMITS.starter;
