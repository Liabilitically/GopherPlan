import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const ProfileUpdateSchema = z.object({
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
  // Look up matching university & degree program if seeded
  const { data: uni } = await supabase
    .from("universities")
    .select("id")
    .eq("slug", "umn-tc")
    .maybeSingle();

  let programId: string | null = null;
  if (uni?.id) {
    const targetYear = v.catalogYear ?? "Fall 2025";
    const { data: prog } = await supabase
      .from("degree_programs")
      .select("id")
      .eq("university_id", uni.id)
      .eq("program_code", "026421707")
      .eq("catalog_year", targetYear)
      .maybeSingle();
    programId = prog?.id ?? null;
  }

  const payload: Record<string, unknown> = {
    user_id: user.id,
    email: user.email ?? null,
    ...(uni?.id ? { university_id: uni.id } : {}),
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
  if (v.planStyle !== undefined) payload.plan_style = v.planStyle;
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
