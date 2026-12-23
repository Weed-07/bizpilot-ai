# BizPilot AI — Agent Rules

## Stack
- Next.js 15 (App Router), React, TypeScript, Tailwind CSS
- PostgreSQL (Supabase-compatible schema + RLS)
- Server-side auth with protected routes
- OpenAI-compatible AI via server-side routes only

## Non-negotiables
- Every business-owned table MUST have a `business_id` FK.
- All authorization is server-side. Never trust a client-supplied role.
- Never expose API keys in client components.
- Validate every API input with Zod.
- Every feature needs: loading, empty, error, and success states.
- Do not fabricate business data; use clearly labeled demo data only where required.

## Verification
- `npm run build` and typecheck must pass before a stage is done.
- Never claim a feature works without verifying the build.
- Migrations only — no manual schema edits.
