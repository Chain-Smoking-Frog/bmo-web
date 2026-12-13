import { POLL_INTERVAL_MS } from "#shared/config";
import { TURN_ENDED, useLiveRefresh } from "./events";
import { usePolling } from "./polling";

import type { JobStage, JobStages } from "#shared/types";
import type { Stage, StepState } from "./stepper";
import type { Translate } from "#shared/wording";
import type { Ref } from "vue";

// The stages of one job as the work view stands them (docs/web.md, 「The work view」): the job's own plan, read from
// `GET /api/jobs/{jobId}/stages` (「Where the log comes from」), in place of the plan the worker laid out with its
// tool wherever the screen speaks of a job by its number and its answer holds a plan of stages. The words are the
// place's; the dots are the stepper's (「The progress stepper」).

// The kinds the agency's plan runs its stages under, in the console's word for each (WORDING.md). A stage of a
// kind the console has no word for stands as the pack's generic word for a stage, never by the key.
const KIND_WORDS: Record<string, string> = {
  investigation: "agents.label.stage_investigation",
  implementation: "agents.label.stage_implementation",
  verification: "agents.label.stage_verification"
};

// Where a stage stands, in the place's own words: over and done, its turn going, or not come to yet.
const STATE_WORDS: Record<JobStage["state"], { state: StepState; label: string }> = {
  done: { state: "done", label: "todo.label.state_done" },
  running: { state: "running", label: "todo.label.state_working" },
  waiting: { state: "pending", label: "agents.label.stage_state_waiting" }
};

/** A kind of stage in the console's word for it; a kind it has no word for is the pack's generic word for a stage. */
export function stageKindText(t: Translate, key: string | null): string {
  const word = key === null ? undefined : KIND_WORDS[key];

  return word === undefined ? t("room.label.stage_other") : t(word);
}

// The part a stage works among the parts the work was divided into, on the stage's own line: the two counts and
// nothing else, as every progress stands them (WORDING.md).
function partText(seat: JobStage["seat"]): string {
  if (seat === null || seat.partIndex === null || seat.parts === null) return "";

  return ` ${seat.partIndex}/${seat.parts}`;
}

// The stage's line: the kind it is with its part among the parts, then the plan's own sentence for it. Where the
// answer names no kind the pack's generic word for a stage stands, and where the plan left no sentence the kind says
// all there is.
function titleOf(t: Translate, stage: JobStage): string {
  const named = `${stageKindText(t, stage.seat?.key ?? null)}${partText(stage.seat)}`;

  return stage.label === null ? named : `${named} · ${stage.label}`;
}

/**
 * The stages of one job as the stepper draws them, each owned by the agent its own turn took and run on the model
 * it settled on. `sinceRead` is how many seconds the screen's clock has moved since the read answered: a stage
 * going now counts its seconds on from the reading to here, so its counter moves between reads as every running
 * figure does.
 */
export function jobStageSteps(t: Translate, stages: readonly JobStage[], sinceRead: number): Stage[] {
  return stages.map((stage) => {
    const look = STATE_WORDS[stage.state];

    return {
      key: `job-${stage.n}`,
      state: look.state,
      stateLabel: t(look.label),
      title: titleOf(t, stage),
      owner: stage.seat?.agent ?? "",
      model: stage.seat?.model ?? "",
      seconds: stage.seconds === null ? null : stage.seconds + (stage.state === "running" ? Math.max(0, sinceRead) : 0),
      rejections: stage.rejections,
      figures: null,
      unrecorded: false,
      runningFrom: null,
      subs: []
    };
  });
}

export interface JobStageRead {
  // The stages as the last read answered them, in the plan's order; empty where the screen stands no job, where
  // no read has answered yet, or where the job runs no plan of stages — which is what a job of one stage does.
  stages: Ref<JobStage[]>;
  // Whether the last read of the job standing now failed: the place says so, and shows no other plan in its stead.
  failed: Ref<boolean>;
  // Whether the first read of the job standing now is out: the place keeps its step heads while it is, and a
  // re-read keeps the stages it already has on the screen.
  asking: Ref<boolean>;
  // Whether any read of the job standing now has come back, with its stages or with a failure.
  answered: Ref<boolean>;
  // The second the last read answered, so a stage going now counts on from here with the screen's own clock.
  readAt: Ref<number>;
}

/**
 * The stages of the job the screen stands, read while it stands one: once as it opens, again the moment the
 * stream says a run, a turn or a job moved, and on the clock while the job runs, since a stage's state and its
 * seconds move with no event of their own. A read that cannot answer sets `failed` and leaves the
 * stages already read standing beside it.
 */
export function useJobStages(jobId: Readonly<Ref<number | null>>, live: Readonly<Ref<boolean>>, everyMs: number = POLL_INTERVAL_MS): JobStageRead {
  const stages = ref<JobStage[]>([]);
  const failed = ref(false);
  const asking = ref(false);
  const answered = ref(false);
  const readAt = ref(Math.floor(Date.now() / 1000));

  async function read(): Promise<void> {
    const job = jobId.value;

    if (job === null) return;

    asking.value = true;

    try {
      const answer = await $fetch<JobStages>(`/api/jobs/${job}/stages`);

      // An answer that came in after the screen moved on to another job is no answer for this one.
      if (jobId.value !== job) return;

      stages.value = answer.stages;
      failed.value = false;
      readAt.value = Math.floor(Date.now() / 1000);
    } catch {
      if (jobId.value === job) failed.value = true;
    } finally {
      if (jobId.value === job) {
        asking.value = false;
        answered.value = true;
      }
    }
  }

  if (import.meta.client) {
    watch(
      jobId,
      () => {
        stages.value = [];
        failed.value = false;
        answered.value = false;
        void read();
      },
      { immediate: true }
    );
  }

  useLiveRefresh(() => void read(), { on: [...TURN_ENDED, "agency-turn", "agency-run", "worker-run"], everyMs });
  usePolling(() => {
    if (live.value) void read();
  }, everyMs);

  return { stages, failed, asking, answered, readAt };
}
