// Helper uji: koneksi sebagai anon / pengguna login / service_role, persis seperti Supabase (role + JWT claims).
import pg from 'pg';
import { randomUUID } from 'node:crypto';

const cfg = {
  host: process.env.PGHOST || '/tmp/pg',
  port: Number(process.env.PGPORT || 54329),
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD,
  database: process.env.PGDATABASE || 'venovia_test',
};
const open = [];

export async function connect() {
  const c = new pg.Client(cfg);
  await c.connect();
  open.push(c);
  return c;
}
export async function closeAll() { await Promise.all(open.splice(0).map((c) => c.end().catch(() => {}))); }

// Superuser (setara SQL editor dashboard) — hanya untuk menyiapkan skenario
export async function admin() { return connect(); }

async function as(role, sub) {
  const c = await connect();
  await c.query(`set role ${role}`);
  await c.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(sub ? { sub, role } : { role })]);
  return c;
}
export const asAnon = () => as('anon');
export const asService = () => as('service_role');
export const asUser = (id) => as('authenticated', id);

export async function createUsers(su, n) { const ids = []; for (let i = 0; i < n; i++) ids.push(await createUser(su)); return ids; }

export async function createUser(su, name = 'Tamu Uji') {
  const id = randomUUID();
  await su.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, `${id}@uji.local`, { full_name: name }]);
  return id;
}

// Jalankan fungsi RPC; kembalikan { ok, data } atau { ok:false, error }
export async function rpc(client, fn, args = []) {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  try {
    const r = await client.query(`select public.${fn}(${ph}) as r`, args);
    return { ok: true, data: r.rows[0].r };
  } catch (e) {
    return { ok: false, error: e.message, code: e.code };
  }
}

export const key = () => 'idem-' + randomUUID();
