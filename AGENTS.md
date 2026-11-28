# AGENTS.md — BLOOMVERSE

## Mission
Build BLOOMVERSE: a mobile-first social game about real ornamental houseplants. The source of truth is `PRODUCT_SPEC.md`. P0 is a closed, 18+ beta, zero additional cash budget, no hardware and no paid APIs. Do not implement cannabis or regulated plant communities.

## Workflow
- Read the spec and inspect the actual repository before changing code. Preserve existing working features.
- Work in small vertical slices following section 15. Update `docs/PROGRESS.md` and decisions after every slice. Do not claim tests passed unless actually executed.
- Write TypeScript strict, maintainable React, SQL migrations, unit/integration and end-to-end tests. Use existing package manager/lockfile; for a new repo choose npm. Prefer stable dependencies. Never commit `.env`, credentials, real user data or private photo URLs.
- Do not create a paid account, buy a domain, enable billing, deploy to production, or publish real personal data without explicit approval. Local implementation must work even without external credentials. Clearly mark demo content and keep it out of production.
- Do not overengineer: PWA + Supabase, original SVG characters, no native apps, 3D engine, AI, sensors, marketplace or payment integration in P0. Record assumptions, propose changes rather than silently expanding scope.

## Non-negotiable product rules
- Each character represents a real plant. Owner controls posts and visibility. Private by default.
- Reward timely care and checking, including deciding NOT to water. No points for repeated watering. Happiness is a game score, never a health diagnosis.
- Weekly photo; no loss of historical XP for missed check-ins. Freshness/ranking rules in spec.
- Hearts, XP, coins, and votes are different systems. No paid votes, real-money conversion, self-voting, or client-side authority. Account-level limits and atomic idempotent writes.
- Original cozy botanical art; reference design principles only, no copied assets or mascots. English/Russian localization and accessible mobile UI.

## Security gates
- All user data protected by RLS, server-side authorization and input validation. Test cross-account direct API access, concurrency, and role escalation. Service-role secrets server-only. Private photo bucket, safe bounded server-side re-encoding and EXIF removal, short-lived access URLs, explicit public consent and manual beta moderation.
- No real users until critical privacy/security gates pass. Implement report/block/export/delete. Do not cache private photos or signed URLs in service worker. No fake security or unsupported claims.

## Definition of done
For each stage: working end-to-end slice, migrations reproducible, tests and typecheck/lint/build executed where environment permits, responsive states, docs updated, costs still within free limits, known blockers stated. Final response must include changed files, actual test output summary, manual actions required and next recommended stage. Stop at the requested stage, not after speculative full implementation.
