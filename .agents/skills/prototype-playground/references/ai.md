# AI-Backed Prototypes

The Vercel AI SDK (`ai`) and `zod` are installed.

- **Server-side only**: call models from a Route Handler under `src/app/api/<slug>/` — never expose API keys to the client.
- **Layout constraints in system prompts**: when a model generates UI or structured layout, specify explicit bounds in the system prompt (max columns, no wide tables, short copy) rather than relying on CSS overflow alone.
- **Defensive parsing**: prefer structured output validated with `zod`; when parsing raw text JSON, extract the first `{...}` block before `JSON.parse`.
- **Document in `HOW_IT_WORKS.md`**: fill the **AI Usage** section with model ID, rationale, call shape, key parameters, system prompt summary, user prompt shape, and required env vars.
