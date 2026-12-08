-- Remove legacy optional Gemini columns if 202612060001_initial_schema.sql was applied previously.
ALTER TABLE public.student_profiles
  DROP COLUMN IF EXISTS gemini_consent,
  DROP COLUMN IF EXISTS gemini_consented_at;

ALTER TABLE public.apas_reports
  DROP COLUMN IF EXISTS gemini_used;
