// The shapes of deployments.

import type { DeployHold } from "./todo-shapes";
import type { DeployStage, DeployStep, DeployStepAhead, DeployStepUnderWay } from "./deploy-progress";

// One commit a deployment carried, as the title bar reads it from the deploy log and the repository's own log.
export interface DeployCommit {
  commit: string;
  subject: string;
  // The item its subject or the deployed record names, which the popover opens in the TODO panel.
  todoId: number | null;
}

/**
 * How a run ended, as the console tells it (docs/web.md, 「Deployment in the title bar」): live; put back after it
 * failed; failed, at a stage the testbed judged or with its process gone unasked; refused before it began; or
 * withdrawn, its unit stopped on request before it ended.
 */
export type DeployEnd = "live" | "unchanged" | "rolled-back" | "failed" | "refused" | "withdrawn";

// A deployment as the title bar reads it (docs/web.md, 「Deployment in the title bar」), out of the testbed's
// progress record. A run whose process went without ending its record is cut off, and its end is the record's
// last write.
export interface DeployRunView {
  /** The unit whose run it is, by its deploy root's folder name; none for a reader not told it. */
  unitName: string | null;
  phase: "running" | "ended" | "cut";
  startedAt: number;
  endedAt: number | null;
  /** How it ended; null while it runs. */
  end: DeployEnd | null;
  commit: string | null;
  /** The live commit, which already contains this run's own, where the run laid nothing down; none otherwise. */
  containedIn?: string | null;
  /** The commits it brings live, oldest first: those since the deploy line before it, which its popover lists and a
   * TODO row is carried by. */
  brings: DeployCommit[];
  /** Every stage the run means to pass, in order. */
  plan: DeployStage[];
  stages: { stage: DeployStage; at: number }[];
  /** The heavy steps ended so far, each with the stage it ended in and, for a part of its stage, which part. */
  steps: DeployStep[];
  /** The steps of the stage under way still to come, in order. */
  ahead: DeployStepAhead[];
  /** The heavy step under way, with when it began. */
  running: DeployStepUnderWay | null;
}

// What `/api/deploy` hands a tab. A member is told only of a run under way and of the release, and `detailed`
// says the rest was left out.
export interface DeployView {
  /** The build the console server runs, which a page older than it compares its own with. */
  release: string;
  detailed: boolean;
  run: DeployRunView | null;
  /** Every run under way, each with the commits it brings live, for the rows whose item one of them carries. */
  runs?: DeployRunView[];
  /** The deployments waiting their turn in the testbed's deployment line, the one begun first first. */
  line?: DeployWaiting[];
  hold: DeployHold | null;
}

/** A deployment started and waiting its turn in the testbed's deployment line, before it writes its progress record. */
export interface DeployWaiting {
  /** The unit it deploys, by its deploy root's folder name, as a run is named. */
  unitName: string;
  /** The user unit it stands in, whose journal says where it waits. */
  unit: string;
  /** The whole commit it asks for, as the testbed reads it; none where its ticket names none. */
  commit: string | null;
  /** When it asked, in milliseconds. */
  since: number;
  /** The commits it would bring live, oldest first: from the release its root has live to its commit. */
  brings: DeployCommit[];
}

/** One line of the deployment unit's journal. */
export interface DeployLogLine {
  at: number;
  text: string;
}
