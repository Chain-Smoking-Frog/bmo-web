import type { ItemPlace, ItemPlaceState } from "../../apps/web/shared/types";

// Where a row of a test stands, as the agency answers it (the agency's `docs/api.md`, 「item states」). Every word,
// colour, mark and chip a row wears is read off this code alone, so a test says the place it means rather than the
// fields the console used to work a place out of.

interface StandingParts {
  // What the row's fixture says beside its number, which is the vocabulary the older tests were written in. The
  // readings below follow the order the agency's own judgement reaches these facts in.
  status?: string;
  done?: boolean;
  mergedInto?: number | null;
  holdPending?: boolean;
  awaitingApproval?: boolean;
  running?: boolean;
  reporting?: boolean;
  deployHeld?: boolean;
  liveState?: string | null;
  deploying?: boolean;
  closing?: { phase: "closing" | "waiting-batch" } | null;
  // The place the test means, named outright; it stands over every reading below.
  place?: ItemPlace;
}

/** The place the agency answers for a row shaped like the fixture's parts, so a test written in the old vocabulary
 * still says what it meant. A test that needs a place of its own, or a fact of it, names `place`. */
export function standingOf(over: StandingParts): ItemPlaceState {
  if (over.place !== undefined) return over.place.state;
  // Whether a job of the item is still going on, as the parts a fixture names say it.
  const jobOn = over.running === true || over.reporting === true || (over.liveState ?? null) !== null;

  if (over.status === "dropped") return "dropped";
  if (over.mergedInto !== undefined && over.mergedInto !== null) return "merged";
  if (over.done === true) return jobOn ? "reporting" : "done";
  // A hold its own job made only until its commit goes live is no hold of the item's: the agency answers where the
  // change stands instead, and the row stands in the queue.
  if (over.status === "held" && over.deployHeld !== true) return over.holdPending === true ? "stopping" : "held";
  if (over.awaitingApproval === true) return "awaiting-approval";
  if (over.closing?.phase === "waiting-batch") return over.deploying === true ? "deploying" : "awaiting-deploy";
  if (over.closing?.phase === "closing") return "closing";
  if (over.liveState === "starting") return "starting";
  // A job held back before its first turn is the queue's rest, not work anybody is doing, whatever the fixture
  // says about a job being under way.
  if (over.liveState === "waiting") return "waiting";
  if (over.liveState === "running" || over.running === true) return "working";

  return "waiting";
}

/** A place of a test's own: the code given and no fact beside it. A test that needs one — a stage, a commit, a
 * wait — lays it over the answer of this. */
export function placeOf(id: number, state: ItemPlaceState = "waiting"): ItemPlace {
  return {
    item: id,
    state,
    job: null,
    stage: null,
    stages: null,
    liveStage: null,
    reviewWaits: null,
    repository: null,
    commit: null,
    waitingCommits: [],
    wait: null,
    heldBy: null,
    at: null
  };
}

/** A fixture row with its place worn beside it: the row's own parts read the way the console's server reads them,
 * and the place the row names itself kept where it names one. A fixture that builds a row whole wraps its literal
 * in this, so no row of a test is read as having been answered nothing. */
export function withPlace<T extends { id: number } & StandingParts>(row: T): T & { place: ItemPlace } {
  return { ...row, place: row.place ?? placeOf(row.id, standingOf(row)) };
}
