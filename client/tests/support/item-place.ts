import type { ItemPlace, ItemPlaceState } from "../../apps/web/shared/types";

// Where a row of a test stands, as the agency answers it (the agency's `docs/api.md`, 「item states」). Every word,
// colour, mark, chip and act a row wears is read off this code alone, so a test says the place it means rather than
// the fields the console once worked a place out of.

interface StandingParts {
  // What the row's fixture says beside its number: only what the job service itself keeps, since everything of a
  // job, a close or a deployment is the agency's to answer and a test names it outright.
  status?: string;
  done?: boolean;
  mergedInto?: number | null;
  awaitingApproval?: boolean;
  // The place the test means, named outright; it stands over every reading below.
  place?: ItemPlace;
}

/** The place a row stands at where a test names none, read off the job service's state alone, which is how far the
 * console reaches before it asks the agency — a row whose place is a job's, a hold winding down, a close's or a
 * deployment's always names its own. */
export function standingOf(over: StandingParts): ItemPlaceState {
  if (over.place !== undefined) return over.place.state;
  if (over.status === "dropped") return "dropped";
  if (over.mergedInto !== undefined && over.mergedInto !== null) return "merged";
  if (over.done === true) return "done";
  if (over.status === "held") return "held";
  if (over.awaitingApproval === true) return "awaiting-approval";

  return "waiting";
}

/** A place of a test's own: the code given, no fact beside it but those the test lays down. */
export function placeOf(id: number, state: ItemPlaceState = "waiting", over: Partial<ItemPlace> = {}): ItemPlace {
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
    waitReason: null,
    jobWaiting: null,
    heldBy: null,
    at: null,
    ...over
  };
}

/** A fixture row with its place worn beside it: the job service's state read the way the console reads it before it
 * asks the agency, and the place the row names itself kept where it names one. A fixture that builds a row whole
 * wraps its literal in this, so no row of a test is read as having been answered nothing. */
export function withPlace<T extends { id: number } & StandingParts>(row: T): T & { place: ItemPlace } {
  return { ...row, place: row.place ?? placeOf(row.id, standingOf(row)) };
}
