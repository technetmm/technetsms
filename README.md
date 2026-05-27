# Technet SMS

Technet SMS is a multi-tenant School Management System for platform operators, school administrators, and teachers. It is built with Next.js 16.2.0, React 19.2.4, Prisma 7.5, PostgreSQL, NextAuth, next-intl, Tailwind CSS v4, Firebase Cloud Messaging, Inngest, and shadcn/ui-style components.

The application supports English (`en`) and Myanmar (`my`) locale-prefixed routes.

## What This Project Includes

- Platform portal for tenant, subscription, device approval, notification, and settings workflows.
- School portal for students, staff, accounts, subjects, courses, classes, sections, enrollments, analytics, reporting, timetable, attendance, invoices, payments, payroll, exports, notifications, replacement classes, cancelled classes, and class action requests.
- Teacher portal for dashboard, sections, students, timetable, attendance, student attendance, replacement classes, requests, notifications, profile, and settings.
- Authentication and account security with credentials login, email verification, 2FA, device approval, active-session locking, session activity tracking, and audit logs.
- Background jobs for teacher reminders, monthly invoices, monthly payroll, timetable cleanup, attendance locking, and domain event aggregation.
- Firebase push notifications plus in-app notifications and a realtime stream endpoint.

## Tech Stack

- `next@16.2.0` with App Router, React Compiler, standalone output, and `experimental.authInterrupts`.
- `react@19.2.4`.
- Prisma ORM (`prisma@7.5.0`, `@prisma/client@7.5.0`) with PostgreSQL through `@prisma/adapter-pg`.
- NextAuth v4 credentials provider with Prisma adapter.
- `next-intl` with always-prefixed `en` and `my` routes.
- Tailwind CSS v4, `lucide-react`, and local shadcn/ui-style primitives.
- Firebase client/admin SDKs for push messaging.
- Inngest for scheduled and event-driven background work.
- Puppeteer/Chromium, ExcelJS, and PDF helpers for exports.

## Quick Start

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Configure Environment

Create local environment files with secure project-specific values. Database scripts use `dotenv` with migration profiles, so keep the expected `.env.migrate`, `.env.migrate.prod`, and `.env.migrate.uat` files when using the matching scripts.

Core variables:

- `DATABASE_URL`
- `DIRECT_URL`
- `AUTH_SECRET` or `NEXTAUTH_SECRET`
- `NEXTAUTH_URL`
- `APP_TIME_ZONE` (optional, defaults to `Asia/Yangon`)

Email variables:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_SECURE`
- `FROM_EMAIL`
- `FROM_NAME`

Firebase push variables:

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_VAPID_KEY`
- `FIREBASE_ADMIN_PROJECT_ID`
- `FIREBASE_ADMIN_CLIENT_EMAIL`
- `FIREBASE_ADMIN_PRIVATE_KEY`

Job and cron variables:

- `PUSH_REMINDER_CRON_SECRET`
- `PUSH_REMINDER_LEAD_MINUTES` (optional, defaults to `2`)
- `REPLACEMENT_CLASS_CRON_SECRET`
- `INNGEST_DEV` (optional local override)

Seed variables:

- `SEED_SUPER_ADMIN_EMAIL`
- `SEED_SUPER_ADMIN_NAME`
- `SEED_SUPER_ADMIN_PASSWORD`

Export/runtime variables:

- `PUPPETEER_EXECUTABLE_PATH` (optional)
- `VERCEL` and AWS Lambda runtime variables are handled automatically when present.

### 3. Generate Prisma Client

```bash
pnpm db:generate
```

The generated Prisma client is written to `app/generated/prisma/`. Do not edit generated files directly.

### 4. Apply Migrations

```bash
pnpm db:migrate:deploy
```

### 5. Seed Initial Data

```bash
pnpm db:seed
```

### 6. Start Development

```bash
pnpm dev
```

The app redirects unprefixed paths through next-intl middleware to locale-prefixed paths such as `/en/school/dashboard`.

## Scripts

Development:

- `pnpm dev`
- `pnpm build`
- `pnpm start`
- `pnpm lint`

Default database profile (`.env.migrate`):

- `pnpm db:generate`
- `pnpm db:migrate`
- `pnpm db:migrate:deploy`
- `pnpm db:migrate:status`
- `pnpm db:reset`
- `pnpm db:seed`
- `pnpm db:studio`

Production profile (`.env.migrate.prod`):

- `pnpm db:prod:generate`
- `pnpm db:prod:migrate`
- `pnpm db:prod:migrate:deploy`
- `pnpm db:prod:migrate:status`
- `pnpm db:prod:reset`
- `pnpm db:prod:seed`
- `pnpm db:prod:studio`

UAT profile (`.env.migrate.uat`):

- `pnpm db:uat:generate`
- `pnpm db:uat:migrate`
- `pnpm db:uat:migrate:deploy`
- `pnpm db:uat:migrate:status`
- `pnpm db:uat:reset`
- `pnpm db:uat:seed`
- `pnpm db:uat:studio`

Release gates:

- `pnpm release:build-gate`
- `pnpm release:migration-gate`
- `pnpm release:check`

## Project Structure

- `app/`: App Router routes, layouts, route handlers, server actions, and generated Prisma client output.
- `app/[locale]/`: localized routes for auth, platform, school, teacher, and signup workflows.
- `app/api/`: NextAuth, device approval, notifications, push subscription/reminder, realtime, Inngest, cron, and user preference routes.
- `components/`: reusable UI primitives and domain components.
- `hooks/`: client hooks.
- `i18n/`: locale config, next-intl routing, navigation, and request setup.
- `lib/`: auth, Prisma access, RBAC, permissions, notifications, push, exports, billing, jobs, scheduling, realtime, and shared domain services.
- `messages/`: English and Myanmar message catalogs.
- `prisma/`: schema, migrations, and seed script.
- `types/`: shared TypeScript types.

## Routing and Access Control

- Locale-prefixed routes live under `app/[locale]/`; supported locales are configured in `i18n/config.ts`.
- `proxy.ts` applies next-intl routing, redirects anonymous users away from protected portal routes, and enforces high-level role gates.
- Platform routes require `SUPER_ADMIN`.
- Teacher routes require `TEACHER` and a `schoolId`.
- School administration routes require `SCHOOL_SUPER_ADMIN`, `SCHOOL_ADMIN`, or `SUPER_ADMIN` and a `schoolId`.
- Server-side code should still use the existing RBAC and permission helpers in `lib/rbac.ts` and `lib/permissions.ts`.

## Background Jobs and Cron Endpoints

Inngest is served from:

```text
/api/inngest
```

Registered functions include:

- `teacher-reminder-cron` every minute.
- `monthly-invoice-cron` at 00:00 UTC on day 1.
- `monthly-payroll-cron` at 00:10 UTC on day 1.
- `cleanup-timetable-cron` daily at 02:00 UTC.
- `lock-completed-session-attendance` after `session.completed` events.
- `aggregate-attendance-marked` and `aggregate-payroll-generated` event handlers.

HTTP cron endpoints:

- `POST /api/push/teacher-reminders` with `x-cron-secret: <PUSH_REMINDER_CRON_SECRET>`.
- `POST /api/cron/cleanup-replacement-classes` with `x-cron-secret: <REPLACEMENT_CLASS_CRON_SECRET>`.

## Data Model Scope

The Prisma schema currently includes tenancy and identity (`Tenant`, `User`, `Subscription`, `Account`, `Session`, `VerificationToken`, `LoginApprovalRequest`), school organization (`Branch`, `Staff`, `Student`), academics (`Subject`, `Course`, `CourseSubject`, `Class`, `Section`, `SectionStaff`, `Timetable`), scheduling (`TimetableCancellation`, `ReplacementClass`, `ClassSession`, `ClassActionRequest`), attendance (`Attendance`, `StaffAttendance`, `AttendanceCorrection`), progress, finance (`Invoice`, `Payment`, `Refund`, `Payroll`, `PayrollRun`, `PayrollSnapshot`, `PayrollAdjustment`), notifications (`Notification`, `PushSubscription`), and audit logs.

## Deployment Notes

- The current deployment target is Vercel with Supabase Postgres.
- `next.config.ts` uses `output: "standalone"`.
- Docker setup has been removed from this project.
- Before release, run `pnpm release:check` when database access and required secrets are available.
