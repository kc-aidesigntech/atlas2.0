import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AtlasDatabase,
  EnrolleeBurdenSurveySubmissionRecord,
} from "./contracts";

function mapSubmissionRow(
  submission: AtlasDatabase["atlas"]["Tables"]["enrollee_burden_survey_submissions"]["Row"],
  answers: AtlasDatabase["atlas"]["Tables"]["enrollee_burden_survey_answers"]["Row"][],
): EnrolleeBurdenSurveySubmissionRecord {
  return {
    id: submission.id,
    draftKey: submission.draft_key,
    status: submission.status || "completed",
    completedAtIso: submission.completed_at || null,
    submittedAtIso: submission.submitted_at,
    updatedAtIso: submission.updated_at || submission.submitted_at,
    formVersion: submission.form_version,
    header: {
      enrolleeId: submission.enrollee_id,
      enrollmentId: submission.enrollment_id,
      enrolleeName: submission.enrollee_name,
      enrolleeCaseId: submission.enrollee_case_id || "",
      respondentPersonId: submission.respondent_person_id || null,
      respondentName: submission.respondent_name,
      respondentRole: submission.respondent_role,
      organizationName: submission.organization_name || "",
    },
    answers: answers.map((answer) => ({
      promptId: answer.prompt_id,
      parentCode: answer.parent_code,
      zCode: answer.z_code,
      normalizedZCode: answer.normalized_z_code,
      title: answer.title,
      description: answer.description || "",
      score: answer.burden_score,
      notEncountered: Boolean(answer.not_encountered),
    })),
  };
}

async function listAnswersForSubmissionIds(
  client: SupabaseClient<AtlasDatabase>,
  submissionIds: string[],
) {
  if (!submissionIds.length) return [];
  const { data, error } = await client
    .schema("atlas")
    .from("enrollee_burden_survey_answers")
    .select("*")
    .in("submission_id", submissionIds)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function listLatestCompletedEnrolleeBurdenSubmissions(
  client: SupabaseClient<AtlasDatabase>,
) {
  const { data, error } = await client
    .schema("atlas")
    .from("enrollee_burden_survey_submissions")
    .select("*")
    .eq("status", "completed")
    .order("updated_at", { ascending: false });

  if (error) throw error;
  if (!data?.length) return [];

  const latestByEnrollmentId = new Map<string, AtlasDatabase["atlas"]["Tables"]["enrollee_burden_survey_submissions"]["Row"]>();
  data.forEach((submission) => {
    if (!latestByEnrollmentId.has(submission.enrollment_id)) {
      latestByEnrollmentId.set(submission.enrollment_id, submission);
    }
  });

  const submissions = Array.from(latestByEnrollmentId.values());
  const answers = await listAnswersForSubmissionIds(
    client,
    submissions.map((submission) => submission.id),
  );

  return submissions.map((submission) =>
    mapSubmissionRow(
      submission,
      answers.filter((answer) => answer.submission_id === submission.id),
    ),
  );
}
