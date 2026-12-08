-- Gradpath Initial PostgreSQL Schema & Row-Level Security Policies
-- Supports multi-university, catalog-year-versioned degree rules, course catalog + GopherGrades stats,
-- and private per-student academic profiles, parsed APAS records, and graduation plans.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. INSTITUTION & CATALOG TABLES (Readable by authenticated and anon catalog visitors)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.universities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  campus TEXT NOT NULL,
  location TEXT NOT NULL,
  catalog_base_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.degree_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id UUID NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  program_code TEXT NOT NULL,
  college TEXT NOT NULL,
  name TEXT NOT NULL,
  degree_type TEXT NOT NULL,
  catalog_year TEXT NOT NULL,
  total_credits_required NUMERIC(5,2) NOT NULL DEFAULT 124,
  major_credits_required NUMERIC(5,2) NOT NULL DEFAULT 104,
  min_umn_credits NUMERIC(5,2) NOT NULL DEFAULT 30,
  min_upper_division_major_credits NUMERIC(5,2) NOT NULL DEFAULT 26,
  min_tech_gpa NUMERIC(3,2) NOT NULL DEFAULT 2.00,
  min_overall_gpa NUMERIC(3,2) NOT NULL DEFAULT 2.00,
  source_url TEXT NOT NULL,
  rules_json JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (university_id, program_code, catalog_year)
);

CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id UUID NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  department TEXT NOT NULL,
  course_number TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  credits_min NUMERIC(4,2) NOT NULL DEFAULT 0,
  credits_max NUMERIC(4,2) NOT NULL DEFAULT 0,
  prerequisites_raw TEXT NOT NULL DEFAULT '',
  prerequisites_ast JSONB,
  typical_offerings TEXT[] NOT NULL DEFAULT '{}',
  offering_confidence TEXT NOT NULL DEFAULT 'unverified'
    CHECK (offering_confidence IN ('verified_catalog', 'inferred_gophergrades', 'unverified')),
  is_writing_intensive BOOLEAN NOT NULL DEFAULT FALSE,
  lib_ed_tags TEXT[] NOT NULL DEFAULT '{}',
  career_tags TEXT[] NOT NULL DEFAULT '{}',
  source TEXT NOT NULL DEFAULT 'UMN Twin Cities Coursedog Catalog',
  coursedog_url TEXT,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (university_id, code)
);

CREATE TABLE IF NOT EXISTS public.course_grade_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'GopherGrades (umn.lol)',
  total_students INTEGER NOT NULL DEFAULT 0,
  grade_distribution JSONB NOT NULL DEFAULT '{}'::jsonb,
  most_common_grade TEXT,
  a_rate NUMERIC(5,4),
  pass_rate NUMERIC(5,4),
  avg_gpa NUMERIC(4,3),
  observed_seasons TEXT[] NOT NULL DEFAULT '{}',
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_id)
);

CREATE TABLE IF NOT EXISTS public.requirement_course_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.degree_programs(id) ON DELETE CASCADE,
  requirement_node_id TEXT NOT NULL,
  course_code TEXT NOT NULL,
  source_url TEXT NOT NULL,
  notes TEXT,
  UNIQUE (program_id, requirement_node_id, course_code)
);

-- ============================================================================
-- 2. PRIVATE STUDENT TABLES (Strictly isolated via RLS: auth.uid() = user_id)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.student_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  university_id UUID REFERENCES public.universities(id) ON DELETE SET NULL,
  program_id UUID REFERENCES public.degree_programs(id) ON DELETE SET NULL,
  catalog_year TEXT NOT NULL DEFAULT 'Fall 2025',
  expected_grad_term TEXT NOT NULL DEFAULT 'Spring 2029',
  max_credits_per_semester INTEGER NOT NULL DEFAULT 16 CHECK (max_credits_per_semester BETWEEN 1 AND 24),
  career_interests TEXT[] NOT NULL DEFAULT '{}',
  favorite_subjects TEXT[] NOT NULL DEFAULT '{}',
  disliked_subjects TEXT[] NOT NULL DEFAULT '{}',
  disliked_courses TEXT[] NOT NULL DEFAULT '{}',
  plan_style TEXT NOT NULL DEFAULT 'balanced' CHECK (plan_style IN ('balanced', 'gpa', 'career')),
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.apas_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  program_id UUID REFERENCES public.degree_programs(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  parsed_program TEXT,
  parsed_catalog_year TEXT,
  expected_grad_term TEXT,
  total_credits_earned NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_credits_in_progress NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_credits_required NUMERIC(6,2) NOT NULL DEFAULT 124,
  overall_gpa NUMERIC(4,3),
  technical_gpa NUMERIC(4,3),
  parser_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  parsed_audit_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'parsed' CHECK (status IN ('parsed', 'needs_review', 'verified')),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.student_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  report_id UUID REFERENCES public.apas_reports(id) ON DELETE CASCADE,
  course_code TEXT NOT NULL,
  title TEXT NOT NULL,
  credits NUMERIC(4,2) NOT NULL DEFAULT 0,
  grade TEXT,
  term TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('completed', 'in_progress', 'planned', 'needs_review')),
  credit_source TEXT NOT NULL DEFAULT 'institutional'
    CHECK (credit_source IN ('institutional', 'transfer', 'ap_exam', 'manual')),
  applied_requirements TEXT[] NOT NULL DEFAULT '{}',
  source_page INTEGER,
  supporting_text TEXT,
  is_ambiguous BOOLEAN NOT NULL DEFAULT FALSE,
  ambiguity_reason TEXT,
  verified_by_user BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.graduation_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  program_id UUID REFERENCES public.degree_programs(id) ON DELETE SET NULL,
  name TEXT NOT NULL DEFAULT 'Primary Graduation Plan',
  strategy TEXT NOT NULL DEFAULT 'balanced' CHECK (strategy IN ('balanced', 'gpa', 'career')),
  target_grad_term TEXT NOT NULL,
  max_credits_per_semester INTEGER NOT NULL DEFAULT 16,
  is_feasible BOOLEAN NOT NULL DEFAULT TRUE,
  feasibility_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  semesters JSONB NOT NULL DEFAULT '[]'::jsonb,
  locked_assignments JSONB NOT NULL DEFAULT '{}'::jsonb,
  excluded_courses TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_import_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_type TEXT NOT NULL,
  records_processed INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_courses_code ON public.courses(code);
CREATE INDEX IF NOT EXISTS idx_courses_department ON public.courses(department);
CREATE INDEX IF NOT EXISTS idx_student_courses_user ON public.student_courses(user_id);
CREATE INDEX IF NOT EXISTS idx_apas_reports_user ON public.apas_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_graduation_plans_user ON public.graduation_plans(user_id);

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS)
-- ============================================================================

ALTER TABLE public.universities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.degree_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_grade_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.requirement_course_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apas_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_import_logs ENABLE ROW LEVEL SECURITY;

-- Catalog tables: read-only for authenticated & anon clients; writes restricted to service_role
CREATE POLICY "Catalog universities readable" ON public.universities FOR SELECT USING (true);
CREATE POLICY "Catalog programs readable" ON public.degree_programs FOR SELECT USING (true);
CREATE POLICY "Catalog courses readable" ON public.courses FOR SELECT USING (true);
CREATE POLICY "Catalog grade stats readable" ON public.course_grade_stats FOR SELECT USING (true);
CREATE POLICY "Catalog requirement mappings readable" ON public.requirement_course_mappings FOR SELECT USING (true);

-- Student profiles: strictly per-user
CREATE POLICY "Users select own profile" ON public.student_profiles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users insert own profile" ON public.student_profiles FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own profile" ON public.student_profiles FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own profile" ON public.student_profiles FOR DELETE USING (auth.uid() = user_id);

-- APAS reports: strictly per-user
CREATE POLICY "Users select own apas reports" ON public.apas_reports FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users insert own apas reports" ON public.apas_reports FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own apas reports" ON public.apas_reports FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own apas reports" ON public.apas_reports FOR DELETE USING (auth.uid() = user_id);

-- Student courses: strictly per-user
CREATE POLICY "Users select own courses" ON public.student_courses FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users insert own courses" ON public.student_courses FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own courses" ON public.student_courses FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own courses" ON public.student_courses FOR DELETE USING (auth.uid() = user_id);

-- Graduation plans: strictly per-user
CREATE POLICY "Users select own plans" ON public.graduation_plans FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users insert own plans" ON public.graduation_plans FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own plans" ON public.graduation_plans FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own plans" ON public.graduation_plans FOR DELETE USING (auth.uid() = user_id);

-- Updated-at trigger
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_student_profiles_updated ON public.student_profiles;
CREATE TRIGGER trg_student_profiles_updated
  BEFORE UPDATE ON public.student_profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_graduation_plans_updated ON public.graduation_plans;
CREATE TRIGGER trg_graduation_plans_updated
  BEFORE UPDATE ON public.graduation_plans
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
