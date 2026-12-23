import { providerWordOf } from "./agency-words";
import { agencyRoute } from "./agency";
import { heldRestWindowOf, heldWindowAnswered, PEAK_CALL } from "./axes";
import { fail } from "./fail";
import { accountOf } from "./own-agents";
import { wording } from "#shared/wording";

import type { SignedIn } from "./accounts";
import type { AgencyCall } from "./agency";
import type { HeldRestWindow, OwnRestView, RestProviderView } from "#shared/rest-hours";

// The reader's own automatic rest hours (docs/web.md, 「Settings」, the own-agents section; the agency's
// `docs/peak-hours.md`): asked of the agency for the account the signed-in login is.

const CALL: AgencyCall = { fields: { ...PEAK_CALL.fields, withoutDefaults: PEAK_CALL.fields.providers }, passStatus: [404] };

const pathOf = (signed: SignedIn, id?: string): string => `/own-agents/${accountOf(signed)}/rest-hours${id === undefined ? "" : `/${encodeURIComponent(id)}`}`;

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

/** The reader's own windows, the platform's and what they may choose. */
export async function readOwnRest(signed: SignedIn): Promise<OwnRestView> {
  return ownRestOf(await agencyRoute<AgencyOwnRest>("GET", pathOf(signed), undefined, CALL));
}

/** A window added to the reader's own. */
export async function addOwnRestWindow(signed: SignedIn, body: Record<string, unknown>): Promise<HeldRestWindow> {
  return heldWindowAnswered(await agencyRoute<unknown>("POST", pathOf(signed), body, CALL));
}

/** The providers the reader takes none of the platform's windows for, written whole. */
export async function writeRestWithoutDefaults(signed: SignedIn, withoutDefaults: unknown[]): Promise<OwnRestView> {
  return ownRestOf(await agencyRoute<AgencyOwnRest>("PUT", pathOf(signed), { withoutDefaults }, CALL));
}

/** One of the reader's own windows written anew from its whole form. */
export async function writeOwnRestWindow(signed: SignedIn, id: string, body: Record<string, unknown>): Promise<HeldRestWindow> {
  return heldWindowAnswered(await agencyRoute<unknown>("PUT", pathOf(signed, id), body, CALL));
}

/** One of the reader's own windows removed. */
export async function removeOwnRestWindow(signed: SignedIn, id: string): Promise<void> {
  await agencyRoute<unknown>("DELETE", pathOf(signed, id), undefined, CALL);
}
