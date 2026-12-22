import type { PaymentRecord, TableOrder } from '../types';

export const round2 = (n: number): number => Number(n.toFixed(2));

/**
 * Orders a table still has to pay for. One already covered by a payment the
 * restaurant has yet to confirm is left out, the same way the API counts it.
 */
export function openOrders(orders: TableOrder[], payments: PaymentRecord[]): TableOrder[] {
  const covered = new Set(
    payments
      .filter((p) => p.verificationStatus === 'pending_verification')
      .flatMap((p) => p.orderIds)
  );
  return orders.filter((order) => !order.paid && !covered.has(order.id));
}

export function billTotal(orders: TableOrder[]): number {
  return round2(orders.reduce((sum, order) => sum + order.subtotal + order.tax, 0));
}
