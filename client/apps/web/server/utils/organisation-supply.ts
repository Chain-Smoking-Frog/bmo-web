import { wording } from "#shared/wording";
import { standsOnItsOwnRoad } from "#shared/axes";

import { AccountRefusal, chainEntry, keepUnitSecret, resolveChain, setChainDelegation, setChainRules, setChainValue } from "./account-service";
import { agency, agencyCall, agencyRoute } from "./agency";
import { readProviderModels } from "./axes";
import { fail } from "./fail";
import { callerOf, organizationFailure } from "./organization";
import { unitNamed } from "./chain-names";

import type { ChainEntryView, ChainResolutionView } from "./account-service";
import type { SignedIn } from "./accounts";
import type { OwnModel, OwnRoad } from "#shared/own-agents";
import type { DecidedBy } from "#shared/organisation-agents";
import type { ChainDelegation, CompositionChoice, CompositionView, SourceKind, UnitFlagView, UnitProviderView, UnitSourceView, UnitSupplyItem, UnitSupplyView } from "#shared/organisation-supply";
import type { H3Event } from "h3";

// An organisation's supply and agents (docs/web.md, 「System and organisation」, the supply and agents tabs; docs/accounts.md,
// 「Organisation supply」; the agency's `docs/supply.md`, 「Organisation supply」, and `docs/role-agents.md`, 「The agents
// an account is given」): whether organisation supply stands open is the account service's kind and the sign-up
// composition the agency's, both on the
// delegation chain, read and written on the chain's own routes as the signed-in login, so who writes a link and a
// lock above it are the account service's word; a unit's own keys and its composition are the agency's, asked as the
// signed-in login. A key's value goes from the form into the unit's space of the secret store and nowhere else.

// What organisation supply resolves to for a unit: open only on the platform's own word for it, and no link below
// closing it, as the agency reads it.
function organisationOpen(resolved: ChainResolutionView): boolean {
  return resolved.value === true && resolved.layers.some((layer) => layer.link === "platform" && layer.value === true);
}

/** Each source a unit opens or closes: the chain's kind of it, what stands for a unit as its chain resolves, and
 * whether the platform opens it one company at a time, which the administrator reads on any company. */
const SOURCE_KINDS: Readonly<Record<SourceKind, { key: string; stands: (resolved: ChainResolutionView) => boolean; perCompany: boolean }>> = {
  // The account service's kind, open only where the platform opened it.
  organisation: { key: "supply.organisation", stands: organisationOpen, perCompany: true },
  // The agency's kind, declared with its others (its `docs/supply.md`, 「A person's local AI」), standing unless a link
  // closes it.
  "personal-local-ai": { key: "supply.personal-local-ai", stands: (resolved) => resolved.value !== false, perCompany: false }
};

/** What a unit opens or closes on the chain. */
export const SOURCES: readonly SourceKind[] = ["organisation", "personal-local-ai"];

/** The chain's kind of the sign-up composition. */
const COMPOSITION_KIND = "signup.composition";

const DELEGATIONS: readonly ChainDelegation[] = ["allow", "lock", "inherit"];

/** Whether a word is a delegation. */
export function isDelegation(value: unknown): value is ChainDelegation {
  return typeof value === "string" && (DELEGATIONS as readonly string[]).includes(value);
}

/** Whether a word names a source. */
export function isSource(value: unknown): value is SourceKind {
  return typeof value === "string" && (SOURCES as readonly string[]).includes(value);
}

// The codes the organisation's agents answer with, each with the pack's key for its sentence.
const CODES: Readonly<Record<string, string>> = {
  locked: "org_agents.error.locked",
  forbidden: "org_agents.error.forbidden",
  "organisation-supply-closed": "org_agents.error.closed",
  conflict: "org_agents.error.taken",
  "unknown-road": "org_agents.error.unknown_road",
  "bad-composition": "org_agents.error.bad_composition",
  "access-unchecked": "org_agents.error.unchecked"
};

// The codes the agency's judge of a list of withheld models answers with besides.
const WITHHELD_CODES: Readonly<Record<string, string>> = {
  ...CODES,
  "unknown-provider": "org_agents.error.unknown_provider",
  "unknown-model": "org_agents.error.unknown_model",
  "bad-value": "org_agents.error.bad_withheld"
};

/** What a call came to, in the pack's words. */
export function orgAgentsFailure(error: unknown): Error {
  return organizationFailure(error, CODES);
}

// A link's entry, or null where the reader may not read it.
async function entryOrNone(key: string, link: string, signed: SignedIn): Promise<ChainEntryView | null> {
  try {
    return await chainEntry(key, link, callerOf(signed));
  } catch (error) {
    if (error instanceof AccountRefusal && error.status === 403) return null;

    throw error;
  }
}

// A narrowing flag as it stands at a unit. The administrator on a company that has not made him a head is handed no
// entry of its link, yet opens a source the platform opens one company at a time: he reads what stands there up its
// chain, the company's own word on it and on the links below left to its heads.
async function flagAt(unit: number, kind: { key: string; stands: (resolved: ChainResolutionView) => boolean; perCompany: boolean }, company: boolean, signed: SignedIn): Promise<UnitFlagView | null> {
  const { key, stands, perCompany } = kind;
  const link = `unit:${unit}`;
  const [entry, resolved] = await Promise.all([entryOrNone(key, link, signed), resolveChain(key, { unit }, link)]);

  if (entry !== null) {
    return {
      stands: stands(resolved),
      closedHere: entry.value === false,
      delegation: entry.delegation,
      writable: entry.writable,
      lockedBy: entry.lockedBy ?? null,
      locker: await unitNamed(entry.lockedBy)
    };
  }

  if (!(perCompany && company && signed.administrator)) return null;

  const lockedBy = resolved.link?.lockedBy ?? null;

  return {
    stands: stands(resolved),
    closedHere: resolved.layers.some((layer) => layer.link === link && layer.value === false),
    delegation: null,
    writable: false,
    lockedBy,
    locker: await unitNamed(lockedBy)
  };
}

// A source as it stands at a unit.
async function sourceAt(unit: number, source: SourceKind, company: boolean, signed: SignedIn): Promise<UnitSourceView | null> {
  const flag = await flagAt(unit, SOURCE_KINDS[source], company, signed);

  return flag === null ? null : { source, ...flag };
}

// Whether the platform's own link opens organisation supply to the company, by a rule naming it.
async function companyOpened(company: number, signed: SignedIn): Promise<boolean | null> {
  const entry = await entryOrNone(SOURCE_KINDS.organisation.key, "platform", signed);

  if (entry === null || !entry.writable) return null;

  return entry.rules.some((rule) => rule.who === `unit:${company}` && rule.value === true);
}

// The unit's own keys and accounts, none where the agency answers the reader no head of it.
async function itemsOf(event: H3Event, unit: number): Promise<UnitSupplyItem[] | null> {
  const answer = await agency(event).GET("/organisation-supply/{unit}", { params: { path: { unit } } });

  if (answer.response.status === 403) return null;

  const page = await agencyCall(Promise.resolve(answer), { codes: CODES });

  return page.items.map((one) => ({ id: one.id, road: one.road, secret: one.secret, enabled: one.enabled, refused: one.refusedAt !== null && one.refusedAt !== undefined }));
}

/** The agent supply of a unit as the reader stands to it; `company` says the unit is a company. */
export async function unitSupply(event: H3Event, unit: number, company: boolean, signed: SignedIn): Promise<UnitSupplyView> {
  // A kind the agency has not declared yet answers nothing, and leaves its row out rather than the tab.
  const at = async (source: SourceKind): Promise<UnitSourceView | null> =>
    source === "organisation" ? await sourceAt(unit, source, company, signed) : await sourceAt(unit, source, company, signed).catch(() => null);
  const sources = (await Promise.all(SOURCES.map(at))).filter((one): one is UnitSourceView => one !== null);

  if (sources.length === 0) throw fail(403, wording("org_agents.error.forbidden"));

  return {
    unit,
    sources,
    companyOpened: company && signed.administrator ? await companyOpened(unit, signed) : null,
    items: await itemsOf(event, unit),
    // A provider's kinds the agency has not declared, or an agency that answers the reader nothing, leave the group
    // out rather than the tab.
    providers: await providersAt(event, unit, signed).catch(() => [])
  };
}

/** A source closed at the unit, or opened again to follow the link above, and its delegation set. A unit only closes
 * a source: opening one the links above close is theirs. */
export async function changeSource(unit: number, source: SourceKind, change: { closed?: boolean; delegation?: ChainDelegation }, signed: SignedIn): Promise<void> {
  const { key } = SOURCE_KINDS[source];
  const link = `unit:${unit}`;
  const caller = callerOf(signed);

  if (change.closed !== undefined) await setChainValue(key, link, change.closed ? false : null, caller);
  if (change.delegation !== undefined) await setChainDelegation(key, link, change.delegation, caller);
}

/** Organisation supply opened to a company or closed, by a rule naming it at the platform's link: the administrator's
 * alone. */
export async function openToCompany(company: number, opened: boolean, signed: SignedIn): Promise<void> {
  if (!signed.administrator) throw fail(403, wording("org_agents.error.forbidden"));

  const { key } = SOURCE_KINDS.organisation;
  const caller = callerOf(signed);
  const entry = await chainEntry(key, "platform", caller);
  const who = `unit:${company}`;
  const rules = entry.rules.filter((rule) => rule.who !== who);

  await setChainRules(key, "platform", opened ? [...rules, { who, value: true }] : rules, caller);
}

/** A key of the unit's added: its value kept in the unit's space of the secret store under its name, then named to
 * the agency for the road. */
export async function addKey(event: H3Event, unit: number, road: string, name: string, value: string, signed: SignedIn): Promise<void> {
  await keepUnitSecret(unit, name, value, callerOf(signed));
  await agencyCall(agency(event).POST("/organisation-supply/{unit}", { params: { path: { unit } }, body: { road, secret: name } }), { codes: CODES });
}

/** One of the unit's keys or accounts turned on or off. */
export async function switchKey(event: H3Event, unit: number, item: string, enabled: boolean): Promise<void> {
  await agencyCall(agency(event).PATCH("/organisation-supply/{unit}/{supplyId}", { params: { path: { unit, supplyId: item } }, body: { enabled } }), { codes: CODES });
}

/** One of the unit's keys or accounts taken away; the secret stays in the unit's space. */
export async function removeKey(event: H3Event, unit: number, item: string): Promise<void> {
  await agencyCall(agency(event).DELETE("/organisation-supply/{unit}/{supplyId}", { params: { path: { unit, supplyId: item } } }), { codes: CODES });
}

/** The chain's kind of whether a provider stands offered under a unit (the agency's `docs/supply.md`, 「The sources a
 * run walks」): a narrowing flag the agency declares, standing unless a link turns it off. */
function offeredKind(provider: string): { key: string; stands: (resolved: ChainResolutionView) => boolean; perCompany: boolean } {
  return { key: `provider.${provider}.offered`, stands: (resolved) => resolved.value !== false, perCompany: false };
}

/** The chain's kind of the models of a provider withheld under a link, a `json` kind the agency declares and judges. */
function withheldKind(provider: string): string {
  return `provider.${provider}.withheld-models`;
}

/** Whether a word can name a provider in a chain kind's key. */
export function isProviderCode(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
}

// The ids a link's withheld-models value names, none where it says nothing.
function withheldIds(value: unknown): string[] {
  const said = (value as { withheld?: unknown } | null)?.withheld;

  return Array.isArray(said) ? said.filter((one): one is string => typeof one === "string") : [];
}

// The providers the build carries as a unit offers them: each one's flag and its models, the agency's word on which
// the links withhold and from where, and the unit's own list off its link. A provider the reader holds no link of,
// or whose kinds the agency has not declared, stands on no row.
async function providersAt(event: H3Event, unit: number, signed: SignedIn): Promise<UnitProviderView[]> {
  const link = `unit:${unit}`;
  const stood = await agencyCall(agency(event).GET("/withheld-models", { params: { query: { unit } } }), { codes: CODES });
  const names = new Map<string, Promise<DecidedBy>>();
  const named = (from: string): Promise<DecidedBy> => {
    if (!names.has(from)) names.set(from, unitNamed(from));

    return names.get(from)!;
  };

  const rows = await Promise.all(
    stood.providers.map(async (one): Promise<UnitProviderView | null> => {
      const [offered, entry] = await Promise.all([
        flagAt(unit, offeredKind(one.provider), false, signed).catch(() => null),
        entryOrNone(withheldKind(one.provider), link, signed).catch(() => null)
      ]);

      if (offered === null && entry === null) return null;

      const models = await Promise.all(
        one.models.map(async (model) => ({ id: model.id, above: model.withheld && model.from !== null && model.from !== link ? await named(model.from) : null }))
      );

      return {
        provider: one.provider,
        label: one.label,
        offered,
        models,
        withheld: entry === null ? null : { own: withheldIds(entry.value), writable: entry.writable, lockedBy: entry.lockedBy ?? null, locker: await unitNamed(entry.lockedBy) }
      };
    })
  );

  return rows.filter((one): one is UnitProviderView => one !== null);
}

/** A provider closed at the unit, or opened again to follow the link above, its delegation set, and the unit's own
 * list of its withheld models written, an empty one to follow above. The agency judges the list against the models
 * the provider lists, and the console writes it on its own chain in the reader's name, as it writes the sign-up
 * composition. */
export async function changeUnitProvider(event: H3Event, unit: number, provider: string, change: { closed?: boolean; delegation?: ChainDelegation; withheld?: string[] }, signed: SignedIn): Promise<void> {
  const link = `unit:${unit}`;
  const caller = callerOf(signed);
  const { key } = offeredKind(provider);

  if (change.closed !== undefined) await setChainValue(key, link, change.closed ? false : null, caller);
  if (change.delegation !== undefined) await setChainDelegation(key, link, change.delegation, caller);
  if (change.withheld !== undefined) {
    const value = change.withheld.length === 0 ? null : { withheld: change.withheld };
    const judged = await agencyCall(agency(event).POST("/withheld-models/judge", { body: { provider, value } }), { codes: WITHHELD_CODES, passStatus: [404, 422] });

    await setChainValue(withheldKind(provider), link, judged.value, caller, { judged: true });
  }
}

// A link's own composition value, as the agency writes it.
interface CompositionValue {
  roles?: Record<string, { off?: boolean; agents?: { provider?: unknown; model?: unknown; effort?: unknown }[] }>;
}

// One agent's road as a composition holds it, none for the road of the role's own agent.
function compositionRoad(said: { provider?: unknown; model?: unknown; effort?: unknown } | undefined): OwnRoad | null {
  if (typeof said?.provider !== "string" || typeof said.model !== "string") return null;

  return { provider: said.provider, model: said.model, effort: typeof said.effort === "string" ? said.effort : null };
}

// A role's word as a link's composition holds it.
function choiceOf(said: NonNullable<CompositionValue["roles"]>[string] | undefined): CompositionChoice | null {
  if (said === undefined) return null;
  if (said.off === true) return { off: true };
  if (Array.isArray(said.agents)) return { agents: said.agents.length, roads: said.agents.map(compositionRoad) };

  return null;
}

/** A unit's sign-up composition: what stands for each role there and the unit's own word on it. */
export async function unitComposition(event: H3Event, unit: number, signed: SignedIn): Promise<CompositionView> {
  const [stood, roles, entry, providers] = await Promise.all([
    agencyCall(agency(event).GET("/signup-composition", { params: { query: { unit } } }), { codes: CODES }),
    agencyCall(agency(event).GET("/roles"), { codes: CODES }),
    entryOrNone(COMPOSITION_KIND, `unit:${unit}`, signed),
    agencyCall(agency().GET("/providers")).then((page) => page.items.filter(standsOnItsOwnRoad))
  ]);

  if (entry === null) throw fail(403, wording("org_agents.error.forbidden"));

  const own = ((entry.value ?? {}) as CompositionValue).roles ?? {};
  const held = new Map(roles.roles.map((role) => [role.name, role]));

  return {
    unit,
    roles: stood.roles.map((role) => ({
      role: role.role,
      label: held.get(role.role)?.label ?? role.role,
      line: held.get(role.role)?.line ?? "",
      off: role.off,
      agents: role.agents === null || role.agents === undefined ? null : role.agents.length,
      own: choiceOf(own[role.role])
    })),
    // The unit's road chooser offers what the provider list carries; whose own switch or chain closes a provider is
    // each person's standing, which no unit-wide setting names here, so none stands marked off.
    providers: providers.filter((one) => one.enabled).map((one) => ({ name: one.name, label: one.label, lines: one.lines, off: null, offBy: null })),
    delegation: entry.delegation,
    writable: entry.writable,
    lockedBy: entry.lockedBy ?? null,
    locker: await unitNamed(entry.lockedBy)
  };
}

/** The models a road of a unit's composition may name on one provider, for a reader who reads the unit's composition:
 * every model the provider offers, whether a person's supply carries it being each person's own. */
export async function compositionModels(unit: number, provider: string, signed: SignedIn): Promise<OwnModel[]> {
  if ((await entryOrNone(COMPOSITION_KIND, `unit:${unit}`, signed)) === null) throw fail(403, wording("org_agents.error.forbidden"));

  const read = await readProviderModels(provider);

  return read.models.map((one) => ({ id: one.id, efforts: one.efforts, inService: one.inService, supplied: true }));
}

/** A unit's word on one role written, none to follow above, and the composition's delegation set. The agency judges
 * and writes the composition whole on the chain in the reader's name. */
export async function changeComposition(event: H3Event, unit: number, change: { role?: string; choice?: CompositionChoice | null; delegation?: ChainDelegation }, signed: SignedIn): Promise<void> {
  if (change.role !== undefined) {
    const entry = await chainEntry(COMPOSITION_KIND, `unit:${unit}`, callerOf(signed));
    const roles = { ...(((entry.value ?? {}) as CompositionValue).roles ?? {}) };

    if (change.choice === null || change.choice === undefined) {
      delete roles[change.role];
    } else if ("off" in change.choice) {
      roles[change.role] = { off: true };
    } else {
      const roads = change.choice.roads;

      roles[change.role] = { agents: Array.from({ length: change.choice.agents }, (_, index) => {
        const road = roads[index] ?? null;

        return road === null ? {} : { provider: road.provider, model: road.model, ...(road.effort === null ? {} : { effort: road.effort }) };
      }) };
    }

    const value = Object.keys(roles).length === 0 ? null : { roles };

    // The agency judges the value against the roles it holds, and the console writes it on its own chain, which the
    // agency asks again when it next reads the composition.
    const judged = await agencyRoute<{ value: unknown }>("POST", "/signup-composition/judge", { value }, { codes: CODES });

    await setChainValue(COMPOSITION_KIND, `unit:${unit}`, judged.value, callerOf(signed), { judged: true });
  }

  if (change.delegation !== undefined) await setChainDelegation(COMPOSITION_KIND, `unit:${unit}`, change.delegation, callerOf(signed));
}
