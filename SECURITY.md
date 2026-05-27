# Security Policy

Technet SMS handles school, staff, student, attendance, payroll, invoice, and authentication data. Treat all tenant data, credentials, device approval state, push tokens, and exports as sensitive.

## Supported Versions

This repository is private and currently supports the active mainline only.

| Version | Supported |
| ------- | --------- |
| `main` / current deployment branch | Yes |
| Older branches, forks, or local snapshots | No, unless explicitly agreed |

## Reporting a Vulnerability

Report suspected vulnerabilities privately to the project owner or repository maintainers. Do not open public issues or pull requests containing exploit details, secrets, personal data, school data, or screenshots of sensitive records.

Include:

- A short description of the issue and affected workflow.
- Reproduction steps with the minimum data needed.
- The role, tenant/school context, and route or API endpoint involved.
- Impact assessment, such as cross-tenant access, privilege escalation, data exposure, account takeover, or denial of service.
- Any relevant logs with secrets, tokens, cookies, email addresses, phone numbers, and student/staff identifiers redacted.

Maintainers should acknowledge valid reports as soon as practical, triage severity, prepare a private fix, and coordinate release timing before broad disclosure.

## Security-Sensitive Areas

- Authentication lives in `auth.ts`, `app/api/auth/`, and `lib/auth/`.
- High-level route gating and request headers are handled in `proxy.ts`.
- RBAC and permission helpers live in `lib/rbac.ts`, `lib/permissions.ts`, and `lib/modules/permissions/`.
- Tenant and school scoping must be explicit in Prisma queries.
- Database access should go through `@/lib/prisma`.
- Cron routes rely on secret headers and must stay non-public in practice.
- Firebase push credentials, VAPID keys, SMTP credentials, auth secrets, and database URLs must remain in environment variables.
- Generated Prisma client files under `app/generated/prisma/` must not be edited by hand.

## Secret Handling

Never commit real values for:

- `DATABASE_URL` or `DIRECT_URL`
- `AUTH_SECRET` or `NEXTAUTH_SECRET`
- SMTP credentials
- Firebase admin private keys and client credentials
- Firebase web config values that are not intended for the active deployment
- `PUSH_REMINDER_CRON_SECRET`
- `REPLACEMENT_CLASS_CRON_SECRET`
- Seed super admin credentials

Rotate secrets immediately if they are exposed in commits, logs, screenshots, generated files, support tickets, or chat transcripts.

## Secure Development Expectations

- Validate route handler and Server Action inputs with Zod or existing validation patterns.
- Enforce both role authorization and tenant/school scoping on server-side operations.
- Avoid relying only on UI visibility or `proxy.ts` redirects for sensitive authorization.
- Use existing audit and notification helpers for auditable business changes when nearby code does.
- Keep server-only logic out of Client Components.
- Do not log credentials, verification codes, session tokens, approval tokens, private keys, or raw personal data.
- Keep cron endpoints protected with `x-cron-secret` checks.
- Run `pnpm lint` for TypeScript/UI changes and `pnpm release:check` before releases when the required services and secrets are available.
