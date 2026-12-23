import { OUTPUT_LANGUAGE_FIELDS } from "#shared/axes";
import { wording } from "#shared/wording";

import { supervisorOwner } from "../../../utils/agent-ownership";
import { requireOwnSupervisor } from "../../../utils/agent-reach";
import { requireUsableService } from "../../../utils/speech-services";

import type { SupervisorSettingsView } from "#shared/axes";

// One save of a supervisor's own settings — its reference switch, its persona, its live talk, its output languages
// and its generation settings — carried to the agency under the signed-in user, who the change is kept as made by
// (the agency's `docs/api.md`, 「supervisors」, a supervisor's settings). A field the save leaves out is left as it
// stands.
export default defineEventHandler(async (event): Promise<SupervisorSettingsView> => {
  const session = await signedInUser(event);
  const name = axisName(getRouterParam(event, "name"));

  await requireOwnSupervisor(event, name);

  const body = await readBody<Record<string, unknown>>(event);

  if (typeof body !== "object" || body === null) throw fail(400, wording("common.error.bad_action"));

  const chosen = (["liveHearing", "liveVoice"] as const).filter((field) => typeof body[field] === "number");

  if (chosen.length > 0) {
    const rows = (await agencyCall(agency(event).GET("/supervisors"))).items;
    const row = rows.find((one) => one.name === name);
    const owner = row === undefined ? null : supervisorOwner(row);

    if (owner === null) throw fail(404, wording("common.error.bad_action"));

    // Judged for the supervisor's owner, who the talk calls the service for, whoever saves it.
    for (const field of chosen) await requireUsableService(field, body[field] as number, field === "liveHearing" ? "hearing" : "speech", owner.id);
  }

  // Asked by its path: the published client names no live talk or output language field (docs/boundary.md, 「Gaps the console meets」).
  const saved = await agencyRoute(
    "PATCH",
    `/supervisors/${encodeURIComponent(name)}/settings`,
    {
      by: session.name,
      ...(typeof body.referenceOn === "boolean" ? { referenceOn: body.referenceOn } : {}),
      ...(typeof body.persona === "string" || body.persona === null ? { persona: body.persona } : {}),
      ...(typeof body.generation === "object" && body.generation !== null ? { generation: body.generation } : {}),
      ...(typeof body.liveOn === "boolean" ? { liveOn: body.liveOn } : {}),
      // Null clears one; the agency judges the value.
      ...Object.fromEntries((["liveAnswer", "liveRoad", "liveExchange"] as const).flatMap((field) => (body[field] === undefined ? [] : [[field, body[field]]]))),
      ...Object.fromEntries(OUTPUT_LANGUAGE_FIELDS.flatMap((field) => (typeof body[field] === "string" || body[field] === null ? [[field, body[field]]] : []))),
      ...Object.fromEntries(
        (["liveHearing", "liveVoice", "liveSilenceMs", "livePatienceMs"] as const).flatMap((field) => (typeof body[field] === "number" || body[field] === null ? [[field, body[field]]] : []))
      )
    },
    {},
    event
  );

  return supervisorSettingsOf(saved);
});
