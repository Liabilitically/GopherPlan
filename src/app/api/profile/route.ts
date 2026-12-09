import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureProgramRecordId } from "@/lib/student/program-db";
import {
  formatDualProgramSelectionKey,
  parseDualProgramSelectionKey,
} from "@/data/cse-majors";

const ProfileUpdateSchema = z.object({
  programCode: z.string().trim().min(4).max(200).optional(),
  subplanId: z.string().trim().max(80).nullable().optional(),
  secondaryProgramCode: z.string().trim().max(80).nullable().optional(),
  secondarySubplanId: z.string().trim().max(80).nullable().optional(),
  catalogYear: z.string().trim().min(4).max(32).optional(),
  expectedGradTerm: z.string().trim().min(4).max(32).optional(),
  maxCreditsPerSemester: z.coerce.number().int().min(6).max(24).optional(),
  careerInterests: z.array(z.string().trim().max(64)).max(12).optional(),
  favoriteSubjects: z.array(z.string().trim().max(32)).max(20).optional(),
  dislikedSubjects: z.array(z.string().trim().max(32)).max(20).optional(),
  dislikedCourses: z.array(z.string().trim().max(20)).max(50).optional(),
  planStyle: z.enum(["balanced", "gpa", "career"]).optional(),
  onboardingCompleted: z.boolean().optional(),
});

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured. Add credentials to .env.local." },
      { status: 503 },
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("student_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ profile: data });
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured. Add credentials to .env.local." },
      { status: 503 },
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = ProfileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const v = parsed.data;
  const targetYear = v.catalogYear ?? "Fall 2025";
  const { data: existingProfile } = await supabase
    .from("student_profiles")
    .select("program_id, degree_programs(program_code)")
    .eq("user_id", user.id)
    .maybeSingle();
  const joined = (
    existingProfile as {
      degree_programs?: { program_code?: string } | Array<{ program_code?: string }> | null;
    } | null
  )?.degree_programs;
  const existingKey = Array.isArray(joined)
    ? joined[0]?.program_code
    : joined?.program_code;
  const existingDual = parseDualProgramSelectionKey(existingKey);
  const inputDual = v.programCode
    ? parseDualProgramSelectionKey(v.programCode)
    : existingDual;

  const primaryCode = inputDual.programCode;
  const resolvedSubplan =
    v.subplanId !== undefined ? v.subplanId : inputDual.subplanId;
  const secondaryCode =
    v.secondaryProgramCode !== undefined
      ? v.secondaryProgramCode
      : v.programCode && v.programCode.includes("+")
        ? inputDual.secondaryProgramCode
        : v.programCode
          ? existingDual.secondaryProgramCode
          : existingDual.secondaryProgramCode;
  const resolvedSecondarySubplan =
    v.secondarySubplanId !== undefined
      ? v.secondarySubplanId
      : v.secondaryProgramCode !== undefined
        ? null
        : existingDual.secondarySubplanId;

  const effectiveKey = formatDualProgramSelectionKey(
    primaryCode,
    resolvedSubplan,
    secondaryCode,
    resolvedSecondarySubplan,
  );

  const { universityId, programId } = await ensureProgramRecordId(
    effectiveKey,
    targetYear,
    supabase,
  );

  const payload: Record<string, unknown> = {
    user_id: user.id,
    email: user.email ?? null,
    ...(universityId ? { university_id: universityId } : {}),
    ...(programId ? { program_id: programId } : {}),
  };

  if (v.catalogYear !== undefined) payload.catalog_year = v.catalogYear;
  if (v.expectedGradTerm !== undefined) payload.expected_grad_term = v.expectedGradTerm;
  if (v.maxCreditsPerSemester !== undefined)
    payload.max_credits_per_semester = v.maxCreditsPerSemester;
  if (v.careerInterests !== undefined) payload.career_interests = v.careerInterests;
  if (v.favoriteSubjects !== undefined) payload.favorite_subjects = v.favoriteSubjects;
  if (v.dislikedSubjects !== undefined) payload.disliked_subjects = v.dislikedSubjects;
  if (v.dislikedCourses !== undefined) payload.disliked_courses = v.dislikedCourses;
  if (v.planStyle !== undefined) payload.plan_style = "balanced";
  if (v.onboardingCompleted !== undefined) {
    payload.onboarding_completed = v.onboardingCompleted;
  }

  const { data, error } = await supabase
    .from("student_profiles")
    .upsert(payload, { onConflict: "user_id" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ profile: data });
}
