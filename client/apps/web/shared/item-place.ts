import type { ItemPlace, ItemPlaceState } from "./types";

// What each place the agency answers for an item amounts to, asked one way by the console's server and by every screen
// that says where an item or its job stands (docs/web.md, the TODO panel's section). The word, colour and mark a code
// is read as are the screens' own table (`app/domain/todos.ts`); what stands here is only which family a code falls
// into, so a queue's count, a filter, a row's acts and the board's standing can never fall out over one item.

// Every place a job of the item is going on for, however far it has come: launched, at work, waiting for the seat or
// checkout it runs on, standing under its orderer's examination, merging its change, worked on the running system,
// writing its report out, or winding down into a hold the owner asked for.
const JOB_GOING_ON: readonly ItemPlaceState[] = [
  "starting",
  "working",
  "waiting-seat",
  "reviewing",
  "closing",
  "checking-live",
  "reporting",
  "stopping"
];

// The places where a job of the item does its work itself: launched, at work, merging its change, worked on the
// running system or writing its report out. Standing under its orderer's examination or winding down into a hold is
// no work of its own.
const JOB_AT_WORK: readonly ItemPlaceState[] = ["starting", "working", "closing", "checking-live", "reporting"];

// Whether the job of the item is at work this moment: at a place of its own work and waiting on nothing, neither on
// the work it left running nor on a seat, a checkout, a road or an answer.
export function jobAtWork(place: ItemPlace): boolean {
  return JOB_AT_WORK.includes(place.state) && place.jobWaiting === null;
}

// Whether a job of the item still goes on at this place.
export function jobGoingOn(code: ItemPlaceState): boolean {
  return JOB_GOING_ON.includes(code);
}

// Whether the place is one the deployment speaks of: the close merged the change and its commits wait to go live, or
// a run under way is carrying them. The item's job may or may not go on still — the close ends at the merge — and the
// row stays in the queue until every commit it waits on is live.
export function waitsForDeploy(code: ItemPlaceState): boolean {
  return code === "awaiting-deploy" || code === "deploying";
}

// Whether a job of the item works on it now, which is what the queue's running count and its chip hold. A job
// waiting for its agent's seat has been launched and nobody works on it, and an item whose change is on its way live
// is not worked on, whatever its job is doing beside it.
export function jobRunsNow(code: ItemPlaceState): boolean {
  return jobGoingOn(code) && code !== "waiting-seat" && !waitsForDeploy(code);
}

// Whether the job whose log a row or the item's page opens stands with this place: the job under way, named by every
// place that is a job's own, and the close's commits still on their way live after that job ended. A place named by
// neither has no job to read.
export function jobLogStands(place: ItemPlace): boolean {
  return place.job !== null || waitsForDeploy(place.state);
}

// Whether an item bmo-job holds is held by its own job only until its close's commits go live, its last check needing
// that commit live: the agency answered where the change stands rather than a hold's place, so the hold is the
// deployment's to let go and the row never reads as set aside. An item nothing answered for keeps its hold's saying.
export function heldForDeploy(status: string, code: ItemPlaceState): boolean {
  return status === "held" && code !== "unread" && code !== "held" && code !== "stopping";
}
