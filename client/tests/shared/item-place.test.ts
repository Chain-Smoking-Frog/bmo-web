import { describe, expect, test } from "bun:test";

import { PLACE_CODES } from "../../apps/web/app/domain/todos";
import { heldForDeploy, jobGoingOn, jobLogStands, jobRunsNow, waitsForDeploy } from "../../apps/web/shared/item-place";
import { placeOf } from "../support/item-place";

import type { ItemPlaceState } from "../../apps/web/shared/types";

// The one reading of the places the agency answers, asked the same way by the console's server and by every screen
// that says where an item or its job stands (docs/web.md, the TODO panel's section). Each of the eighteen codes is
// tabled here, so a count, a filter, a row's acts and the board's standing can never fall out over one of them.

// The places a job of the item is still going on for: whatever works on it, waits inside its own run or for its seat,
// closes it, or writes its report out. Every other place says nothing of the item is being worked on.
const JOB_GOES_ON: readonly ItemPlaceState[] = [
  "starting",
  "working",
  "waiting-seat",
  "reviewing",
  "closing",
  "checking-live",
  "reporting",
  "stopping"
];

// The places the deployment speaks of: the change is merged and waits to go live, or a run under way carries it.
const ON_ITS_WAY_LIVE: readonly ItemPlaceState[] = ["awaiting-deploy", "deploying"];

describe("the families the places fall into", () => {
  test("every code the console knows is tabled, and no code stands in two families it should not", () => {
    expect(PLACE_CODES.length).toBe(18);

    for (const code of PLACE_CODES) {
      // Nobody works on a wait for the seat, nor on a place on its way live, whatever its job is doing beside the close.
      expect(jobRunsNow(code)).toBe(JOB_GOES_ON.includes(code) && code !== "waiting-seat" && !ON_ITS_WAY_LIVE.includes(code));
      expect(waitsForDeploy(code)).toBe(ON_ITS_WAY_LIVE.includes(code));
    }
  });

  test("a job going on is told from one the queue's own rest holds", () => {
    for (const code of JOB_GOES_ON) expect(jobGoingOn(code)).toBe(true);

    for (const code of PLACE_CODES.filter((one) => !JOB_GOES_ON.includes(one))) {
      expect(jobGoingOn(code)).toBe(false);
    }
  });

  test("nothing being worked on a row whose change goes live, though its close's job still runs beside it", () => {
    expect(jobRunsNow("working")).toBe(true);
    expect(jobRunsNow("checking-live")).toBe(true);
    expect(jobRunsNow("awaiting-deploy")).toBe(false);
    expect(jobRunsNow("deploying")).toBe(false);
  });

  test("the log a row opens is the job its place names, and the close's commits still on their way", () => {
    expect(jobLogStands(placeOf(1, "working", { job: 91 }))).toBe(true);
    expect(jobLogStands(placeOf(2, "stopping", { job: 92 }))).toBe(true);
    expect(jobLogStands(placeOf(3, "awaiting-deploy", { waitingCommits: [{ repository: null, commit: "abc123" }] }))).toBe(true);
    expect(jobLogStands(placeOf(4, "deploying"))).toBe(true);
    // A row no job ever ran for, and a hold, a draft or a finished row have no job's log to open.
    for (const code of ["waiting", "waiting-seat", "unread", "held", "done", "merged", "dropped", "awaiting-approval"] as const) {
      expect(jobLogStands(placeOf(5, code))).toBe(false);
    }
  });

  test("a hold the deployment made says no place of its own, and a hold the item was set aside on says its own", () => {
    // The agency answered where the change stands rather than a hold's place: the hold is the deployment's to let go.
    for (const code of PLACE_CODES) {
      const own = code === "held" || code === "stopping";

      expect(heldForDeploy("held", code)).toBe(!own && code !== "unread");
    }

    // Only a row bmo-job holds can be held for a deployment, and one nothing answered for keeps its hold's saying.
    expect(heldForDeploy("open", "awaiting-deploy")).toBe(false);
    expect(heldForDeploy("leased", "working")).toBe(false);
    expect(heldForDeploy("held", "unread")).toBe(false);
  });
});
