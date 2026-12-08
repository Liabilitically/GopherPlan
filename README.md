# Gradpath — Personalized College Graduation Planner

Gradpath is an academic degree-audit and graduation-planning portal built with Next.js (App Router, TypeScript), Tailwind CSS, Supabase Auth & PostgreSQL, PDF.js, and a deterministic degree-requirement & scheduling engine.

Initial catalog scope focuses on **University of Minnesota Twin Cities — College of Science and Engineering — Electrical Engineering B.E.E. (`026421707`)** across catalog years **Fall 2024**, **Fall 2025**, and **Fall 2026**, using official Coursedog catalog rules and GopherGrades (`umn.lol`) historical grade distributions.

## Required Credentials & Environment Setup

1. Copy `.env.example` to `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

2. Configure the following credentials in `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Your Supabase publishable key (`sb_publishable_...`).
   - `SUPABASE_SECRET_KEY` — Server-only Supabase secret key (`sb_secret_...`, required for `npm run seed`, administrative CSV imports, and full account deletion).
   - `NEXT_PUBLIC_SITE_URL` — Application origin (`http://localhost:3000` locally).

3. In your Supabase project dashboard:
   - Enable **Email** and **Google** OAuth providers under **Authentication → Providers**, and add `http://localhost:3000/auth/callback` to Redirect URLs.
   - Apply the database schema migration in `supabase/migrations/202612060001_initial_schema.sql`.

4. Seed the UMN Electrical Engineering catalog and GopherGrades stats:

   ```bash
   npm run seed
   ```

   Or execute `supabase/seed.sql` in the Supabase SQL Editor (running `npm run seed` also seeds the full `rules_json` catalog-year structures and `requirement_course_mappings`).

5. To update course data or grade statistics from an administrative CSV later:

   ```bash
   npm run import:csv -- path/to/courses.csv
   ```

## Local Development & Verification

```bash
npm install
npm run test    # Run Vitest suite (APAS parser, PDF.js extractor, Degree Engine, Planner)
npm run lint    # ESLint checks
npm run build   # Production Next.js build
npm run dev     # Start local server at http://localhost:3000
```
