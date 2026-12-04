import { wording } from "#shared/wording";

import { REGISTRY_ROAD } from "#shared/guide";

import { testedRoad } from "../../../utils/guides";
import { carryOwnOnto } from "../../../utils/own-road";

import type { GuideTest } from "#shared/guide";

// A supply source tried now for the start guide's test step (docs/web.md, 「The start guide」; the agency's
// `docs/supply.md`, 「Testing a source」): asked in the signed-in reader's name, so a member tries their own source on
// the road and the administrator the platform's, a local AI by its registration's name. A member's source that
// answered on a provider's road carries their own BMO onto that provider, so it answers on the road they chose.
export default defineEventHandler(async (event): Promise<GuideTest> => {
  const signed = await signedInUser(event);

  const body = await readBody<{ road?: unknown; model?: unknown }>(event);
  const road = testedRoad(body?.road);
  const model = typeof body?.model === "string" && body.model.trim() !== "" ? body.model.trim() : undefined;

  if (road === null) throw fail(400, wording("common.error.bad_action"));

  const tried = await agencyCall(agency(event).POST("/supply-test", { body: { road, ...(model === undefined ? {} : { model }) } }));

  if (tried.ok && !signed.administrator && signed.id !== null && road !== REGISTRY_ROAD) {
    // The test has answered either way: a BMO that could not be carried keeps its road, said on the server's log.
    await carryOwnOnto(event, signed.id, road, "chosen").catch((error: unknown) => console.warn("guide: the reader's BMO was not carried onto", road, error));
  }

  return { ok: tried.ok, reasonCode: tried.reasonCode ?? null };
});
