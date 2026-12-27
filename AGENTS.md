<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Verification & Security

- Read [`SECURITY.md`](./SECURITY.md) before touching `convex/guestbook*`, public form inputs, or environment variables.
- Before declaring any task done, run `pnpm verify` (`typecheck`, `lint`, `build`, `check:md`) and `pnpm run doctor` and confirm exit code 0. Run `pnpm knip` when removing or refactoring files.

## File-Path Boundaries

Runtime, security, and performance constraints are lifted into file paths and enforced mechanically by `.oxlintrc.json`:

- `*.server.ts` / `*.server.tsx` — Server-only code and Node built-ins; isolated from client bundles.
- `*.client.ts` / `*.client.tsx` — Client-safe modules; cannot pull in server-only modules or Node built-ins.
- `env.server.ts` / `env.client.ts` — Validated environment entry points (`src/env.client.ts` for `NEXT_PUBLIC_*` and `NODE_ENV`; add `src/env.server.ts` when introducing server-only app secrets).
- `src/hooks/**` — Home for external subscriptions and DOM/browser lifecycle hooks outside product UI components.
- `*.hot.ts` — Allocation-free hot-path modules for tight render/simulation loops.

## UI checks

Use agent-browser for UI checks (pnpm add -g agent-browser && agent-browser install). Before first use, run `agent-browser skills get core` and follow it. Before declaring a UI change done, open the dev server, snapshot, click through the changed flow, and check console errors.

## Prototype playground

Skill Hunter prototype playground (`src/prototypes/`, `/skill-hunter`): read `.agents/skills/prototype-playground/SKILL.md`.

## ui-sdk

Before using `ui-sdk` (`@ui-sdk/react`, `@ui-sdk/core`), follow `.agents/skills/ui-sdk/SKILL.md` and read `node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component from behaviors, also search `node_modules/@ui-sdk/react/docs/core.md` by heading and read `rendering.md` next to it.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
