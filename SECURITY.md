# Security & Threat Model — my-site

Lightweight security boundaries for this personal site and interactive prototype playground.

## Trust Boundaries

1. **Public Visitors** — Unauthenticated clients browsing static pages, 3D/WebGPU prototypes, and the guestbook.
2. **Guestbook Convex Backend (`convex/guestbook.ts`, `convex/guestbookActions.ts`)** — Accepts public submissions (name, message, optional signature) stored in Convex and displayed publicly once approved.
3. **Static Assets & MDX Content** — Local repo content compiled at build time; never evaluate untrusted remote scripts or unsanitized HTML from user submissions.

## Required Controls & Known Findings

- **Admin moderation must not be public:** Moderation functions (such as approving or deleting guestbook entries) must be `internalMutation` or gated by an admin secret/auth check.
  - *Open finding:* `guestbook.approveEntry` in `convex/guestbook.ts` is currently a public `mutation` without auth—convert it to `internalMutation` (or add admin auth) before relying on moderation against hostile traffic.
- **Guestbook input safety:** Enforce strict length limits on `name`, `message`, and `signature` payloads; render user-supplied text as React text nodes (never `dangerouslySetInnerHTML`); validate any SVG/data-URL signature payload before rendering.
- **Secret hygiene:** Never expose Convex deploy keys, private API keys, or moderation tokens via `NEXT_PUBLIC_*` environment variables.

## Verification

Run `pnpm verify` (`tsc --noEmit`, `oxlint`, `next build`) before merging; run `pnpm knip` periodically to keep dead code out.
