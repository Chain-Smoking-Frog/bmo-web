import type { ProviderAddressView, ProviderFormAsk, ProviderFormView, ProviderProtocol } from "#shared/axes";

// A custom provider's form as its dialog holds it (docs/web.md, 「System and organisation」, the providers tab; the
// agency's `docs/providers.md`): its name, fixed once made, its label, its protocol, the saved secret its key is read
// from, its addresses and the registered models it lists. Each address's most is held as the text its box shows, an
// empty box for no limit of its own. A key typed in the form is held in `newKey` (null while none is being typed); it
// is written to the secret vault under the provider's key name and never goes into a provider request, which names
// that file alone.

export interface ProviderAddressForm {
  node: string;
  url: string;
  mostRuns: string;
}

export interface ProviderForm {
  name: string;
  label: string;
  protocol: ProviderProtocol;
  keyFile: string | null;
  newKey: string | null;
  addresses: ProviderAddressForm[];
  models: string[];
}

/** The vault name a key typed in the form is kept under. */
export function providerKeyName(name: string): string {
  return `${name.trim()}.key`;
}

/** The secret the provider names as its key file: the chosen one, or the name a key typed in the form is kept under. */
export function providerKeyFile(form: ProviderForm): string | null {
  return form.newKey === null ? form.keyFile : providerKeyName(form.name);
}

export function emptyAddress(): ProviderAddressForm {
  return { node: "", url: "", mostRuns: "" };
}

export function emptyProviderForm(): ProviderForm {
  return { name: "", label: "", protocol: "openai", keyFile: null, newKey: null, addresses: [emptyAddress()], models: [] };
}

/** The form a custom provider opens its dialog with, as the agency answers it. */
export function providerForm(provider: ProviderFormView): ProviderForm {
  if (provider.protocol === null) throw new Error(`custom provider ${provider.name} carries no protocol`);

  return {
    name: provider.name,
    // A label the agency answers as the provider's name is none given, so the box stands empty with the name as its hint.
    label: provider.label === provider.name ? "" : provider.label,
    protocol: provider.protocol,
    keyFile: provider.keyFile,
    newKey: null,
    addresses: (provider.addresses ?? []).map((one) => ({ node: one.node, url: one.url, mostRuns: one.mostRuns === null ? "" : String(one.mostRuns) })),
    models: (provider.models ?? []).map((one) => one.key)
  };
}

/** An address's most as the agency takes it: a whole number, or null where its box is empty. A box holding no whole
 * number is sent as written, for the agency to refuse under the addresses. */
function mostRunsOf(text: string): number | null {
  const written = text.trim();

  return written === "" ? null : Number(written);
}

function addressesOf(form: ProviderForm): ProviderAddressView[] {
  return form.addresses
    .filter((one) => one.node.trim() !== "" || one.url.trim() !== "" || one.mostRuns.trim() !== "")
    .map((one) => ({ node: one.node.trim(), url: one.url.trim(), mostRuns: mostRunsOf(one.mostRuns) }));
}

/** What an add sends: the whole form, its label none where the box is left empty. */
export function providerAdd(form: ProviderForm): ProviderFormAsk & Required<Pick<ProviderFormAsk, "name" | "protocol" | "addresses" | "models">> {
  return {
    name: form.name.trim(),
    ...(form.label.trim() === "" ? {} : { label: form.label.trim() }),
    protocol: form.protocol,
    keyFile: providerKeyFile(form),
    addresses: addressesOf(form),
    models: form.models
  };
}

function sameList<T>(one: T[], other: T[]): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** What a change sends: only the fields that differ from the form as it opened, a list whole. A label emptied
 * returns to the provider's name. */
export function providerChange(form: ProviderForm, opened: ProviderForm): ProviderFormAsk {
  const change: ProviderFormAsk = {};
  const label = form.label.trim();

  if (label !== opened.label.trim()) change.label = label === "" ? form.name : label;
  if (form.protocol !== opened.protocol) change.protocol = form.protocol;
  if (providerKeyFile(form) !== providerKeyFile(opened)) change.keyFile = providerKeyFile(form);
  if (!sameList(addressesOf(form), addressesOf(opened))) change.addresses = addressesOf(form);
  if (!sameList(form.models, opened.models)) change.models = form.models;

  return change;
}

/** Where in the dialog a refused field stands; a refusal naming no field of it stands under the whole form. */
export function providerRefusalPlace(field: string | null): string {
  const places = ["name", "label", "protocol", "keyFile", "addresses", "models"];

  if (field === null) return "form";

  const named = places.find((one) => field === one || field.startsWith(`${one}.`) || field.startsWith(`${one}[`));

  return named ?? "form";
}

/** An address's most said as the row reads it: its number, or none. */
export function mostRunsText(t: (key: string, values?: Record<string, unknown>) => string, mostRuns: number | null): string {
  return mostRuns === null ? t("agents.status.most_runs_none") : t("agents.status.most_runs", { count: mostRuns });
}

/** An address's most as the value of its labelled pair: its number alone, or the word for none. */
export function mostRunsValue(t: (key: string, values?: Record<string, unknown>) => string, mostRuns: number | null): string {
  return mostRuns === null ? t("agents.status.most_runs_limitless") : String(mostRuns);
}

/** The addresses the custom providers listing a registration lay on it, each under the node label the agency lays it
 * at: the provider's name and the address's own label joined by a hyphen (the agency's `docs/providers.md`, 「A custom
 * provider's addresses on its models」). A provider switched off lays none. */
export function laidAddresses(providers: readonly ProviderFormView[], registration: string): ProviderAddressView[] {
  return providers
    .filter((one) => !one.builtIn && one.enabled && (one.models ?? []).some((model) => model.key === registration))
    .flatMap((one) => (one.addresses ?? []).map((address) => ({ ...address, node: `${one.name}-${address.node}` })));
}
