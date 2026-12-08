import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const CsvCourseSchema = z.object({
  code: z.string().trim().min(3),
  title: z.string().trim().min(1),
  credits_min: z.coerce.number().min(0).max(20),
  credits_max: z.coerce.number().min(0).max(20),
  description: z.string().default(""),
  prerequisites_raw: z.string().default(""),
  typical_offerings: z.string().default(""),
  source: z.string().default("Administrative CSV Import"),
  total_students: z.coerce.number().int().min(0).optional(),
  most_common_grade: z.string().optional(),
  a_rate: z.coerce.number().min(0).max(1).optional(),
  avg_gpa: z.coerce.number().min(0).max(4).optional(),
});

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function loadEnvFile(filename: string) {
  const full = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(full)) return;
  for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const filePath = process.argv[2];
  if (!filePath) {
    console.error("Usage: npx tsx scripts/import-courses-csv.ts <path-to-courses.csv>");
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey || secretKey === "sb_secret_your-key-here") {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.");
    process.exit(1);
  }

  const raw = fs.readFileSync(path.resolve(filePath), "utf8");
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    console.error("CSV must include a header row and at least one course row.");
    process.exit(1);
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const supabase = createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: uni, error: uniErr } = await supabase
    .from("universities")
    .select("id")
    .eq("slug", "umn-tc")
    .single();
  if (uniErr || !uni) {
    throw new Error("University umn-tc must be seeded before importing CSV updates.");
  }

  let processed = 0;
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const recordObj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      recordObj[h] = (cols[idx] ?? "").trim();
    });
    const parsed = CsvCourseSchema.parse(recordObj);
    const normalizedCode = parsed.code.toUpperCase().replace(/\s+/g, " ");
    const [department, ...numParts] = normalizedCode.split(" ");
    const courseNumber = numParts.join(" ");
    const offerings = parsed.typical_offerings
      ? parsed.typical_offerings
          .split(/[;|,]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const { data: courseRow, error } = await supabase
      .from("courses")
      .upsert(
        {
          university_id: uni.id,
          code: normalizedCode,
          department,
          course_number: courseNumber,
          title: parsed.title,
          description: parsed.description,
          credits_min: parsed.credits_min,
          credits_max: parsed.credits_max,
          prerequisites_raw: parsed.prerequisites_raw,
          typical_offerings: offerings,
          offering_confidence: offerings.length ? "verified_catalog" : "unverified",
          source: parsed.source,
          last_verified_at: new Date().toISOString(),
        },
        { onConflict: "university_id,code" },
      )
      .select("id")
      .single();

    if (error || !courseRow) {
      throw new Error(`Failed on row ${i + 1} (${normalizedCode}): ${error?.message}`);
    }

    if (parsed.total_students && parsed.total_students > 0) {
      await supabase.from("course_grade_stats").upsert(
        {
          course_id: courseRow.id,
          source: parsed.source,
          total_students: parsed.total_students,
          most_common_grade: parsed.most_common_grade ?? null,
          a_rate: parsed.a_rate ?? null,
          avg_gpa: parsed.avg_gpa ?? null,
          last_verified_at: new Date().toISOString(),
        },
        { onConflict: "course_id" },
      );
    }

    processed++;
  }

  await supabase.from("admin_import_logs").insert({
    import_type: "csv_course_update",
    records_processed: processed,
    notes: `Imported ${path.basename(filePath)}`,
  });

  console.log(`CSV import complete: ${processed} course records upserted.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
