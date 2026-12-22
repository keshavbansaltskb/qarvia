import { expect, it } from 'vitest';
import { createLocalDb, readSql } from './local-db.js';

const oldRow = `insert into restaurants (id, slug, owner_name, owner_email, owner_password_hash, name, cuisine_type, plan, tables)
  values ('old-1', 'old-place', 'Old', 'old@example.com', 'scrypt:a:b', 'Old Place', 'Indian', 'pro', '[{"id":"t-1"}]')`;

/** The schema as it was before 2026-12-22: everything above the added part. */
function originalSchema() {
  return readSql('schema.sql').split('-- Same as supabase/migrations')[0];
}

it('the migration adds to an existing database without touching its rows', async () => {
  const migration = readSql('migrations/20261222_plans_staff_admin.sql');
  const { pg } = await createLocalDb([originalSchema(), oldRow]);
  const read = async () =>
    (await pg.query(`select id, slug, owner_email, owner_password_hash, name, plan, status, tables, created_at from restaurants`)).rows;
  const before = await read();
  await pg.exec(migration);
  await pg.exec(migration);
  expect(await read()).toEqual(before);
  expect(migration).not.toMatch(/\b(drop|truncate)\b/i);
});

it('the full schema can run again on a database that is already set up', async () => {
  const { pg } = await createLocalDb([readSql('schema.sql'), oldRow, readSql('schema.sql')]);
  expect((await pg.query('select id from restaurants')).rows).toHaveLength(1);
  const open = await pg.query(
    `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`
  );
  expect(open.rows).toEqual([]);
});
