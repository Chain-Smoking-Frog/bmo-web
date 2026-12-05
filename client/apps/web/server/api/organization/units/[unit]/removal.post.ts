import { sameName } from "#shared/removal";
import { wording } from "#shared/wording";

import { unitRemoval } from "../../../../utils/account-service";
import { TREE_EDIT_CODES, callerOf, organizationFailure } from "../../../../utils/organization";
import { removalFailureLines, removalOutcome, runUnitRemoval } from "../../../../utils/removal";

import type { RemovalOutcome } from "#shared/removal";

// A unit and every unit under it deleted for good, its people's accounts first where `withPeople` asks for it, once
// `confirm` is the unit's name up to the spaces around it and how its letters are composed (docs/web.md, the
// organisation screen's permanent delete): the administrator's, and a head's where the account service's tree editing
// rule lets them delete the unit, a head's never taking people's accounts with it. The cascade runs to its end or to
// the unit that stopped it, and running it again resumes it.
export default defineEventHandler(async (event): Promise<RemovalOutcome> => {
  const signed = await signedInUser(event);
  const unit = Number(getRouterParam(event, "unit"));
  const body: unknown = await readBody(event).catch(() => null);
  const confirm = typeof body === "object" && body !== null ? Reflect.get(body, "confirm") : null;
  const withPeople = signed.administrator && typeof body === "object" && body !== null && Reflect.get(body, "withPeople") === true;

  if (!Number.isSafeInteger(unit) || unit <= 0) throw fail(400, wording("organization.error.bad_request"));

  const caller = callerOf(signed);
  const context = { administrator: caller.key, role: caller.role };

  try {
    const plan = await unitRemoval(unit, caller);

    if (plan === null) return { finished: true, already: true, refusal: null, steps: [], people: [] };
    if (typeof confirm !== "string" || !sameName(confirm, plan.name)) throw fail(400, wording("removal.error.confirm"));

    const run = await runUnitRemoval(unit, { withPeople }, context);

    for (const line of removalFailureLines(run, `unit ${unit} asked by ${caller.role} ${caller.key}`)) console.warn(line);

    return removalOutcome(run);
  } catch (error) {
    throw organizationFailure(error, TREE_EDIT_CODES);
  }
});
