import { wording } from "#shared/wording";

import { homeUnit } from "../../../../utils/account-service";
import { accountRemovalPreview } from "../../../../utils/removal";
import { organizationFailure } from "../../../../utils/organization";

import type { AccountRemovalView } from "#shared/removal";

// What deleting a person's account for good would take now, unit by unit, with nothing changed: the platform
// administrator's alone (docs/web.md, the organisation screen's permanent delete).
export default defineEventHandler(async (event): Promise<AccountRemovalView> => {
  const signed = await requireAdministrator(event);
  const user = String(getRouterParam(event, "user") ?? "");

  if (!/^\d+$/.test(user)) throw fail(400, wording("organization.error.bad_request"));

  let preview: Awaited<ReturnType<typeof accountRemovalPreview>>;
  // Where the person stands only tells them apart from another of their name, so a read that fails shows none.
  const standing = homeUnit(user).catch((error: unknown) => {
    console.warn(`account ${user}: the unit it stands in could not be read: ${String(error)}`);

    return null;
  });

  try {
    preview = await accountRemovalPreview(user, { administrator: String(signed.id ?? "") });
  } catch (error) {
    throw organizationFailure(error);
  }

  const home = await standing;

  if (preview === null) throw fail(404, wording("organization.error.not_found"));

  const { plan, units } = preview;

  return {
    user: plan.user,
    name: plan.fullName === "" ? plan.name : plan.fullName,
    login: plan.name,
    home: home === null ? null : { company: home.company.name, unit: home.unit.name },
    left: plan.left,
    refusal: plan.refusal ?? null,
    units
  };
});
