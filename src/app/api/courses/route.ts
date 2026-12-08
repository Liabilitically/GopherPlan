import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { normalizeCourseCode } from "@/lib/catalog";

const CreateCourseSchema = z.object({
  courseCode: z.string().trim().min(2).max(20),
  title: z.string().trim().min(1).max(120),
  credits: z.coerce.number().min(0).max(20),
  grade: z.string().trim().max(8).nullable().optional(),
  term: z.string().trim().min(2).max(32),
  status: z.enum(["completed", "in_progress", "planned", "needs_review"]),
  creditSource: z.enum(["institutional", "transfer", "ap_exam", "manual"]).default("manual"),
});

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("student_courses")
    .select("*")
    .eq("user_id", user.id)
    .order("term", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ courses: data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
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
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = CreateCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const v = parsed.data;
  const { data, error } = await supabase
    .from("student_courses")
    .insert({
      user_id: user.id,
      course_code: normalizeCourseCode(v.courseCode),
      title: v.title,
      credits: v.credits,
      grade: v.grade ?? null,
      term: v.term,
      status: v.status,
      credit_source: v.creditSource,
      applied_requirements: ["Manually Added"],
      supporting_text: "Added manually by student",
      is_ambiguous: false,
      verified_by_user: true,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ course: data }, { status: 201 });
}
