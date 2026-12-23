import type { SupabaseClient } from '@supabase/supabase-js';
import { isMissingSchema } from './http.js';

/**
 * What the platform team changed for one restaurant, told to its owner. It is
 * read from the admin log, so no change can happen without its notice. Only the
 * columns named here leave the server: never which admin did it.
 */
export interface Notice {
  id: number;
  title: string;
  text: string;
  createdAt: string;
}

const PLAN_NAMES: Record<string, string> = {
  starter: 'Starter',
  pro: 'Pro Growth',
  enterprise: 'Custom Domain Pro',
};

const ACTIONS = ['set_plan', 'set_status', 'set_domain_status', 'update_request_status', 'send_message'];

function describe(action: string, details: Record<string, unknown>): [title: string, text: string] | null {
  const to = String(details.to ?? '');
  switch (action) {
    case 'set_plan':
      if (details.from === details.to) return null;
      return to === 'starter'
        ? ['Your plan is now Starter', 'Nothing was deleted. You keep what you have, within the free limits for anything new.']
        : [`Your plan is now ${PLAN_NAMES[to] ?? to}`, 'The new features and limits are ready to use.'];
    case 'set_status':
      if (details.from === details.to) return null;
      return to === 'suspended'
        ? ['Your restaurant is paused', 'Guests cannot order for now. Write to info@keshavbansal.in to sort it out.']
        : ['Your restaurant is open again', 'Guests can order and you can make changes.'];
    case 'set_domain_status':
      if (to === 'verified') return ['Your domain is on', `Guests can open your menu at ${String(details.domain ?? '')}.`];
      if (to === 'rejected') {
        return ['We could not confirm your domain', `Check the DNS records for ${String(details.domain ?? '')} on the Your domain page.`];
      }
      return null;
    case 'update_request_status':
      if (details.status === 'contacted') return ['We are working on your upgrade request', 'We will contact you with the details you gave.'];
      if (details.status === 'closed') return ['Your upgrade request is closed', 'Send a new one at any time from the Upgrade button.'];
      return null;
    case 'send_message':
      return ['Message from Qarvia', String(details.message ?? '')];
    default:
      return null;
  }
}

export async function listNotices(sb: SupabaseClient, restaurantId: string): Promise<Notice[]> {
  const { data, error } = await sb
    .from('admin_audit_log')
    .select('id, action, details, created_at')
    .eq('target_id', restaurantId)
    .eq('outcome', 'done')
    .in('action', ACTIONS)
    .order('id', { ascending: false })
    .limit(30);
  if (error) {
    // Never keeps an owner from their orders.
    if (!isMissingSchema(error)) console.error('[notices]', error);
    return [];
  }
  return (data ?? []).flatMap((row) => {
    const said = describe(row.action as string, (row.details ?? {}) as Record<string, unknown>);
    return said ? [{ id: Number(row.id), title: said[0], text: said[1], createdAt: row.created_at as string }] : [];
  });
}
