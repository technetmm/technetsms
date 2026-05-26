<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Technet SMS Agent Guide

## Project Snapshot

Technet SMS is a multi-tenant School Management System built with Next.js 16.2.0, React 19.2.4, Prisma 7.5, PostgreSQL, Redis, NextAuth, next-intl, Tailwind CSS v4, and shadcn/ui-style components.

The app supports platform, school, teacher, and student workflows across English (`en`) and Myanmar (`my`) locales.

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

Database scripts load migration env files through `dotenv`. Do not swap them to plain Prisma commands unless there is a specific reason.

## Next.js 16 Rules

Before changing Next.js routing, rendering, config, metadata, middleware/proxy, Server Actions, or navigation behavior, read the relevant file under `node_modules/next/dist/docs/`.

This project uses the App Router. Important local details:

- `next.config.ts` enables `output: "standalone"`, React Compiler, and `experimental.authInterrupts`.
- `proxy.ts` is used for next-intl middleware behavior.
- Locale-prefixed routes live under `app/[locale]/`.
- Route groups include `(auth)`, `(platform)`, `(school)`, and `(teacher)`.
- Prefer Server Components by default. Add `"use client"` only when browser state, effects, event handlers, or browser-only APIs are required.

## Project Structure

- `app/`: routes, layouts, route handlers, Server Actions, and generated Prisma client output.
- `components/`: reusable UI and domain components.
- `hooks/`: client hooks.
- `i18n/`: next-intl routing, request config, navigation helpers, and locale config.
- `lib/`: domain services, auth helpers, jobs, notifications, exports, RBAC, and shared server logic.
- `messages/`: locale message files.
- `prisma/`: schema, migrations, and seed script.
- `k8s/`: Kubernetes manifests.
- `types/`: shared TypeScript types.

Do not edit generated files under `app/generated/prisma/` directly. Update `prisma/schema.prisma` and run `pnpm db:generate`.

## Data and Auth Conventions

- Use `@/lib/prisma` for database access.
- Use existing RBAC helpers in `lib/rbac.ts` and permission helpers in `lib/permissions.ts` before adding new authorization logic.
- Use `getServerAuth()` from `auth.ts` where the current authenticated session is needed.
- Keep tenant and school scoping explicit in queries. Avoid cross-tenant reads or writes.
- Validate action and route inputs with existing Zod patterns.
- For auditable business changes, use existing audit/notification helpers when nearby code does.

## Internationalization

- The supported locales are configured in `i18n/config.ts`.
- Use `next-intl` helpers and existing message files rather than hard-coded user-facing text in localized routes.
- When adding user-visible text, update both English and Myanmar messages unless the existing area is intentionally not localized.

## UI Conventions

- Reuse existing components from `components/ui/` and domain components before adding new primitives.
- Match the current dashboard/application style: dense, clear, operational UI rather than marketing-page layouts.
- Use Tailwind CSS v4 conventions already present in the repo.
- Use `lucide-react` icons for icon buttons and common actions when an icon is needed.

## Jobs, Cron, and Notifications

- Background jobs live under `lib/jobs/` and Inngest integration lives under `lib/inngest/` and `app/api/inngest/`.
- Cron-style API routes live under `app/api/cron/`.
- Push notification logic is under `lib/push/`, `lib/notifications/`, and `app/api/push/`.
- Keep cron secrets and other sensitive values in environment variables.

## Database Changes

- Schema changes go through `prisma/schema.prisma` plus a migration in `prisma/migrations/`.
- After schema changes, run `pnpm db:generate`.
- For migration safety, run `pnpm db:migrate:status` when database access is available.
- Do not hand-edit generated Prisma client files.

## Deployment and Infra

- Docker setup has been removed from this project. Do not add Dockerfiles, compose files, `.dockerignore`, Docker package scripts, or Docker-oriented docs unless explicitly requested.
- Kubernetes manifests are still kept in `k8s/`.
- Deployment notes currently target Vercel plus Supabase Postgres.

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
