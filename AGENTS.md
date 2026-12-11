# AGENTS.md — BLOOMVERSE

## Mission
Build BLOOMVERSE, a mobile-first social game about real ornamental houseplants. The current direction is [Living Plants V2](LIVING_PLANTS_V2.md): expressive companions while preserving the working garden and social features. Read the baseline [PRODUCT_SPEC.md](PRODUCT_SPEC.md), adopted [V1.1 update](PRODUCT_SPEC_ADDENDUM_V1.1.md), and [requirements reconciliation](docs/REQUIREMENTS_CURRENT.md). V2 supersedes conflicting product sequencing; existing security gates remain mandatory. The MVP is a closed 18+ beta with zero additional cash budget, no hardware and no paid APIs. Do not implement cannabis or regulated plant communities.

## Workflow
- Read both specs, the [roadmap](docs/ROADMAP.md) and the [V1.1 audit](docs/V1_1_AUDIT.md). Verify current behavior in its owning source before changing it. Use [CODEX_UPDATE_PROMPT.md](CODEX_UPDATE_PROMPT.md) for the update workflow.
- Current authorized scope is V2 Stage 1 visual references, approved by the owner on 2026-12-11. Three candidates are in [the approval package](docs/design/monstera-v2/README.md); no candidate is selected yet. Obtain visual approval before final art, layers/rig or prototype implementation. Do not merge, deploy, start/restart the live stack, or change user data. Keep builds/tests in a separate worktree and online fixtures isolated. [Stage 0 evidence](docs/LIVING_PLANTS_STAGE0.md) remains historical.
- After Stage 0, request owner approval before the Monstera prototype. Obtain approval of original visual references before final art, then approval of the prototype before expanding the library. Existing Web Push, Care Streaks and social features must remain; pending MVP operational gates are not waived by V2. Local AI is a later optional, separately authorized experiment, not a Stage 0 dependency.
- Work in small vertical slices following the baseline spec and roadmap. Update `docs/PROGRESS.md` and decisions after every slice. Report test results only for tests actually executed.
- Write TypeScript strict, maintainable React, SQL migrations, unit/integration and end-to-end tests. Use existing package manager/lockfile; for a new repo choose npm. Prefer stable dependencies. Never commit `.env`, credentials, real user data or private photo URLs.
- Do not create a paid account, buy a domain, enable billing, deploy to production, or publish real personal data without explicit approval. Local implementation must work even without external credentials. Clearly mark demo content and keep it out of production.
- Retain the React/TypeScript/Vite PWA, self-hosted Supabase/Postgres, Node gateway and approved original character and room art. Keep native apps, a 3D engine, AI, sensors, a marketplace and payment integration out of the MVP. Record assumptions and propose scope changes explicitly.

## Non-negotiable product rules
- Each character represents a real plant. Owner controls posts and visibility. Private by default.
- Reward timely care and checking, including deciding NOT to water. No points for repeated watering. Happiness is a game score, never a health diagnosis.
- Weekly photo; no loss of historical XP for missed check-ins. Freshness/ranking rules in spec.
- Hearts, XP, coins, and votes are different systems. No paid votes, real-money conversion, self-voting, or client-side authority. Account-level limits and atomic idempotent writes.
- Original cozy botanical art; reference design principles only, no copied assets or mascots. English/Russian localization and accessible mobile UI.

## Security gates
- Protect user data with RLS, server-side authorization and input validation. Apply server authority to all MVP progression and social mutations. Test cross-account direct API access, concurrency and role escalation. Keep service-role secrets server-only.
- Keep photo storage private with authorized, revocable read access. Validate and bound server-side re-encoding, remove EXIF/GPS, require explicit sharing consent and manual beta moderation. If signed URLs are introduced, keep them short-lived.
- No real users until critical privacy/security gates pass. Implement report/block/export/delete. Do not cache private photos or signed URLs in service worker. No fake security or unsupported claims.

## Definition of done
For each stage: working end-to-end slice, migrations reproducible, tests and typecheck/lint/build executed where environment permits, responsive states, docs updated, costs still within free limits, known blockers stated. Final response must include changed files, actual test output summary, manual actions required and next recommended stage. Stop at the requested stage, not after speculative full implementation.
