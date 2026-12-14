# INFRA-01A — Hosting dependency inventory

Baseline: `0a110441eb35d55cb20b204bb225fc6737f5da51`

## Stack

| Layer | Technology | Notes |
| --- | --- | --- |
| Framework | TanStack Start `1.168.61` | File routes under `src/routes/`, SSR via React 19 |
| Router | TanStack Router `1.170.42` | `src/router.tsx`, generated `src/routeTree.gen.ts` |
| Bundler | Vite `8.1.7` | `vite.config.ts` |
| Hosting adapter | Nitro `3.0.260603-beta` | Peer of `@lovable.dev/vite-tanstack-config`; Vercel preset outside Lovable |
| Lovable integration | `@lovable.dev/vite-tanstack-config` `2.28.0` | Bundles TanStack Start, Nitro, Tailwind, aliases; pins Cloudflare on Lovable builds |
| Package manager | Bun | `bun.lock` canonical; CI uses `bun install --frozen-lockfile` |
| Server entry | `src/server.ts` | Registry + recovery gateways, then `@tanstack/react-start/server-entry` |
| Start config | `src/start.ts` | TanStack Start middleware hooks |

## Lovable-specific assumptions (preserved where possible)

- `vite.config.ts` must use Lovable `defineConfig`; duplicate Vite plugins break builds (documented in file header).
- Lovable sets `LOVABLE_NITRO_PRESET` → Cloudflare-module output; do not override inside Lovable builds.
- `src/lib/lovable-error-reporting.ts` + root error boundary forward client errors in Lovable editor only (no-op elsewhere).
- `bunfig.toml` minimumReleaseAgeExcludes for Lovable packages.
- Production on Lovable: edge compression; server must not set `content-encoding`.
- README / AGENTS.md Lovable project linkage remains for rollback.

## Vercel migration touchpoints

| Area | Change |
| --- | --- |
| `vite.config.ts` | `nitro: { preset: "vercel" }` when `LOVABLE_NITRO_PRESET` unset |
| `vercel.json` | `framework: tanstack-start`, Bun install/build |
| `RFP_APPLICATION_ORIGIN` | Explicit HTTPS origin; `GOOGLE_REDIRECT_URI` must match `{origin}/api/auth/google/callback` |
| Env resolution | Server reads `process.env` on Vercel; Cloudflare bindings still supported via `env` object |
| Origin checks | Request `URL.origin` vs configured origin — not derived from untrusted `X-Forwarded-Host` |
| Cron | **Not** enabled on Vercel in this sprint; external discovery automation unchanged |

## Server routes (gateways)

**Registry** (`src/lib/registry-gateway.server.ts`): `/api/auth/google`, `/api/auth/google/callback`, `/api/auth/logout`, `/api/registry`, `/api/registry/decision`

**Recovery / coordinator** (`src/lib/recovery-gateway.server.ts`): coordinator diagnostics, discovery intake, digest delivery, mutation receipt, digest plan, worksheet init

## Authentication & cookies

- Google OAuth PKCE; session `__Host-rfp-session` (AES-GCM keyed by `GOOGLE_CLIENT_SECRET` + literal `rfp-session-v1:`).
- Flow cookie `__Host-rfp-flow`; `HttpOnly`, `Secure`, `SameSite=Lax`.
- Allowed users: `GOOGLE_ALLOWED_EMAILS`, `GOOGLE_ADDITIONAL_ALLOWED_EMAILS` (merged server-side).

## CI

`.github/workflows/ci.yml` — `bun install`, `bun run build`, `bunx tsc --noEmit`, `bun run test`.

## Intentionally unchanged

- Supabase schema / migrations (Lovable-managed).
- Discovery ChatGPT automation ID `6b19b0b42e148191a99ca8fac93afd3c`.
- Google Sheets registry ID `1lhN6x-FkpL-bm21L114rnNSsxLSy3NtB5j7H7GVm1bM`.
- Existing Lovable OAuth redirect URIs in Google Cloud Console.