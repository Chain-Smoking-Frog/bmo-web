import { wording } from "#shared/wording";

import type { BasePromptsView } from "#shared/base-prompts";

// One base prompt put back to following the release, the one change the console makes of a base prompt; answered with
// the base prompts as they then stand (the agency's `docs/api.md`, 「prompt-documents」).
export default defineEventHandler(async (event): Promise<BasePromptsView> => {
  await signedInUser(event);

  const name = axisName(getRouterParam(event, "name"));
  const body = await readBody<unknown>(event);

  if (body === null || typeof body !== "object" || (body as { action?: unknown }).action !== "follow") throw fail(400, wording("common.error.bad_action"));

  return await followBasePromptRelease(name, event);
});
