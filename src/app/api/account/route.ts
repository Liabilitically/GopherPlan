import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function DELETE() {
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

  // Delete all student academic records first (RLS verified)
  await supabase.from("graduation_plans").delete().eq("user_id", user.id);
  await supabase.from("student_courses").delete().eq("user_id", user.id);
  await supabase.from("apas_reports").delete().eq("user_id", user.id);
  await supabase.from("student_profiles").delete().eq("user_id", user.id);

  const admin = createAdminSupabaseClient();
  let authDeleted = false;
  if (admin) {
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (!error) authDeleted = true;
  }

  await supabase.auth.signOut();

  return NextResponse.json({
    deletedData: true,
    deletedAuthAccount: authDeleted,
  });
}
