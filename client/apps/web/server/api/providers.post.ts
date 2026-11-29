import { wording } from "#shared/wording";

import type { ProviderFormView } from "#shared/axes";

// A custom provider added from its whole form, for the administrator (the agency's `docs/providers.md`, 「Built-in and
// custom providers」); a field the agency refuses is said under that field.
export default defineEventHandler(async (event): Promise<ProviderFormView> => {
  await requireAdministrator(event);

  const ask = providerFormAskOf(await readBody<unknown>(event));

  if (ask.name === undefined || ask.protocol === undefined || ask.addresses === undefined || ask.models === undefined) throw fail(400, wording("common.error.bad_action"));

  setResponseStatus(event, 201);

  return await addProvider({ ...ask, name: ask.name, protocol: ask.protocol, addresses: ask.addresses, models: ask.models });
});
