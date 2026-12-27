# Security & Threat Model — my-site

Read this before modifying `convex/guestbook*`, public form inputs, server-only modules, or environment variables.

## Trust Boundaries & File-Path Enforcement

Boundaries are encoded in file paths and enforced mechanically via `.oxlintrc.json` and `tools/oxlint/guardrails.mjs`:

1. **Public / Unauthenticated Clients** (`*.client.ts`, `src/components/**`, `src/hooks/**`, `src/prototypes/**`) — Browses static pages, 3D/WebGPU prototypes, and guestbook UI. Public client env vars are validated in `src/env.client.ts`.
2. **Server-Only Modules & Secrets** (`*.server.ts`, `env.server.ts`) — Reserved for server-only logic, Node built-ins, and private secrets; unreachable from client paths.
3. **Guestbook Convex Backend** (`convex/guestbook.ts`, `convex/guestbookActions.ts`) — Accepts public submissions (name, message, optional signature) stored in Convex and displayed publicly once approved; holds `OPENAI_API_KEY` in the Convex runtime.
4. **Static Assets & MDX Content** — Local repo content compiled at build time; never evaluate untrusted remote scripts or unsanitized HTML from user submissions.

## Required Controls & Known Findings

- **Admin moderation must not be public:** Moderation functions (such as approving or deleting guestbook entries) must be `internalMutation` or gated by an admin secret/auth check.
  - *Open finding:* `guestbook.approveEntry` in `convex/guestbook.ts` is currently a public `mutation` without auth—convert it to `internalMutation` (or add admin auth) before relying on moderation against hostile traffic.
- **Guestbook input safety:** Enforce strict length limits on `name`, `message`, and `signature` payloads; render user-supplied text as React text nodes (never `dangerouslySetInnerHTML`); validate any SVG/data-URL signature payload before rendering.
- **Secret hygiene:** Never expose Convex deploy keys, private API keys, or moderation tokens via `NEXT_PUBLIC_*` environment variables. Read server-only secrets exclusively in `env.server.ts` (or Convex env inside `convex/`).

## Verification

Run `pnpm verify` (`typecheck`, `lint`, `build`, `check:md`) and `pnpm run doctor` before merging; run `pnpm knip` periodically to keep dead code out.
