# AGENTS.md — BLOOMVERSE

## Mission
Build BLOOMVERSE, a mobile-first social game about real ornamental houseplants. The current direction is [Living Plants V2](LIVING_PLANTS_V2.md): expressive companions while preserving the working garden and social features. Read the baseline [PRODUCT_SPEC.md](PRODUCT_SPEC.md), adopted [V1.1 update](PRODUCT_SPEC_ADDENDUM_V1.1.md), and [requirements reconciliation](docs/REQUIREMENTS_CURRENT.md). V2 supersedes conflicting product sequencing; existing security gates remain mandatory. The MVP is a closed 18+ beta with zero additional cash budget, no hardware and no paid APIs. Do not implement cannabis or regulated plant communities.

## Workflow
- The owner authorized transferring all four live rigs and facial expressions into plant rooms on 2026-12-11, preserving care, gifts and existing functions. This supersedes the earlier lab-only restriction below. Local greenhouse rooms, online rooms/profiles and existing gift scenes share the approved rigs. Keep original portraits intact. No merge, deployment, live stack restart or user-data changes. See [room integration](docs/design/living-rooms/INTEGRATION.md) and [facial layers](docs/design/companions/FACES.md).
- Read both specs, the [roadmap](docs/ROADMAP.md) and the [V1.1 audit](docs/V1_1_AUDIT.md). Verify current behavior in its owning source before changing it. Use [CODEX_UPDATE_PROMPT.md](CODEX_UPDATE_PROMPT.md) for the update workflow.
- Keep the existing default-off `/labs/monstera` review route alongside the authorized rooms. Each character retains distinct movement, touch feedback and insect response. The selectable Cheerful profile with 50 EN/RU line pairs remains a lab option; do not silently migrate server personality fields. [Companion prototype and review instructions](docs/design/companions/PROTOTYPE.md). Keep builds/tests in the separate worktree and online fixtures isolated.
- The current four-character approval includes room integration in the separate worktree; public deployment still needs separate approval. Further characters and RPG progression are out of scope. Use the original visual identities approved for the project. Existing Web Push, Care Streaks and social features must remain. Pending MVP operational gates still apply. Local AI is an optional later experiment that requires separate authorization. [Stage 0 evidence](docs/LIVING_PLANTS_STAGE0.md) and the [Stage 1 Monstera report](docs/design/monstera-v2/PROTOTYPE.md) record earlier work.
- Work in small vertical slices following the baseline spec and roadmap. Update `docs/PROGRESS.md` and decisions after every slice. Report test results only for tests actually executed.
- Write TypeScript strict, maintainable React, SQL migrations, unit/integration and end-to-end tests. Use existing package manager/lockfile; for a new repo choose npm. Prefer stable dependencies. Never commit `.env`, credentials, real user data or private photo URLs.
- Do not create a paid account, buy a domain, enable billing, deploy to production, or publish real personal data without explicit approval. Local implementation must work even without external credentials. Clearly mark demo content and keep it out of production.
- Retain the React/TypeScript/Vite PWA, self-hosted Supabase/Postgres, Node gateway and approved original character and room art. Keep native apps, a 3D engine, AI, sensors, a marketplace and payment integration out of the MVP. Record assumptions and propose scope changes explicitly.

## Non-negotiable product rules
- Each character represents a real plant. Owner controls posts and visibility. Private by default.
- Reward timely care and checking, including deciding NOT to water. No points for repeated watering. Happiness is a game score, never a health diagnosis.
- Weekly photo; no loss of historical XP for missed check-ins. Freshness/ranking rules in spec.
- Hearts, XP, coins, and votes are different systems. No paid votes, real-money conversion, self-voting, or client-side authority. Account-level limits and atomic idempotent writes.
- Original cozy botanical art; reference design principles only, no copied assets or mascots. Preserve approved art when rigging. For Fred, Bella and Spike, use the same original portrait for the selector thumbnail and the animated hero, keeping its silhouette, texture, face, accessories and pot. Keep the approved Monstera rig. English/Russian localization and accessible mobile UI.

## Security gates
- Protect user data with RLS, server-side authorization and input validation. Apply server authority to all MVP progression and social mutations. Test cross-account direct API access, concurrency and role escalation. Keep service-role secrets server-only.
- Keep photo storage private with authorized, revocable read access. Validate and bound server-side re-encoding, remove EXIF/GPS, require explicit sharing consent and manual beta moderation. If signed URLs are introduced, keep them short-lived.
- No real users until critical privacy/security gates pass. Implement report/block/export/delete. Do not cache private photos or signed URLs in service worker. No fake security or unsupported claims.

## Definition of done
For each stage: working end-to-end slice, migrations reproducible, tests and typecheck/lint/build executed where environment permits, responsive states, docs updated, costs still within free limits, known blockers stated. Final response must include changed files, actual test output summary, manual actions required and next recommended stage. Stop at the requested stage, not after speculative full implementation.
