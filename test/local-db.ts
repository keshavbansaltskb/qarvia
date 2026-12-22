/**
 * A stand-in for Supabase, for tests and local browsing. It runs the project's
 * real SQL in PGlite (Postgres in this process) and answers the small part of
 * the PostgREST protocol that the API uses, with real roles and row security.
 * It is never part of a deployment.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

export const DB_URL = 'http://qarvia-local-db.test';
export const SERVICE_KEY = 'local-service-role';
export const ANON_KEY = 'local-anon';

const root = path.resolve(import.meta.dirname, '..');
export const readSql = (file: string) => fs.readFileSync(path.join(root, 'supabase', file), 'utf8');

const OPS: Record<string, string> = {
  eq: '=',
  neq: '<>',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
};

const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`bad identifier ${name}`);
  return `"${name}"`;
};

function unquote(value: string) {
  return value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
}

function condition(column: string, raw: string, args: unknown[]): string {
  const dot = raw.indexOf('.');
  const op = raw.slice(0, dot);
  const value = raw.slice(dot + 1);
  if (op === 'is') return `${ident(column)} is ${value === 'null' ? 'null' : value === 'true'}`;
  if (op === 'in') {
    const values = [...value.slice(1, -1).matchAll(/"([^"]*)"|([^,]+)/g)].map((m) => m[1] ?? m[2]);
    if (!values.length) return 'false';
    return `${ident(column)}::text in (${values.map((v) => `$${args.push(v)}`).join(',')})`;
  }
  if (op === 'cs') return `${ident(column)} @> $${args.push(value)}::jsonb`;
  if (op === 'ilike') return `${ident(column)} ilike $${args.push(value.replaceAll('*', '%'))}`;
  if (!OPS[op]) throw new Error(`unsupported operator ${op}`);
  return `${ident(column)} ${OPS[op]} $${args.push(unquote(value))}`;
}

export interface LocalDb {
  pg: PGlite;
  fetch: (request: Request) => Promise<Response>;
}

export async function createLocalDb(sql: string[] = [readSql('schema.sql')]): Promise<LocalDb> {
  const pg = await PGlite.create();
  await pg.exec(`
    create role anon nologin; create role authenticated nologin;
    create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    -- Supabase grants these by default, which is why row security matters.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  for (const script of sql) await pg.exec(script);

  const jsonb = new Set<string>();
  const refreshTypes = async () => {
    const { rows } = await pg.query<{ k: string }>(
      `select table_name || '.' || column_name as k from information_schema.columns
       where table_schema = 'public' and data_type = 'jsonb'`
    );
    jsonb.clear();
    rows.forEach((row) => jsonb.add(row.k));
  };

  const handle = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const target = url.pathname.replace('/rest/v1/', '');
    const role = request.headers.get('apikey') === SERVICE_KEY ? 'service_role' : 'anon';
    const prefer = request.headers.get('prefer') ?? '';
    const single = (request.headers.get('accept') ?? '').includes('pgrst.object');
    const body = ['POST', 'PATCH'].includes(request.method) ? JSON.parse((await request.text()) || '{}') : null;
    await refreshTypes();

    try {
      return await pg.transaction(async (tx) => {
        await tx.exec(`set local role ${role}`);
        const args: unknown[] = [];

        if (target.startsWith('rpc/')) {
          const names = Object.keys(body);
          const call = `${ident(target.slice(4))}(${names
            .map((n) => `${ident(n)} => $${args.push(body[n])}`)
            .join(',')})`;
          const { rows } = await tx.query<Record<string, unknown>>(`select * from public.${call}`, args);
          const scalar = rows.length === 1 && Object.keys(rows[0]).length === 1;
          return Response.json(scalar ? Object.values(rows[0])[0] : rows);
        }

        const where: string[] = [];
        const setSql: string[] = [];
        const value = (column: string, v: unknown) =>
          `$${args.push(jsonb.has(`${target}.${column}`) && v !== null ? JSON.stringify(v) : v)}`;
        let head = '';
        if (request.method === 'POST') {
          const columns = Object.keys(body);
          head = `insert into public.${ident(target)} (${columns.map(ident).join(',')}) values (${columns
            .map((c) => value(c, body[c]))
            .join(',')})`;
        } else if (request.method === 'PATCH') {
          for (const c of Object.keys(body)) setSql.push(`${ident(c)} = ${value(c, body[c])}`);
        }
        for (const [key, raw] of url.searchParams) {
          if (['select', 'order', 'limit', 'offset', 'columns'].includes(key)) continue;
          if (key === 'or') {
            const parts = raw.slice(1, -1).split(',');
            where.push(
              `(${parts
                .map((part) => {
                  const dot = part.indexOf('.');
                  return condition(part.slice(0, dot), part.slice(dot + 1), args);
                })
                .join(' or ')})`
            );
          } else where.push(condition(key, raw, args));
        }
        const filter = where.length ? ` where ${where.join(' and ')}` : '';
        const select = (url.searchParams.get('select') ?? '*')
          .split(',')
          .map((c) => (c.trim() === '*' ? '*' : ident(c.trim())))
          .join(',');
        const returning = prefer.includes('return=representation') ? ` returning ${select}` : '';

        let sqlText: string;
        if (request.method === 'POST') sqlText = head + returning;
        else if (request.method === 'PATCH')
          sqlText = `update public.${ident(target)} set ${setSql.join(',')}${filter}${returning}`;
        else if (request.method === 'DELETE') sqlText = `delete from public.${ident(target)}${filter}${returning}`;
        else {
          const order = (url.searchParams.get('order') ?? '')
            .split(',')
            .filter(Boolean)
            .map((o) => `${ident(o.split('.')[0])} ${o.includes('.desc') ? 'desc' : 'asc'}`)
            .join(',');
          const limit = Math.min(1000, Number(url.searchParams.get('limit') ?? 1000));
          if (prefer.includes('count=exact')) {
            const total = await tx.query<{ n: number }>(
              `select count(*)::int as n from public.${ident(target)}${filter}`,
              args
            );
            return new Response(null, { status: 200, headers: { 'content-range': `*/${total.rows[0].n}` } });
          }
          sqlText = `select ${select} from public.${ident(target)}${filter}${order ? ` order by ${order}` : ''} limit ${limit}`;
        }
        const { rows } = await tx.query(sqlText, args);
        if (single) {
          if (rows.length !== 1) {
            return Response.json(
              { code: 'PGRST116', message: 'not a single row', details: `${rows.length} rows` },
              { status: 406 }
            );
          }
          return Response.json(rows[0]);
        }
        if (request.method !== 'GET' && !returning) return new Response(null, { status: 204 });
        return Response.json(rows, { status: request.method === 'POST' ? 201 : 200 });
      });
    } catch (err) {
      const error = err as { code?: string; message?: string; detail?: string };
      const status = error.code === '23505' ? 409 : error.code === '42501' ? 403 : 400;
      return Response.json(
        { code: error.code ?? 'XX000', message: error.message, details: error.detail ?? null, hint: null },
        { status }
      );
    }
  };

  return { pg, fetch: handle };
}

export const GOOGLE_TOKEN_URL = 'http://qarvia-local-google.test/token';

export function googleIdToken(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none' })}.${part(claims)}.x`;
}

/** Sends this process's calls to the stand-ins. Anything else is blocked. */
export function installLocalNetwork(
  db: LocalDb,
  extra?: (url: URL, init: RequestInit | undefined) => Promise<Response | undefined> | Response | undefined
): void {
  process.env.SUPABASE_URL = DB_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (request.url.startsWith(DB_URL)) return db.fetch(request);
    const handled = await extra?.(url, init);
    if (handled) return handled;
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return realFetch(input, init);
    throw new Error(`Blocked outside call to ${url.host}`);
  };
}
