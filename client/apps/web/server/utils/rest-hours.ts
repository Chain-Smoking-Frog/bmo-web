import { providerWordOf } from "./agency-words";
import { agencyRoute } from "./agency";
import { heldRestWindowOf, PEAK_CALL, restWindowOf } from "./axes";
import { fail } from "./fail";
import { accountOf } from "./own-agents";
import { wording } from "#shared/wording";

import type { SignedIn } from "./accounts";
import type { AgencyCall } from "./agency";
import type { HeldRestWindow, OwnRestView, RestHoursView, RestProviderView, RestWindowView } from "#shared/rest-hours";

// The reader's own automatic rest hours (docs/web.md, 「Settings」, the own-agents section; the agency's
// `docs/peak-hours.md`): asked of the agency for the account the signed-in login is.

const CALL: AgencyCall = { fields: { ...PEAK_CALL.fields, withoutDefaults: PEAK_CALL.fields.providers }, passStatus: [404] };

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

const pathOf = (signed: SignedIn, id?: string): string => `/own-agents/${accountOf(signed)}/rest-hours${id === undefined ? "" : `/${encodeURIComponent(id)}`}`;

/** Every provider the reader has rest hours to read or set at. */
export async function readRestHours(signed: SignedIn): Promise<RestHoursView[]> {
  const read = await agencyRoute<{ providers?: AgencyRestHours[] }>("GET", pathOf(signed), undefined, CALL);

  return (read.providers ?? []).map(restHoursOf);
}

interface AgencyOwnRest {
  windows?: unknown;
  defaults?: unknown;
  withoutDefaults?: unknown;
  providers?: unknown;
}

function listed(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw fail(502, wording("common.error.save_failed"));

  return value;
}

const heldWindowsOf = (value: unknown): HeldRestWindow[] => listed(value).map(heldRestWindowOf).filter((one): one is HeldRestWindow => one !== null);

function restProviderOf(value: unknown): RestProviderView {
  const { name, label } = (value ?? {}) as { name?: unknown; label?: unknown };

  if (typeof name !== "string" || name === "") throw fail(502, wording("common.error.save_failed"));

  return { name, label: providerWordOf(name, typeof label === "string" && label !== "" ? label : name) };
}

function ownRestOf(value: AgencyOwnRest): OwnRestView {
  return {
    windows: heldWindowsOf(value.windows),
    defaults: heldWindowsOf(value.defaults),
    withoutDefaults: listed(value.withoutDefaults).filter((one): one is string => typeof one === "string"),
    providers: listed(value.providers).map(restProviderOf)
  };
}

function ownWindowAnswered(value: unknown): HeldRestWindow {
  const held = heldRestWindowOf(value);

  if (held === null) throw fail(502, wording("common.error.save_failed"));

  return held;
}

/** A window added to the reader's own. */
export async function addOwnRestWindow(signed: SignedIn, body: Record<string, unknown>): Promise<HeldRestWindow> {
  return ownWindowAnswered(await agencyRoute<unknown>("POST", pathOf(signed), body, CALL));
}

/** The providers the reader takes none of the platform's windows for, written whole. */
export async function writeRestWithoutDefaults(signed: SignedIn, withoutDefaults: unknown[]): Promise<OwnRestView> {
  return ownRestOf(await agencyRoute<AgencyOwnRest>("PUT", pathOf(signed), { withoutDefaults }, CALL));
}

/** One of the reader's own windows written anew from its whole form. */
export async function writeOwnRestWindow(signed: SignedIn, id: string, body: Record<string, unknown>): Promise<HeldRestWindow> {
  return ownWindowAnswered(await agencyRoute<unknown>("PUT", pathOf(signed, id), body, CALL));
}

/** One of the reader's own windows removed. */
export async function removeOwnRestWindow(signed: SignedIn, id: string): Promise<void> {
  await agencyRoute<unknown>("DELETE", pathOf(signed, id), undefined, CALL);
}
