import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { existsSync, mkdirSync, rmSync } from 'node:fs';

/**
 * Tiny database layer. Production uses real Postgres via DATABASE_URL
 * (Neon / Supabase / Render). Local dev falls back to PGlite — an embedded
 * Postgres that persists to ./data, so the server runs with zero setup.
 */
type Row = Record<string, any>;
interface Driver {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

let driver: Driver;

export async function initDb(localDir = './data/pglite') {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new pg.Pool({
      connectionString: url,
      ssl: url.includes('localhost') ? undefined : { rejectUnauthorized: false },
      max: 5,
    });
    driver = {
      async query(sql, params = []) {
        const r = await pool.query(sql, params as any[]);
        return r.rows as any;
      },
    };
    console.log('[db] using Postgres');
  } else {
    if (!localDir.startsWith('memory:')) mkdirSync('./data', { recursive: true });
    // A crashed dev process can leave a stale lock behind.
    if (existsSync('./data/pglite/postmaster.pid')) rmSync('./data/pglite/postmaster.pid');
    const lite = new PGlite(localDir);
    await lite.waitReady;
    const shutdown = async () => {
      try {
        await lite.close();
      } catch {}
      process.exit(0);
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    driver = {
      async query(sql, params = []) {
        const r = await lite.query(sql, params as any[]);
        return r.rows as any;
      },
    };
    console.log(`[db] using embedded PGlite (${localDir})`);
  }
  await migrate();
}

export function q<T = Row>(sql: string, params: unknown[] = []) {
  return driver.query<T>(sql, params);
}
export async function one<T = Row>(sql: string, params: unknown[] = []) {
  const rows = await driver.query<T>(sql, params);
  return rows[0] as T | undefined;
}

async function migrate() {
  const stmts = [
    `create table if not exists users (
      id uuid primary key default gen_random_uuid(),
      email text unique not null,
      password_hash text not null,
      name text,
      created_at timestamptz not null default now()
    )`,
    `create table if not exists profiles (
      user_id uuid primary key references users(id) on delete cascade,
      data jsonb not null default '{}'::jsonb,
      updated_at timestamptz not null default now()
    )`,
    `create table if not exists incomes (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      label text not null,
      source text not null,
      amount double precision not null,
      frequency text not null default 'monthly',
      is_primary boolean not null default false,
      created_at timestamptz not null default now()
    )`,
    `create table if not exists statements (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      filename text not null,
      pages int,
      status text not null,
      bank text,
      period_start date,
      period_end date,
      summary jsonb,
      error text,
      created_at timestamptz not null default now()
    )`,
    `create table if not exists transactions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      date date not null,
      description text not null,
      amount double precision not null,
      type text not null check (type in ('income','expense')),
      category text not null,
      source text not null default 'manual',
      statement_id uuid references statements(id) on delete set null,
      created_at timestamptz not null default now()
    )`,
    `create index if not exists tx_user_date on transactions(user_id, date desc)`,
    `create table if not exists budgets (
      user_id uuid not null references users(id) on delete cascade,
      category text not null,
      monthly_limit double precision not null,
      primary key (user_id, category)
    )`,
    `create table if not exists goals (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      name text not null,
      emoji text not null default '🎯',
      target double precision not null,
      saved double precision not null default 0,
      monthly_contribution double precision,
      deadline date,
      completed_at timestamptz,
      created_at timestamptz not null default now()
    )`,
    `create table if not exists conversations (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      title text not null default 'New chat',
      summary text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`,
    `create table if not exists messages (
      id uuid primary key default gen_random_uuid(),
      conversation_id uuid not null references conversations(id) on delete cascade,
      role text not null,
      content text not null,
      meta jsonb,
      created_at timestamptz not null default now()
    )`,
    `create index if not exists msg_conv on messages(conversation_id, created_at)`,
    // "Sleep on it": a purchase the user chose to think over before buying.
    `create table if not exists pauses (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      item text not null,
      amount double precision not null,
      goal_id uuid references goals(id) on delete set null,
      message_id uuid,
      remind_at timestamptz not null,
      status text not null default 'waiting' check (status in ('waiting','skipped','bought')),
      decided_at timestamptz,
      created_at timestamptz not null default now()
    )`,
    `create index if not exists pause_user on pauses(user_id, status, remind_at)`,
    // What the decision did, frozen at decision time (live maths would drift as the goal fills).
    `alter table pauses add column if not exists outcome jsonb`,
    // One row per limited key; see limits.ts.
    `create table if not exists rate_limits (key text primary key, tat timestamptz not null)`,
  ];
  for (const s of stmts) await driver.query(s);
}
