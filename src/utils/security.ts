import type { TableConfig } from '../types';

/**
 * Table QR access tokens are per-table secrets. They live in the printed QR
 * link and are required before a guest can see a table's tab, place an order,
 * call a waiter or pay. Changing the table id in the address bar without the
 * matching token must never reveal another table's data.
 */

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,64}$/;

export function createTableAccessToken(): string {
  const bytes = new Uint8Array(18);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function isValidTableTokenFormat(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_PATTERN.test(token);
}

export function ensureTableAccessToken(table: TableConfig): TableConfig {
  if (isValidTableTokenFormat(table.accessToken)) return table;
  return { ...table, accessToken: createTableAccessToken() };
}

export function tableTokenMatches(
  tables: TableConfig[],
  tableId: string | undefined,
  token: string | undefined
): boolean {
  if (!tableId || !isValidTableTokenFormat(token)) return false;
  const table = tables.find((t) => t.id === tableId);
  if (!table || !isValidTableTokenFormat(table.accessToken)) return false;
  if (table.accessToken.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i += 1) {
    diff |= table.accessToken.charCodeAt(i) ^ token.charCodeAt(i);
  }
  return diff === 0;
}

export function readGuestTableToken(search = window.location.search): string | undefined {
  if (!search) return undefined;
  const token = new URLSearchParams(search).get('k');
  return isValidTableTokenFormat(token) ? token : undefined;
}

export function guestTableHref(token: string | undefined): string {
  return isValidTableTokenFormat(token) ? `?k=${encodeURIComponent(token)}` : '';
}
