import { z } from "zod";

export const ParsedCourseStatusSchema = z.enum([
  "completed",
  "in_progress",
  "planned",
  "needs_review",
]);

export const CreditSourceSchema = z.enum([
  "institutional",
  "transfer",
  "ap_exam",
  "manual",
]);

export const ParsedCourseSchema = z.object({
  course_code: z.string().min(2),
  raw_course_code: z.string().optional(),
  title: z.string().min(1),
  credits: z.number().min(0).max(24),
  grade: z.string().nullable(),
  grading_basis: z.string().nullable().optional(),
  term: z.string().min(2),
  raw_term: z.string().optional(),
  status: ParsedCourseStatusSchema,
  credit_source: CreditSourceSchema,
  applied_requirements: z.array(z.string()),
  source_page: z.number().int().min(1),
  supporting_text: z.string(),
  is_ambiguous: z.boolean().default(false),
  ambiguity_reason: z.string().nullable().default(null),
});

export const ParsedRequirementNodeSchema = z.object({
  id: z.string(),
  title: z.string(),
  parent_section: z.string().nullable(),
  earned_credits: z.number().nullable().optional(),
  in_progress_credits: z.number().nullable().optional(),
  needed_credits: z.number().nullable().optional(),
  earned_courses: z.number().nullable().optional(),
  in_progress_courses: z.number().nullable().optional(),
  needed_courses: z.number().nullable().optional(),
  status: z.enum(["complete", "in_progress", "incomplete", "unknown"]),
  courses_applied: z.array(z.string()),
  select_from: z.array(z.string()),
  not_from: z.array(z.string()),
  source_page: z.number().int().min(1),
  notes: z.string().nullable().optional(),
});

export const ParserWarningSchema = z.object({
  code: z.string(),
  severity: z.enum(["info", "warning", "error"]),
  message: z.string(),
  page: z.number().int().min(1).optional(),
  supporting_text: z.string().optional(),
});

export const ParsedApasAuditSchema = z.object({
  student_program: z.string().nullable(),
  program_code: z.string().nullable(),
  college: z.string().nullable(),
  catalog_year: z.string().nullable(),
  expected_grad_term: z.string().nullable(),
  prepared_on: z.string().nullable(),
  last_enrollment: z.string().nullable(),
  page_count: z.number().int().min(0),
  total_credits_completed: z.number().min(0),
  total_credits_in_progress: z.number().min(0),
  total_credits_required: z.number().min(0),
  major_credits_used: z.number().nullable(),
  major_credits_in_progress: z.number().nullable(),
  major_credits_needed: z.number().nullable(),
  overall_gpa: z.number().min(0).max(4.5).nullable(),
  technical_gpa: z.number().min(0).max(4.5).nullable(),
  major_gpa: z.number().min(0).max(4.5).nullable(),
  completed_courses: z.array(ParsedCourseSchema),
  in_progress_courses: z.array(ParsedCourseSchema),
  flagged_courses: z.array(ParsedCourseSchema),
  requirement_groups: z.array(ParsedRequirementNodeSchema),
  incomplete_requirements: z.array(ParsedRequirementNodeSchema),
  warnings: z.array(ParserWarningSchema),
  consistency: z.object({
    computed_completed_credits: z.number(),
    reported_completed_credits: z.number().nullable(),
    computed_in_progress_credits: z.number(),
    reported_in_progress_credits: z.number().nullable(),
    credits_match: z.boolean(),
    is_scanned_or_unreadable: z.boolean(),
  }),
});

export type ParsedCourseRecord = z.infer<typeof ParsedCourseSchema>;
export type ParsedRequirementNode = z.infer<typeof ParsedRequirementNodeSchema>;
export type ParserWarning = z.infer<typeof ParserWarningSchema>;
export type ParsedApasAudit = z.infer<typeof ParsedApasAuditSchema>;
