import { connection } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getEnvStatus } from "@/lib/env";
import {
  DEFAULT_PROGRAM_CODE,
  parseProgramSelectionKey,
} from "@/data/cse-majors";

export interface StudentProfileRecord {
  user_id: string;
  email: string | null;
  university_id: string | null;
  program_id: string | null;
  program_code?: string | null;
  catalog_year: string;
  expected_grad_term: string;
  max_credits_per_semester: number;
  career_interests: string[];
  favorite_subjects: string[];
  disliked_subjects: string[];
  disliked_courses: string[];
  plan_style: "balanced" | "gpa" | "career";
  onboarding_completed: boolean;
}

export interface StudentCourseRecord {
  id: string;
  user_id: string;
  report_id: string | null;
  course_code: string;
  title: string;
  credits: number;
  grade: string | null;
  term: string;
  status: "completed" | "in_progress" | "planned" | "needs_review";
  credit_source: "institutional" | "transfer" | "ap_exam" | "manual";
  applied_requirements: string[];
  source_page: number | null;
  supporting_text: string | null;
  is_ambiguous: boolean;
  ambiguity_reason: string | null;
  verified_by_user: boolean;
}

export interface ApasReportRecord {
  id: string;
  file_name: string;
  parsed_program: string | null;
  parsed_catalog_year: string | null;
  expected_grad_term: string | null;
  total_credits_earned: number;
  total_credits_in_progress: number;
  total_credits_required: number;
  overall_gpa: number | null;
  technical_gpa: number | null;
  parser_warnings: Array<{ code: string; message: string; page?: number }>;
  parsed_audit_json: Record<string, unknown>;
  status: "parsed" | "needs_review" | "verified";
  uploaded_at: string;
}

export interface GraduationPlanRecord {
  id: string;
  name: string;
  strategy: "balanced" | "gpa" | "career";
  target_grad_term: string;
  max_credits_per_semester: number;
  is_feasible: boolean;
  feasibility_notes: string[];
  semesters: unknown[];
  locked_assignments: Record<string, string>;
  excluded_courses: string[];
  is_active: boolean;
  updated_at: string;
}

export interface StudentPortalContext {
  env: ReturnType<typeof getEnvStatus>;
  user: { id: string; email: string | null } | null;
  profile: StudentProfileRecord | null;
  programCode: string;
  subplanId: string | null;
  latestReport: ApasReportRecord | null;
  courses: StudentCourseRecord[];
  activePlan: GraduationPlanRecord | null;
}

export async function getStudentPortalContext(): Promise<StudentPortalContext> {
  await connection();
  const env = getEnvStatus();
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    return {
      env,
      user: null,
      profile: null,
      programCode: DEFAULT_PROGRAM_CODE,
      subplanId: null,
      latestReport: null,
      courses: [],
      activePlan: null,
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      env,
      user: null,
      profile: null,
      programCode: DEFAULT_PROGRAM_CODE,
      subplanId: null,
      latestReport: null,
      courses: [],
      activePlan: null,
    };
  }

  const [{ data: profile }, { data: report }, { data: courses }, { data: plan }] =
    await Promise.all([
      supabase
        .from("student_profiles")
        .select("*, degree_programs(program_code)")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("apas_reports")
        .select("*")
        .eq("user_id", user.id)
        .order("uploaded_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("student_courses")
        .select("*")
        .eq("user_id", user.id)
        .order("term", { ascending: true }),
      supabase
        .from("graduation_plans")
        .select("*")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  const rawJoined = (profile as { degree_programs?: { program_code?: string } | Array<{ program_code?: string }> | null } | null)
    ?.degree_programs;
  const joinedCode = Array.isArray(rawJoined)
    ? rawJoined[0]?.program_code
    : rawJoined?.program_code;
  const { programCode, subplanId } = parseProgramSelectionKey(joinedCode);

  return {
    env,
    user: { id: user.id, email: user.email ?? null },
    profile: (profile as StudentProfileRecord | null) ?? null,
    programCode,
    subplanId,
    latestReport: (report as ApasReportRecord | null) ?? null,
    courses: (courses as StudentCourseRecord[] | null) ?? [],
    activePlan: (plan as GraduationPlanRecord | null) ?? null,
  };
}
