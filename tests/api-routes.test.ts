import { describe, expect, it } from "vitest";
import { POST as uploadPost } from "@/app/api/apas/upload/route";
import { POST as profilePost, GET as profileGet } from "@/app/api/profile/route";
import { POST as planPost } from "@/app/api/plan/route";
import { GET as coursesGet, POST as coursesPost } from "@/app/api/courses/route";
import { DELETE as accountDelete } from "@/app/api/account/route";

describe("API route guards when Supabase env is not configured", () => {
  it("returns explicit 503 configuration responses instead of faking auth/DB", async () => {
    const profRes = await profileGet();
    expect(profRes.status).toBe(503);

    const profPostRes = await profilePost(
      new Request("http://localhost/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catalogYear: "Fall 2025" }),
      }),
    );
    expect(profPostRes.status).toBe(503);

    const coursesGetRes = await coursesGet();
    expect(coursesGetRes.status).toBe(503);

    const coursesPostRes = await coursesPost(
      new Request("http://localhost/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseCode: "EE 3601",
          title: "Transmission Lines",
          credits: 3,
          term: "Fall 2027",
          status: "planned",
        }),
      }),
    );
    expect(coursesPostRes.status).toBe(503);

    const planRes = await planPost(
      new Request("http://localhost/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ strategy: "balanced" }),
      }),
    );
    expect(planRes.status).toBe(503);

    const form = new FormData();
    const uploadRes = await uploadPost(
      new Request("http://localhost/api/apas/upload", {
        method: "POST",
        body: form,
      }),
    );
    expect(uploadRes.status).toBe(503);

    const delRes = await accountDelete();
    expect(delRes.status).toBe(503);
  });
});
