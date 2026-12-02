# Security Policy

## Supported Scope
This repository hosts **GGC SansPotholes**, an ITEC 4860 Software Development Capstone web application deployed on Cloudflare Pages (`https://sanspotholes.pages.dev`).

## Security & Privacy Architecture
- **No Committed Secrets**: Environment secrets (such as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`) are supplied via `.env.local` (gitignored) or Cloudflare Pages environment variables. Only public client (`anon` / publishable) keys are used in the frontend; `service_role` keys must never be placed in `VITE_*` variables.
- **Ephemeral Drive-Time Telemetry**: GPS route polylines during Drive-Time sessions remain strictly in browser memory and are discarded when the session ends or the tab closes. Only isolated point-source hazard coordinates are saved on shock events.
- **Transport & Browser Hardening**: Production responses include Cloudflare Pages security headers (`public/_headers`) enforcing HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and a strict Content Security Policy (CSP).
- **CSV Export Sanitization**: Exported work-order CSV cells escape leading formula characters (`=`, `+`, `-`, `@`, tab, carriage return) to prevent spreadsheet formula injection.
- **Prototype Admin Mode vs. Production Auth**:
  - Commuter authentication integrates with **Supabase Auth** when configured.
  - The local Admin Portal (`loginAsAdmin` in `src/context/AuthContext.tsx`) operates strictly within the user's own browser `localStorage` for demonstration purposes when no shared backend is attached; it does not grant server-side or database privileges. When connecting a shared Supabase database, enforce administrative and agency roles exclusively via Supabase Auth and Row-Level Security (`supabase/migrations/20261030000000_schema_and_rls.sql`).

## Reporting a Vulnerability
If you discover a security issue in this repository or its live deployment, please open a private security advisory on GitHub (**Security → Advisories → Report a vulnerability**) or contact the maintainers directly rather than posting exploit details publicly.
