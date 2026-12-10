import { wording } from "#shared/wording";

import { readJobStages } from "../../../utils/job-stages";

import type { JobStages } from "#shared/types";

// The stages of one job, in its plan's order, for the job modal's stage list (docs/web.md, 「Where the log comes
// from」): each stage with the plan's own sentence for it, the seat its turn took, how it stands, what it took,
// how many times it was sent back, its newest report, and the stretch of the job's log it wrote — which the screen
// hands back to the job's log route to stand the reader within that stage's lines alone.
//
// The job is read as the person signed in, and held to the agent its lines stand under, as every read of a job is
// (docs/web.md, 「Access」); a job the agency holds back from them is a job that stands nowhere here.
export default defineEventHandler(async (event): Promise<JobStages> => {
  await requireUserSession(event);

  const jobId = readJobId(getRouterParam(event, "id", { decode: true }));

  if (jobId === null) throw fail(400, wording("agents.error.bad_job_id"));

  const job = await readableJob(event, jobId);

  if (job === null) throw fail(404, wording("agents.error.no_such_job"));

  return await readJobStages(job);
});
