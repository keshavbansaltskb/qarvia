import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from './http.js';
import { round2, type RestaurantRow } from './restaurant.js';
import { findTableByToken, type StoredTable } from './security.js';

/**
 * A guest has no account. What they hold is the secret key inside the QR code
 * of one table, and that is all it opens.
 */
export async function requireGuestTable(
  sb: SupabaseClient,
  source: Record<string, unknown>
): Promise<{ restaurant: RestaurantRow; table: StoredTable }> {
  const id = typeof source.restaurantId === 'string' ? source.restaurantId : '';
  if (!id) throw new ApiError(400, 'Restaurant is required.');
  const { data, error } = await sb.from('restaurants').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  const restaurant = data as RestaurantRow | null;
  if (!restaurant) throw new ApiError(404, 'Restaurant not found.');
  if (restaurant.status !== 'active') {
    throw new ApiError(403, 'This restaurant is not accepting orders right now.', 'suspended');
  }
  const table = findTableByToken(restaurant.tables, source.tableId, source.tableToken);
  if (!table) {
    throw new ApiError(
      403,
      'This table QR is invalid or outdated. Scan the QR on your table again.',
      'bad_qr'
    );
  }
  return { restaurant, table };
}

export function readTip(value: unknown): number {
  const tip = Number(value ?? 0);
  if (!Number.isFinite(tip) || tip < 0 || tip > 100_000) {
    throw new ApiError(400, 'Enter a valid tip.');
  }
  return round2(tip);
}
