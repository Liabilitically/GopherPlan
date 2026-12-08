import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { normalizeCourseCode } from "@/lib/catalog";

const PatchCourseSchema = z.object({
  courseCode: z.string().trim().min(2).max(20).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  credits: z.coerce.number().min(0).max(20).optional(),
  grade: z.string().trim().max(8).nullable().optional(),
  term: z.string().trim().min(2).max(32).optional(),
  status: z.enum(["completed", "in_progress", "planned", "needs_review"]).optional(),
  creditSource: z.enum(["institutional", "transfer", "ap_exam", "manual"]).optional(),
  verifiedByUser: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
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

  const parsed = PatchCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const v = parsed.data;
  const updates: Record<string, unknown> = {};
  if (v.courseCode !== undefined) updates.course_code = normalizeCourseCode(v.courseCode);
  if (v.title !== undefined) updates.title = v.title;
  if (v.credits !== undefined) updates.credits = v.credits;
  if (v.grade !== undefined) updates.grade = v.grade;
  if (v.term !== undefined) updates.term = v.term;
  if (v.status !== undefined) {
    updates.status = v.status;
    if (v.status !== "needs_review") updates.is_ambiguous = false;
  }
  if (v.creditSource !== undefined) updates.credit_source = v.creditSource;
  if (v.verifiedByUser !== undefined) {
    updates.verified_by_user = v.verifiedByUser;
    if (v.verifiedByUser) updates.is_ambiguous = false;
  }

  const { data, error } = await supabase
    .from("student_courses")
    .update(updates)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ course: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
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

  const { error } = await supabase
    .from("student_courses")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
