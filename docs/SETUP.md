# Setup pengembang

## Kebutuhan
Node 22, PostgreSQL 16 (untuk tes DB lokal), opsional Supabase CLI & Deno.

## Situs (`app/`)
```
cd app && npm ci
npm run dev                 # demo (data contoh)
npm run build               # build demo → disalin ke root repo (GitHub Pages)
cp .env.example .env.staging   # isi URL & publishable key staging
npm run build:staging       # mode live → app/dist-staging (preview Cloudflare)
npm test                    # tes perjalanan demo (Playwright)
npm run test:live           # tes mode live dengan Supabase tiruan
```

## Database (`supabase/`)
```
cd supabase && npm ci
bash tests/local-pg.sh      # PostgreSQL lokal di port 54329
npm test                    # terapkan semua migrasi + seed demo, lalu jalankan tes
```
Migrasi ada di `supabase/migrations/` (urut nama). Di staging, file siap tempel ada di folder proyek `supabase-staging/NN-*.sql`.

## Edge Functions
`supabase/functions/*` (Deno). Cek tipe: `deno check --no-lock --node-modules-dir=none */index.ts`. Deploy: `supabase functions deploy <nama>`. Konfigurasi `verify_jwt` di `supabase/config.toml`. Secrets: lihat `supabase/functions/.env.example`.

## Preview (Cloudflare Workers Builds)
Branch `development`, root `app`, build `npm run build:staging`, deploy `npx wrangler deploy` (`app/wrangler.jsonc`), env `NODE_VERSION=22`.

## Dokumen lain
PAYMENTS.md, PARTNER-PORTAL.md, ADMIN.md, NOTIFICATIONS.md, PRODUCTION-READINESS.md, TESTING.md, DEPLOY.md.
