# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Common Development Tasks

- **Install Dependencies**: `pnpm install`
- **Start Development Server**: `pnpm dev`
- **Build for Production**: `pnpm build`
- **Run Linter**: `pnpm lint`
- **Generate Prisma Client**: `pnpm db:generate`
- **Apply Database Migrations**: `pnpm db:migrate:deploy`
- **Seed Database**: `pnpm db:seed`
- **Open Prisma Studio**: `pnpm db:studio`
- **Run Docker Compose Stack**: `docker compose up -d`
- **View Docker Logs**: `docker compose logs -f`
- **Stop Docker Compose Stack**: `docker compose down`

## High-Level Code Architecture

The project is a multi-tenant School Management System built with Next.js 16, Prisma, PostgreSQL, and Redis. It features role-based portals for `SUPER_ADMIN`, `SCHOOL_SUPER_ADMIN`, `SCHOOL_ADMIN`, `TEACHER`, and `STUDENT`.

- **`app/`**: Contains Next.js app routes, layouts, and server actions. This is where the main application logic and UI are defined, organized by locales (`[locale]/`) and user roles (`(school)`, `(student)`, `(teacher)`).
- **`components/`**: Houses reusable UI components and domain-specific components.
- **`lib/`**: Contains core domain logic, authentication services (NextAuth), billing, and background jobs (using Inngest). This directory is for business logic that can be shared across different parts of the application.
- **`prisma/`**: Defines the database schema (`schema.prisma`), database migrations, and seeding scripts. The ER Diagram is generated from this schema.
- **`i18n/`**: Handles internationalization with English and Myanmar languages.
- **`infra/` and `k8s/`**: These directories contain operational and deployment configurations, including Docker Compose and Kubernetes manifests.
- **API Endpoints**: Key API endpoints include `POST /api/push/teacher-reminders` for push notifications and `/api/inngest` for background worker functions (teacher reminders, monthly invoicing, monthly payroll).

The application utilizes NextAuth for authentication, Prisma for ORM, PostgreSQL as the primary database, and Redis for caching and session management. Tailwind CSS and shadcn/ui are used for styling and UI components.
