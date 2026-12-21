import { providerWordOf } from "./agency-words";
import { agencyRoute } from "./agency";
import { PEAK_CALL, restWindowOf } from "./axes";
import { fail } from "./fail";
import { accountOf } from "./own-agents";
import { wording } from "#shared/wording";

import type { SignedIn } from "./accounts";
import type { AgencyCall } from "./agency";
import type { RestHoursView, RestWindowView } from "#shared/rest-hours";

// The reader's own automatic rest hours (docs/web.md, 「Settings」, the own-agents section; the agency's
// `docs/peak-hours.md`): asked of the agency for the account the signed-in login is.

const CALL: AgencyCall = { fields: { ...PEAK_CALL.fields, windows: PEAK_CALL.fields.days }, passStatus: [404] };

interface AgencyRestHours {
  name?: unknown;
  label?: unknown;
  own?: unknown;
  windows?: unknown;
  defaults?: unknown;
}

function windowsOf(value: unknown): RestWindowView[] {
  return Array.isArray(value) ? value.map(restWindowOf).filter((one): one is RestWindowView => one !== null) : [];
}

function restHoursOf(value: AgencyRestHours): RestHoursView {
  if (typeof value.name !== "string" || value.name === "") throw fail(502, wording("common.error.save_failed"));

  return {
    name: value.name,
    label: providerWordOf(value.name, typeof value.label === "string" && value.label !== "" ? value.label : value.name),
    own: value.own === true,
    windows: windowsOf(value.windows),
    defaults: windowsOf(value.defaults)
  };
}

const pathOf = (signed: SignedIn, provider?: string): string => `/own-agents/${accountOf(signed)}/rest-hours${provider === undefined ? "" : `/${encodeURIComponent(provider)}`}`;

/** Every provider the reader has rest hours to read or set at. */
export async function readRestHours(signed: SignedIn): Promise<RestHoursView[]> {
  const read = await agencyRoute<{ providers?: AgencyRestHours[] }>("GET", pathOf(signed), undefined, CALL);

  return (read.providers ?? []).map(restHoursOf);
}

/** The reader's whole list for one provider written, an empty one resting at no hour. */
export async function setRestHours(signed: SignedIn, provider: string, windows: unknown[]): Promise<RestHoursView> {
  return restHoursOf(await agencyRoute<AgencyRestHours>("PUT", pathOf(signed, provider), { windows }, CALL));
}

/** The reader's list for one provider taken away, the provider's own hours holding again. */
export async function dropRestHours(signed: SignedIn, provider: string): Promise<RestHoursView> {
  return restHoursOf(await agencyRoute<AgencyRestHours>("DELETE", pathOf(signed, provider), undefined, CALL));
}
