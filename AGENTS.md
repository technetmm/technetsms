<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Technet SMS Agent Guide

## Project Snapshot

Technet SMS is a multi-tenant School Management System built with Next.js 16.2.0, React 19.2.4, Prisma 7.5, PostgreSQL, NextAuth, next-intl, Tailwind CSS v4, Firebase Cloud Messaging, Inngest, Puppeteer/Chromium export helpers, and shadcn/ui-style components.

The app supports platform, school, and teacher workflows across English (`en`) and Myanmar (`my`) locale-prefixed routes.

## Package Manager and Commands

Use `pnpm`.

- Install: `pnpm install`
- Dev server: `pnpm dev`
- Build: `pnpm build`
- Lint: `pnpm lint`
- Generate Prisma client: `pnpm db:generate`
- Apply migrations: `pnpm db:migrate:deploy`
- Check migration status: `pnpm db:migrate:status`
- Seed: `pnpm db:seed`
- Release gate: `pnpm release:check`

Database scripts load environment files through `dotenv`. Do not replace them with plain Prisma commands unless there is a specific reason.

Profiles:

- Default database scripts use `.env.migrate`.
- Production scripts use `.env.migrate.prod`.
- UAT scripts use `.env.migrate.uat`.

## Next.js 16 Rules

Before changing Next.js routing, rendering, config, metadata, proxy/middleware behavior, Server Actions, or navigation behavior, read the relevant file under `node_modules/next/dist/docs/`.

This project uses the App Router. Important local details:

- `next.config.ts` enables `output: "standalone"`, React Compiler, and `experimental.authInterrupts`.
- `proxy.ts` is used for next-intl middleware behavior, protected route redirects, request headers, and role gates.
- Locale-prefixed routes live under `app/[locale]/`.
- Route groups include `(auth)`, `(platform)`, `(school)`, and `(teacher)`.
- There are also legacy/non-localized route folders under `app/(platform)`, `app/(school)`, and `app/(teacher)`; check call sites before moving or deleting them.
- Prefer Server Components by default. Add `"use client"` only when browser state, effects, event handlers, or browser-only APIs are required.

## Project Structure

- `app/`: routes, layouts, route handlers, Server Actions, and generated Prisma client output.
- `app/[locale]/`: localized auth, platform, school, teacher, and signup routes.
- `app/api/`: NextAuth, device approval, notification, push, realtime, Inngest, cron, reminder slot, test, and user preference route handlers.
- `components/`: reusable UI and domain components.
- `hooks/`: client hooks.
- `i18n/`: next-intl routing, request config, navigation helpers, and locale config.
- `lib/`: domain services, auth helpers, jobs, notifications, exports, push, realtime, RBAC, permissions, and shared server logic.
- `messages/`: locale message files.
- `prisma/`: schema, migrations, and seed script.
- `types/`: shared TypeScript types.

Do not edit generated files under `app/generated/prisma/` directly. Update `prisma/schema.prisma` and run `pnpm db:generate`.

## Routes and Roles

- Supported locales are configured in `i18n/config.ts`; next-intl uses an always-prefixed locale strategy.
- `proxy.ts` redirects anonymous users away from protected platform, school, and teacher routes.
- Platform routes require `SUPER_ADMIN`.
- School admin routes require `SCHOOL_SUPER_ADMIN`, `SCHOOL_ADMIN`, or `SUPER_ADMIN` plus a `schoolId`.
- Teacher routes require `TEACHER` plus a `schoolId`.
- `getServerAuth()` from `auth.ts` is the standard helper when server code needs the current authenticated session.

## Data and Auth Conventions

- Use `@/lib/prisma` for database access.
- Use existing RBAC helpers in `lib/rbac.ts`, `lib/permissions.ts`, and `lib/modules/permissions/permission.service.ts` before adding new authorization logic.
- Keep tenant and school scoping explicit in queries. Avoid cross-tenant reads or writes.
- Validate action and route inputs with existing Zod patterns.
- For auditable business changes, use existing audit/notification helpers when nearby code does.
- Authentication includes credentials login, email verification, 2FA, device approval, active-session locking, and JWT sessions through NextAuth.
- Do not log secrets, verification codes, approval tokens, session tokens, passwords, or raw personal data.

## Internationalization

- The supported locales are configured in `i18n/config.ts`.
- Use `next-intl` helpers and existing message files rather than hard-coded user-facing text in localized routes.
- When adding user-visible text, update both `messages/en.json` and `messages/my.json` unless the surrounding area is intentionally not localized.

## UI Conventions

- Reuse existing components from `components/ui/` and domain components before adding new primitives.
- Match the current dashboard/application style: dense, clear, operational UI rather than marketing-page layouts.
- Use Tailwind CSS v4 conventions already present in the repo.
- Use `lucide-react` icons for icon buttons and common actions when an icon is needed.
- Keep server-only imports and Prisma access out of Client Components.

## Jobs, Cron, Notifications, and Realtime

- Background jobs live under `lib/jobs/`.
- Inngest integration lives under `lib/inngest/` and `app/api/inngest/`.
- Cron-style API routes live under `app/api/cron/` and `app/api/push/teacher-reminders`.
- Push notification logic is under `lib/push/`, `lib/notifications/`, `components/notifications/`, and `app/api/push/`.
- Realtime code lives under `lib/realtime/` and `app/api/realtime/stream`.
- Keep cron secrets and other sensitive values in environment variables.
- `POST /api/push/teacher-reminders` requires `x-cron-secret` matching `PUSH_REMINDER_CRON_SECRET`.
- `POST /api/cron/cleanup-replacement-classes` requires `x-cron-secret` matching `REPLACEMENT_CLASS_CRON_SECRET`.

## Database Changes

- Schema changes go through `prisma/schema.prisma` plus a migration in `prisma/migrations/`.
- The Prisma client generator outputs to `app/generated/prisma`.
- After schema changes, run `pnpm db:generate`.
- For migration safety, run `pnpm db:migrate:status` when database access is available.
- Do not hand-edit generated Prisma client files.
- Current model areas include tenancy/identity, school organization, academics, scheduling, attendance, progress, finance, notifications, push subscriptions, audit logs, and class action requests.

## Environment and Secrets

Common runtime variables include:

- `DATABASE_URL`, `DIRECT_URL`
- `AUTH_SECRET` or `NEXTAUTH_SECRET`, `NEXTAUTH_URL`
- `APP_TIME_ZONE`
- SMTP variables: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, `FROM_EMAIL`, `FROM_NAME`
- Firebase client variables: `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, `NEXT_PUBLIC_FIREBASE_VAPID_KEY`
- Firebase admin variables: `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`
- Job variables: `PUSH_REMINDER_CRON_SECRET`, `PUSH_REMINDER_LEAD_MINUTES`, `REPLACEMENT_CLASS_CRON_SECRET`, `INNGEST_DEV`
- Seed variables: `SEED_SUPER_ADMIN_EMAIL`, `SEED_SUPER_ADMIN_NAME`, `SEED_SUPER_ADMIN_PASSWORD`
- Export variable: `PUPPETEER_EXECUTABLE_PATH`

Never commit real secret values.

## Deployment and Infra

- Docker setup has been removed from this project. Do not add Dockerfiles, compose files, `.dockerignore`, Docker package scripts, or Docker-oriented docs unless explicitly requested.
- Deployment notes currently target Vercel plus Supabase Postgres.
- `next.config.ts` uses standalone output.

## Code Style

- TypeScript is strict; keep types precise and avoid unnecessary `any`, even though ESLint does not forbid it.
- Use the `@/*` path alias from `tsconfig.json`.
- Keep server-only code out of Client Components.
- Prefer small, local changes that follow the surrounding module’s patterns.
- Do not introduce new dependencies unless they clearly reduce complexity and fit the existing stack.

## Before Finishing

Run the narrowest useful verification for the change:

- Docs/config-only changes: check formatting or parse the touched config when practical.
- TypeScript/UI changes: run `pnpm lint`; run `pnpm build` when the change affects routing, server/client boundaries, Next config, or shared behavior.
- Prisma changes: run `pnpm db:generate` and an appropriate migration status/deploy command if database access is available.

If a command cannot run because local services or secrets are missing, report that clearly.
