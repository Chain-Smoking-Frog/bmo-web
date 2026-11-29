import { wording } from "#shared/wording";

import type { ProviderFormView } from "#shared/axes";

// One provider changed, for the administrator. The owner's switch thrown on it, the last one on refused by the agency
// (its `docs/provider-order.md`, 「The owner's switch on a provider」); or, on a provider that takes one, the workspace
// its requests are spent in, an id or null for the key's default (its `docs/provider-presence.md`, 「A provider's
// workspace」); or the fields of a custom provider's form the body names, a list replacing the one it names whole and
// a built-in provider refused (its `docs/providers.md`).
export default defineEventHandler(async (event): Promise<ProviderFormView> => {
  await requireAdministrator(event);

  const name = axisName(getRouterParam(event, "name"));
  const body = await readBody<Record<string, unknown> | null>(event);

  if (body === null || typeof body !== "object") throw fail(400, wording("common.error.bad_action"));

  if ("workspace" in body) {
    if (body.workspace !== null && (typeof body.workspace !== "string" || body.workspace.trim() === "")) throw fail(400, wording("common.error.bad_action"));

    return await setProviderWorkspace(name, body.workspace === null ? null : body.workspace.trim());
  }

  if ("enabled" in body) {
    if (typeof body.enabled !== "boolean") throw fail(400, wording("common.error.bad_action"));

    return await switchProvider(name, body.enabled);
  }

  const change = providerFormAskOf(body);

  if (Object.keys(change).length === 0 || change.name !== undefined) throw fail(400, wording("common.error.bad_action"));

  return await changeProvider(name, change);
});
