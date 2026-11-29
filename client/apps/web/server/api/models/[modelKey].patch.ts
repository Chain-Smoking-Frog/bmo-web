import { wording } from "#shared/wording";

import { REGISTRATION_FIELDS } from "../../utils/registrations";

import type { components } from "@agency/client/schema";

type ModelChange = components["schemas"]["ModelChange"];
import type { ModelView } from "#shared/agency";

// One registered model changed (the agency's `docs/api.md`, 「providers, models and model files」): the model behind
// it, its card service, whether that service keeps role files and, where the body names one, the label it is shown by.
// Its name and sizes stay as they are. A label refused is said under the label (docs/boundary.md, 「Gaps the console
// meets」, a registered model's label).
export default defineEventHandler(async (event): Promise<ModelView> => {
  await requireUserSession(event);

  const key = (getRouterParam(event, "modelKey") ?? "").trim();
  const body = await readBody<Record<string, unknown>>(event);
  const model = typeof body?.model === "string" ? body.model.trim() : "";
  // An emptied card service is none, which the agency takes as `none`.
  const cardService = typeof body?.cardService === "string" ? (body.cardService.trim() === "" ? "none" : body.cardService.trim()) : null;
  const label = typeof body?.label === "string" && body.label.trim() !== "" ? body.label.trim() : null;

  if (key === "" || model === "") throw fail(400, wording("agents.error.registry_value"));

  const change: ModelChange = {
    action: "change",
    name: null,
    label,
    model,
    contextTokens: null,
    answerTokens: null,
    thinking: null,
    walked: null,
    keepsResearch: null,
    node: null,
    url: null,
    key: null,
    cardService,
    roleFiles: typeof body?.roleFiles === "boolean" ? body.roleFiles : null
  };

  return await agencyCall(agency(event).PATCH("/models/{modelKey}", { params: { path: { modelKey: key } }, body: change }), { fields: REGISTRATION_FIELDS });
});
