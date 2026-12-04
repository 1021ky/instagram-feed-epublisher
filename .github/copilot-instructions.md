# Copilot Instructions

## Verification gate & agent guidelines

Before concluding any code, UI, API, configuration, or documentation change, follow the repository-wide guidelines and mandatory pre-completion verification gate (`pnpm verify`):

- Repository agent guidelines: [`AGENTS.md`](../AGENTS.md)
- Pre-completion verification gate SOP (`pnpm verify` checklist & Playwright E2E decision criteria): [`.agent/skills/verification-gate/SKILL.md`](../.agent/skills/verification-gate/SKILL.md)

## Logging policy

Direct `console.*` calls are forbidden in application code under `webapp/app/**` and `webapp/src/**` (enforced by `eslint/no-console: "error"` in `webapp/.oxlintrc.json`; exceptions are limited to `src/lib/logger.ts`, `src/lib/client/logger.ts`, and test files). Always use the environment-appropriate structured logger:

- **Server (`webapp/app/api/**`, `webapp/src/lib/**` server code)**: `getLogger("<category>")` from `@/lib/logger` (`@logtape/logtape` + Winston).
- **Client (`"use client"` hooks/components)**: `getClientLogger("<category>")` from `@/lib/client/logger` (`@logtape/logtape` + `getConsoleSink`, browser-safe; never import `@/lib/logger` or `node:*` modules in client bundles).

### Levels

- **error**: user-facing failures or unexpected exceptions. Log the problem, relevant identifiers (request ID, user/provider), and any upstream status/text. Avoid verbose data or secrets.
- **warn**: recoverable degradation or non-blocking fallback (e.g., hashtag auto-suggestion fetch failure, best-effort client sign-out failure, image optimization fallback).
- **info**: successful major events (`EPUB` generation, feed retrieval, login/auth requests). Include counts, sanitized metadata, or duration.
- **debug**: detailed context for troubleshooting (request params, token lengths, branch decisions). Do not include full tokens or secrets; redaction (e.g., log length only) is required.

### Message format

- Pass a dot-delimited category to `getLogger("component")` / `getClientLogger("component")` (e.g., `api.auth`, `api.epub`, `instagram.graph-client`, `features.feed-filter`).
- Keep the message concise and place variable data inside structured metadata objects so logs remain machine-readable.
- Mask secrets: never log raw tokens or OAuth codes/states—log only lengths or masked values such as `accessTokenLength` / `***(len)`.

### Environmental behavior

- **Server (`LOG_LEVEL`, validated via `getLoggerEnv` in `webapp/src/lib/env.ts`)**:
  - Supported values: `trace` | `debug` | `info` | `warning` | `error` | `fatal` | `silent`. Default is `info` (`silent` when `NODE_ENV=test`).
  - **Production (`NODE_ENV=production` / Cloud Run)**: outputs ANSI-free, single-line Cloud Logging compatible JSON to stdout with `severity` (`DEBUG` / `INFO` / `WARNING` / `ERROR` / `CRITICAL`), `timestamp`, `category`, `message`, and structured metadata fields.
  - **Local development (`NODE_ENV=development`)**: outputs colorized logs to stdout and JSON lines to `webapp/logs/YYYY-MM-DD.log`.
  - **Test & E2E suppression**: `NODE_ENV=test` or `LOG_LEVEL=silent` suppresses both stdout and file transports completely.
- **Client (`NEXT_PUBLIC_LOG_LEVEL`, validated via `getPublicEnv` in `webapp/src/lib/env.ts`)**:
  - Supported values: `debug` | `info` | `warn` | `error` | `silent`.
  - Defaults: `warn` in `production` (`warn` and `error` only), `debug` in `development`, and `silent` in `test`.
  - Playwright E2E (`webapp/playwright.config.ts`) sets both `LOG_LEVEL=silent` and `NEXT_PUBLIC_LOG_LEVEL=silent` so expected negative-path E2E scenarios emit zero terminal/browser stack-trace noise.

### Implementation checklist

1. Never write bare `console.*` in `webapp/app/**` or `webapp/src/**`; choose `getLogger` (server) or `getClientLogger` (client).
2. Choose the lowest severity necessary to describe the event (`info` for milestones, `debug` for diagnostics, `warn` for recoverable fallbacks, `error` for failures).
3. Populate structured metadata with identifiers (route, user ID, hashtags, `error`) instead of embedding them into the message string.
4. Keep log messages user-neutral—detail belongs in the metadata.
5. Follow existing category conventions and consult this policy before adding new logs so future maintainers can follow the same pattern.
