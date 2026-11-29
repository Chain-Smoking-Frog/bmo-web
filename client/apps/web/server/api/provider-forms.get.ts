import type { ProviderFormView } from "#shared/axes";

// Every provider the agency carries in its one form, built-in and custom, for the administrator's providers tab (the
// agency's `docs/providers.md`): a custom provider's addresses and the models it lists stand beside the switches.
export default defineEventHandler(async (event): Promise<ProviderFormView[]> => {
  await requireAdministrator(event);

  return await readProviderForms();
});
