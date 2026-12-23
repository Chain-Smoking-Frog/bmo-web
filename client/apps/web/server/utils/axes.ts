import { standsOnItsOwnRoad } from "#shared/axes";
import type { HeldRestWindow, RestWindowView } from "#shared/rest-hours";
import { wording } from "#shared/wording";

import { agency, agencyAnswer, agencyCall, agencyRoute } from "./agency";
import { seatsHere } from "./agent-list";
import { filedAccount, supervisorOwner } from "./agent-ownership";
import { defaultAnswerer } from "./owner";
import { bundleWordOf, providerLabelOf, roadReasonOf } from "./agency-words";

import type { Provider, Repository, Role, Supervisor } from "@agency/client";
import type { components } from "@agency/client/schema";
import type { H3Event } from "h3";
import type { GenerationSetting } from "#shared/agency";
import type { RefusalBody } from "./unit-answer";
import type { AgentRoadView, CheckoutView, NodeCheckoutAsk, ProviderFormAsk, PeakHoursView, ProviderFormView, ProviderModelsView, ProviderModelView, ProviderProtocol, ProviderView, RepositoryRemovalView, RepositoryView, ResearchRoadView, RoadView, RoleAgentView, RoleBundleView, RoleSessionPage, RoleSessionView, RolesView, RoleView, SupervisorRoadStateView, SupervisorRoomView, SupervisorView, WorkNodeView } from "#shared/axes";

type Schemas = components["schemas"];

// The agency's two axes and its places, read and changed through its routes (the agency's `docs/api.md`,
// 「supervisors」, 「roles」, 「repositories, prefix-checks and room-holdings」 and 「providers, models and model files」),
// in the shapes the agent management screen reads. A field the published types leave untyped is read as the agency's
// document states it, defensively: a field that does not read as its shape stands as none.
// A read or change made for agent management's tabs or an agent's page is handed the request it is made for, so the
// agency asks it as the person signed in on it (docs/boundary.md, 「Calls the console makes」); a read handed none is
// the deployment's own, for the console's own bookkeeping.

const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const number = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const record = (value: unknown): Record<string, unknown> => (value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A road read off what holds its fields — an agency's row or a screen's body; none where it names no provider and
 * model. */
export function roadOf(value: unknown): RoadView | null {
  const held = record(value);
  const provider = text(held.provider);
  const model = text(held.model);

  if (provider === null || model === null) return null;

  return { provider, model, effort: text(held.effort), thinking: text(held.thinking), answerTokens: number(held.answerTokens), advisor: text(held.advisor), subagentModel: text(held.subagentModel) };
}

/** One window of peak hours as the screen reads it; none where it carries no start, end or zone. */
export function restWindowOf(value: unknown): RestWindowView | null {
  const held = record(value);
  const starts = text(held.starts);
  const ends = text(held.ends);
  const timezone = text(held.timezone);

  if (starts === null || ends === null || timezone === null) return null;

  const days = list(held.days).filter((day): day is number => typeof day === "number");

  return { days, starts, ends, timezone, startsAt: number(held.startsAt), endsAt: number(held.endsAt) };
}

// A provider's own window, which holds an id besides.
function peakHoursOf(value: unknown): PeakHoursView | null {
  const id = number(record(value).id);
  const window = restWindowOf(value);

  return id === null || window === null ? null : { id, ...window };
}

// Only a null is every provider; a missing or empty list does not read.
function windowProvidersOf(value: unknown): string[] | null | undefined {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length === 0 || !value.every((one): one is string => typeof one === "string")) return undefined;

  return value;
}

/** A kept window with the providers it is for, none where it does not read. */
export function heldRestWindowOf(value: unknown): HeldRestWindow | null {
  const window = peakHoursOf(value);
  const providers = windowProvidersOf(record(value).providers);

  return window === null || providers === undefined ? null : { ...window, providers };
}

/** One provider as the screen reads it: the pack's word for its code, its switch, its lines and its reason. */
export function providerViewOf(provider: Provider): ProviderView {
  const held = record(provider);
  const said = roadReasonOf(held.reason, held.reasonCode);

  return {
    name: provider.name,
    // A built-in provider is said by the pack's word for its code; a custom one by the label its owner gave it.
    label: provider.builtIn === false ? provider.label : providerLabelOf(provider.code, provider.name),
    enabled: provider.enabled,
    registered: provider.registered,
    lines: list(held.lines).filter((one): one is string => typeof one === "string"),
    reason: said.reason,
    reasonEnglish: said.reasonEnglish,
    foldRatioDefault: number(held.foldRatioDefault),
    keyFile: text(held.keyFile),
    takesWorkspace: held.takesWorkspace === true,
    workspace: text(held.workspace),
    ownersEngine: provider.ownersEngine,
    takesAdvisor: provider.takesAdvisor,
    advisorWords: provider.takesAdvisor ? provider.advisorWords : [],
    takesSubagentModel: held.takesSubagentModel === true,
    subagentModelWords: held.takesSubagentModel === true ? list(held.subagentModelWords).filter((one): one is string => typeof one === "string") : [],
    peakHours: list(held.peakHours).map(peakHoursOf).filter((one): one is PeakHoursView => one !== null)
  };
}

/** Every provider a road names, in the agency's order: the built-in ones, since a custom provider is reached on the
 * road of the provider its models are registered under. */
export async function readProviders(): Promise<ProviderView[]> {
  const page = await agencyCall(agency().GET("/providers"));

  return page.items.filter(standsOnItsOwnRoad).map(providerViewOf);
}

const PROTOCOLS: readonly ProviderProtocol[] = ["openai", "anthropic"];

function protocolOf(value: unknown): ProviderProtocol | null {
  return PROTOCOLS.find((one) => one === value) ?? null;
}

/** One provider in the agency's one form, as the providers tab reads it (the agency's `docs/providers.md`). */
export function providerFormOf(provider: Provider): ProviderFormView {
  return {
    ...providerViewOf(provider),
    builtIn: provider.builtIn,
    road: provider.road,
    protocol: protocolOf(provider.protocol),
    addresses: provider.addresses === null ? null : provider.addresses.map((one) => ({ node: one.node, url: one.url, mostRuns: number(one.mostRuns) })),
    models: provider.models === null ? null : provider.models.map((one) => ({ key: one.key, label: text(one.label), model: text(one.model) }))
  };
}

/** Every provider the agency carries, built-in and custom, in its order, in the one form. */
export async function readProviderForms(): Promise<ProviderFormView[]> {
  const page = await agencyCall(agency().GET("/providers"));

  return page.items.map(providerFormOf);
}

// How the agency's refusals of a provider's form are said: a field it names stands under that field, and its codes
// in the pack's sentences (the agency's `docs/api.md`, 「providers, models and model files」).
const PROVIDER_CALL = {
  codes: { "provider-name-taken": "agents.error.provider_name_taken", "built-in": "agents.error.provider_built_in" },
  fields: {
    name: "agents.error.provider_name_refused",
    label: "agents.error.provider_label_refused",
    addresses: "agents.error.provider_addresses_refused",
    models: "agents.error.provider_models_refused"
  }
};

/** A custom provider added from its whole form; it answers as the read does. */
export async function addProvider(ask: Required<Pick<ProviderFormAsk, "name" | "protocol" | "addresses" | "models">> & ProviderFormAsk): Promise<ProviderFormView> {
  const body = { name: ask.name, label: ask.label ?? null, protocol: ask.protocol, keyFile: ask.keyFile ?? null, addresses: ask.addresses, models: ask.models };

  return providerFormOf(await agencyCall(agency().POST("/providers", { body }), PROVIDER_CALL));
}

/** The fields of a custom provider's form the change names, each list replacing the one it names whole. */
export async function changeProvider(name: string, change: ProviderFormAsk): Promise<ProviderFormView> {
  const { name: _fixed, ...body } = change;

  return providerFormOf(await agencyCall(agency().PATCH("/providers/{providerName}", { params: { path: { providerName: name } }, body }), PROVIDER_CALL));
}

/** A custom provider removed; a built-in one is refused by the agency, and so is one whose removal would leave a
 * model something names with no address. */
export async function removeProvider(name: string): Promise<void> {
  await agencyCall(agency().DELETE("/providers/{providerName}", { params: { path: { providerName: name } } }), { codes: { ...PROVIDER_CALL.codes, "bad-request": "agents.error.provider_remove_refused" } });
}

// A refused window is said under the field the agency names; `days` also carries the refusal of one window too many.
export const PEAK_CALL = {
  fields: {
    providers: "agents.error.peak_providers_refused",
    days: "agents.error.peak_days_refused",
    starts: "agents.error.peak_time_refused",
    ends: "agents.error.peak_time_refused",
    timezone: "agents.error.peak_timezone_refused"
  }
};

const peakPath = (provider: string, id?: string): string => `/providers/${encodeURIComponent(provider)}/peak-hours${id === undefined ? "" : `/${encodeURIComponent(id)}`}`;

function peakAnswered(value: unknown): PeakHoursView {
  const held = peakHoursOf(value);

  if (held === null) throw fail(502, wording("common.error.save_failed"));

  return held;
}

/** A window of peak hours added to a provider (the agency's `docs/peak-hours.md`). */
export async function addPeakHours(provider: string, body: Record<string, unknown>): Promise<PeakHoursView> {
  return peakAnswered(await agencyRoute<unknown>("POST", peakPath(provider), body, PEAK_CALL));
}

/** The fields the change names written over one window. */
export async function changePeakHours(provider: string, id: string, body: Record<string, unknown>): Promise<PeakHoursView> {
  return peakAnswered(await agencyRoute<unknown>("PATCH", peakPath(provider, id), body, PEAK_CALL));
}

/** One window of peak hours removed. */
export async function removePeakHours(provider: string, id: string): Promise<void> {
  await agencyRoute<unknown>("DELETE", peakPath(provider, id));
}

const platformPeakPath = (id?: string): string => `/peak-hours${id === undefined ? "" : `/${encodeURIComponent(id)}`}`;

const HELD_PEAK_CALL: AgencyCall = { ...PEAK_CALL, passStatus: [404] };

function heldWindowAnswered(value: unknown): HeldRestWindow {
  const held = heldRestWindowOf(value);

  if (held === null) throw fail(502, wording("common.error.save_failed"));

  return held;
}

/** A window added to the platform's peak hours, for the providers it names. */
export async function addPlatformPeakHours(body: Record<string, unknown>): Promise<HeldRestWindow> {
  return heldWindowAnswered(await agencyRoute<unknown>("POST", platformPeakPath(), body, PEAK_CALL));
}

/** One of the platform's windows written anew from its whole form. */
export async function writePlatformPeakHours(id: string, body: Record<string, unknown>): Promise<HeldRestWindow> {
  return heldWindowAnswered(await agencyRoute<unknown>("PUT", platformPeakPath(id), body, HELD_PEAK_CALL));
}

/** One of the platform's windows removed. */
export async function removePlatformPeakHours(id: string): Promise<void> {
  await agencyRoute<unknown>("DELETE", platformPeakPath(id), undefined, HELD_PEAK_CALL);
}

/** The owner's switch thrown on one provider; the last one on is refused by the agency. */
export async function switchProvider(name: string, enabled: boolean): Promise<ProviderFormView> {
  return providerFormOf(await agencyCall(agency().PATCH("/providers/{providerName}", { params: { path: { providerName: name } }, body: { enabled } })));
}

/** The workspace a provider's requests are spent in set, null for the key's default (the agency's
 * `docs/provider-presence.md`, 「A provider's workspace」). */
export async function setProviderWorkspace(name: string, workspace: string | null): Promise<ProviderFormView> {
  return providerFormOf(await agencyCall(agency().PATCH("/providers/{providerName}", { params: { path: { providerName: name } }, body: { workspace } })));
}

function providerModelOf(value: unknown): ProviderModelView[] {
  const held = record(value);
  const id = text(held.id);

  if (id === null) return [];

  return [{
    id,
    efforts: list(held.efforts).filter((one): one is string => typeof one === "string"),
    inService: typeof held.inService === "boolean" ? held.inService : null,
    thinking: typeof held.thinking === "boolean" ? held.thinking : null,
    answerTokens: number(held.answerTokens)
  }];
}

/** The models an order's entry may name on one provider; a catalogue that cannot be read answers the agency's refusal. */
export async function readProviderModels(name: string): Promise<ProviderModelsView> {
  const answer = await agencyCall(agency().GET("/provider-models/{providerName}", { params: { path: { providerName: name } } }));

  return { provider: answer.provider, models: answer.models.flatMap(providerModelOf), staleReadAt: number(answer.staleReadAt) };
}

/**
 * Whether a supervisor's program runs as the owner's own user on this machine (the agency's `docs/supervisors.md`,
 * 「What confines a session allowed files」): the agency files it under no account. An account filed is a person's,
 * and no account is the deployment's own, so a supervisor filed under one is confined as that person's.
 */
function runsAsOwner(supervisor: Supervisor): boolean {
  return (supervisor.ownerAccount ?? null) === null;
}

/** One supervisor as the screen reads it, marked as the default answerer where the receiver's setting names it, and
 * as running as the owner's own user where the agency files it under no account. */
export function supervisorViewOf(supervisor: Supervisor, answerer: string | null): SupervisorView {
  const warming: Record<string, boolean> = {};

  for (const [provider, on] of Object.entries(record(supervisor.warming))) {
    if (typeof on === "boolean") warming[provider] = on;
  }

  return {
    name: supervisor.name,
    label: supervisor.label ?? supervisor.name,
    ownerAccount: filedAccount(supervisor),
    runsAsOwner: runsAsOwner(supervisor),
    icon: supervisor.icon,
    aliases: supervisor.aliases,
    nameTag: supervisor.nameTag ?? null,
    sessionScope: supervisor.sessionScope,
    promptShape: supervisor.promptShape,
    defaultAnswerer: supervisor.name === answerer,
    seeded: supervisor.seeded,
    repository: supervisor.repository,
    road: roadOf(supervisor.roads[supervisor.roadInUse]),
    roads: agentRoadsOf(supervisor.roads),
    roadInUse: supervisor.roadInUse,
    warming,
    foldRatio: supervisor.foldRatio,
    researchRoad: researchRoadOf(supervisor.researchRoad)
  };
}

/** A supervisor's research setting as the screen reads it: the agents' own where the agency names none. */
function researchRoadOf(held: Schemas["ResearchRoad"] | undefined): ResearchRoadView {
  const kind = held?.kind ?? "agent";

  return kind === "chosen" ? { kind, provider: held?.provider ?? "", model: held?.model ?? "" } : { kind, provider: "", model: "" };
}

/** A research setting as a screen sent it: a kind the agency takes, and on `chosen` its provider and model; null
 * where it holds neither. */
function researchRoadChangeOf(held: unknown): Schemas["ResearchRoad"] | null {
  const sent = record(held);

  if (sent.kind === "agent" || sent.kind === "supervisor") return { kind: sent.kind };
  if (sent.kind !== "chosen") return null;

  const provider = text(sent.provider);
  const model = text(sent.model);

  return provider === null || model === null ? null : { kind: "chosen", provider, model };
}

/** The owner parameters an address may give a list of the agency's reached rows (the agency's `docs/api.md`,
 * 「Who a caller acts for」): one account, or one unit and — where asked — the units under it, or the platform's own
 * rows alone. */
export type OwnerParams = { ownerAccount?: number; unit?: number; unitSubtree?: boolean; platform?: true };

/** The owner parameters of a route's query, read for shape alone: one not whole answers as none named, since an
 * unscoped list stands on the reader's own reach as it always did. */
export function ownerParamsOf(query: Record<string, unknown>): OwnerParams | undefined {
  const named = (value: unknown): number | undefined => (typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : undefined);
  const ownerAccount = named(query.ownerAccount);
  const unit = named(query.unit);

  // The agency refuses the platform's rows asked beside an owner, so the owner named stands.
  if (ownerAccount === undefined && unit === undefined) return query.platform === "true" ? { platform: true } : undefined;

  return {
    ...(ownerAccount === undefined ? {} : { ownerAccount }),
    ...(unit === undefined ? {} : { unit, ...(query.unitSubtree === "true" || query.unitSubtree === true ? { unitSubtree: true } : {}) })
  };
}

/** The options a scoped read carries to the agency's list route. */
function scoped(scope: OwnerParams) {
  return { params: { query: scope } };
}

export async function readSupervisors(madeFor?: H3Event, scope?: OwnerParams): Promise<SupervisorView[]> {
  const [page, answerer] = await Promise.all([
    agencyCall(scope === undefined ? agency(madeFor).GET("/supervisors") : agency(madeFor).GET("/supervisors", scoped(scope))),
    defaultAnswerer()
  ]);

  // A supervisor the agency files under no account is nobody's, so no list of the console's
  // offers it, and no screen opens it (docs/accounts.md, 「Whose BMO a supervisor is」).
  return page.items.filter((supervisor) => supervisorOwner(supervisor) !== null).map((supervisor) => supervisorViewOf(supervisor, answerer));
}

export async function readSupervisor(name: string, madeFor: H3Event): Promise<SupervisorView> {
  const [supervisor, answerer] = await Promise.all([agencyCall(agency(madeFor).GET("/supervisors/{supervisorName}", { params: { path: { supervisorName: name } } })), defaultAnswerer()]);

  return supervisorViewOf(supervisor, answerer);
}

/** The supervisors the account is filed as the owner of, by name and label, in the agency's order: the first is the
 * account's own BMO. */
export async function supervisorsOwnedBy(account: number): Promise<{ name: string; label: string }[]> {
  const page = await agencyCall(agency().GET("/supervisors"));

  return page.items.filter((supervisor) => filedAccount(supervisor) === account).map((supervisor) => ({ name: supervisor.name, label: supervisor.label ?? supervisor.name }));
}

/**
 * Whether the agency registers `name` and the login account `account` is filed as its owner (the agency's
 * `docs/agent-ownership.md`): a group room names only its creator's supervisor, and none another person's.
 */
export async function supervisorOwnedBy(name: string, account: number | null): Promise<boolean> {
  if (account === null) return false;

  const page = await agencyCall(agency().GET("/supervisors"));

  return page.items.some((supervisor) => supervisor.name === name && filedAccount(supervisor) === account);
}

/** A supervisor's change as a screen sent it, each field of its own shape; null where the body names none. */
export function supervisorChangeOf(body: unknown): Schemas["SupervisorChange"] | null {
  const held = record(body);
  const change: Schemas["SupervisorChange"] = {};

  if (typeof held.label === "string" && held.label.trim() !== "") change.label = held.label.trim();
  // A road is sent whole, so a changed provider or model never keeps a field of the one before it.
  if ("road" in held) {
    const road = roadOf(held.road);

    if (road === null) return null;

    Object.assign(change, road);
  }
  if (typeof held.foldRatio === "number") change.foldRatio = held.foldRatio;
  // A name tag emptied goes back to the default.
  if ("nameTag" in held) change.nameTag = typeof held.nameTag === "string" && held.nameTag.trim() !== "" ? held.nameTag.trim() : null;
  if ("repository" in held) change.repository = text(held.repository);
  if ("researchRoad" in held) {
    const researchRoad = researchRoadChangeOf(held.researchRoad);

    if (researchRoad === null) return null;

    change.researchRoad = researchRoad;
  }
  // The call names sent whole, the agency judging each.
  if ("aliases" in held) {
    if (held.aliases !== null && !(Array.isArray(held.aliases) && held.aliases.every((one) => typeof one === "string"))) return null;

    change.aliases = held.aliases === null ? null : (held.aliases as string[]);
  }
  if ("warming" in held) {
    const warming: Record<string, boolean> = {};

    for (const [provider, on] of Object.entries(record(held.warming))) {
      if (typeof on !== "boolean") return null;

      warming[provider] = on;
    }

    change.warming = warming;
  }

  return Object.keys(change).length === 0 ? null : change;
}

// A road's advisor the agency refuses, one ranking below the road's model among them, is said in its own words under
// the advisor; every other refused field in the common words.
const ROAD_REFUSALS: Readonly<Record<string, string>> = { advisor: "agents.error.advisor_refused" };

export async function changeSupervisor(name: string, change: Schemas["SupervisorChange"], madeFor: H3Event): Promise<SupervisorView> {
  // The read the answer needs goes beside the change, and a refused change waits for it before it is said, so no read
  // is still running on the receiver once the call has answered.
  const reads = defaultAnswerer();
  let supervisor: Supervisor;

  try {
    supervisor = await agencyCall(agency(madeFor).PATCH("/supervisors/{supervisorName}", { params: { path: { supervisorName: name } }, body: change }), { fields: ROAD_REFUSALS });
  } catch (error) {
    await reads.catch(() => undefined);

    throw error;
  }

  const answerer = await reads;

  return supervisorViewOf(supervisor, answerer);
}

// A bundle is worded by its code, the name with each dot a hyphen (the agency's `docs/api.md`, 「roles」).
export function bundleOf(bundle: Schemas["RoleBundle"]): RoleBundleView {
  return { name: bundle.name, label: bundleWordOf(bundle.code, bundle.name) };
}

// Whether an agent or a role follows the supervisor that asks a run of it (the agency's `docs/role-agents.md`, 「An
// agent that follows its asker」), a field the vendored client does not name yet.
interface Following {
  followsAsker?: boolean | null;
}

// The place a seat takes work of its own from and whether it rests, fields the vendored client does not name yet
// (the agency's `docs/role-agents.md`, 「The place a seat belongs to」 and 「A seat at rest」).
interface Sitting {
  place?: string | null;
  rest?: boolean;
}

// The model a role agent's road names for its subagents (the agency's `docs/provider-order.md`, 「The subagent model」),
// a field the vendored client does not name yet.
interface Subagented {
  subagentModel?: string | null;
}

/** One agent of a role as the screen reads it (docs/web.md, the roles tab). */
export function roleAgentViewOf(agent: Schemas["RoleAgent"] & Following & Sitting): RoleAgentView {
  return {
    name: agent.name,
    label: agent.label ?? null,
    role: agent.role,
    provider: agent.provider ?? null,
    model: agent.model ?? null,
    effort: agent.effort ?? null,
    thinking: agent.thinking ?? null,
    answerTokens: agent.answerTokens ?? null,
    advisor: agent.advisor ?? null,
    enabled: agent.enabled,
    keepsCache: agent.keepsCache,
    place: agent.place ?? null,
    // A seat of a place is put to rest by the place's own switch; one the answer never named rests by its default.
    rest: agent.rest ?? true,
    sessions: agent.sessions,
    foldRatio: agent.foldRatio ?? null,
    prompt: agent.prompt ?? null,
    bundles: agent.bundles ?? null,
    skills: agent.skills ?? null,
    followsAsker: agent.followsAsker ?? null,
    followsSupervisor: agent.followsSupervisor,
    carries: agent.carries ?? false,
    account: agent.account ?? null,
    ownerAccount: agent.ownerAccount ?? null,
    ownerUnit: agent.ownerUnit ?? null,
    roads: agentRoadsOf(agent.roads)
  };
}

/** A row's roads as the screen reads them, each with its account. */
export function agentRoadsOf(roads: readonly (Schemas["AgentRoad"] & Subagented)[] | null | undefined): AgentRoadView[] {
  return (roads ?? []).map((road) => ({
    provider: road.provider,
    account: road.account ?? null,
    model: road.model,
    effort: road.effort ?? null,
    thinking: road.thinking ?? null,
    answerTokens: road.answerTokens ?? null,
    advisor: road.advisor ?? null,
    subagentModel: road.subagentModel ?? null
  }));
}

/** The roads a role's runs go out on: its agents that are switched on and name one, each road once, in their order. */
export function roadsOf(agents: readonly (Schemas["RoleAgent"] & Subagented)[]): RoadView[] {
  const roads: RoadView[] = [];

  for (const agent of agents) {
    if (!agent.enabled || agent.provider == null || agent.model == null) continue;
    if (roads.some((road) => road.provider === agent.provider && road.model === agent.model)) continue;

    roads.push({ provider: agent.provider, model: agent.model, effort: agent.effort ?? null, thinking: agent.thinking ?? null, answerTokens: agent.answerTokens ?? null, advisor: agent.advisor ?? null, subagentModel: agent.subagentModel ?? null });
  }

  return roads;
}

/** One role as the screen reads it, named by its name on every screen (docs/web.md, the roles tab). */
export function roleViewOf(role: Role & Following): RoleView {
  const seats = seatsHere(role.agents ?? []);

  return {
    name: role.name,
    label: role.label,
    description: role.description,
    prompt: role.prompt,
    providerPrompts: { ...role.providerPrompts },
    promptFollowsRelease: role.promptFollowsRelease,
    promptDiffersFromRelease: role.promptDiffersFromRelease,
    providerPromptsFollowing: [...role.providerPromptsFollowing],
    providerPromptsDiffering: [...role.providerPromptsDiffering],
    bundles: role.bundles.map(bundleOf),
    skills: role.skills ?? null,
    line: role.line,
    agents: seats.map(roleAgentViewOf),
    roads: roadsOf(seats),
    maxConcurrent: role.maxConcurrent,
    followsAsker: role.followsAsker ?? false,
    running: role.running,
    waiting: role.waiting,
    provider: role.provider,
    waitingFor: role.waitingFor
  };
}

/** Every role, each as `listed` keeps it of what the agency answers: whole where none is named. Where the read
 * names an owner, the roles stay the platform's list and each role's agents are the node's own, read from the
 * agency's reached agents list rather than the whole the role answer embeds (the agency's `docs/api.md`,
 * 「Who a caller acts for」). `counted` sets each role's counts off the whole answer, before its agents are narrowed. */
export async function readRoles(listed: (role: Role) => Role = (role) => role, madeFor?: H3Event, scope?: OwnerParams, counted: (role: Role) => Role = (role) => role): Promise<RolesView> {
  const [answer, reached] = await Promise.all([
    agencyCall(agency(madeFor).GET("/roles")),
    scope === undefined ? Promise.resolve(null) : agencyCall(agency(madeFor).GET("/role-agents", scoped(scope)))
  ]);

  const kept = (role: Role): Role => {
    if (scope === undefined) return listed(role);
    if (reached === null) return { ...role, agents: [] };

    return { ...role, agents: reached.items.filter((one) => one.role === role.name) };
  };

  return { roles: answer.roles.map((role) => roleViewOf(kept(counted(role)))), bundles: answer.bundles.map(bundleOf), skills: answer.skills ?? [], lines: answer.lines };
}

const SESSIONS = ["keep", "fresh"] as const;
const wholeFrom = (value: unknown, least: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= least;

/**
 * A role's change as a screen sent it, every field checked for its shape and nothing else: a new role needs its name,
 * its label, its bundles and its line; a change any one field. An emptied prompt or description is a cleared one, and
 * so are skills given as null and a provider's prompt emptied or given as null. Null
 * where the body does not read as one; whether the values stand is the agency's to say.
 */
export function roleChangeOf(body: unknown, adding: boolean): (Schemas["RoleChange"] & Following & { name?: string }) | null {
  const held = record(body);
  const change: Schemas["RoleChange"] & Following & { name?: string } = {};

  if ("followsAsker" in held) {
    if (typeof held.followsAsker !== "boolean") return null;

    change.followsAsker = held.followsAsker;
  }

  if (adding) {
    if (text(held.name) === null) return null;

    change.name = (held.name as string).trim();
  }

  if ("label" in held) {
    if (text(held.label) === null) return null;

    change.label = (held.label as string).trim();
  }

  if ("bundles" in held) {
    if (!Array.isArray(held.bundles) || !held.bundles.every((one) => text(one) !== null)) return null;

    change.bundles = held.bundles as string[];
  }

  if ("line" in held) {
    if (text(held.line) === null) return null;

    change.line = held.line as string;
  }

  if ("skills" in held) {
    if (held.skills !== null && (!Array.isArray(held.skills) || !held.skills.every((one) => text(one) !== null))) return null;

    change.skills = held.skills === null ? null : (held.skills as string[]).map((one) => one.trim());
  }

  for (const field of ["prompt", "description"] as const) {
    if (!(field in held)) continue;
    if (held[field] !== null && typeof held[field] !== "string") return null;

    change[field] = text(typeof held[field] === "string" ? (held[field] as string).trim() : null) === null ? null : (held[field] as string);
  }

  if ("providerPrompts" in held) {
    if (held.providerPrompts === null || typeof held.providerPrompts !== "object" || Array.isArray(held.providerPrompts)) return null;

    const prompts = record(held.providerPrompts);

    if (!Object.values(prompts).every((one) => one === null || typeof one === "string")) return null;

    change.providerPrompts = Object.fromEntries(
      Object.entries(prompts).map(([provider, one]) => [provider, typeof one === "string" && one.trim() !== "" ? one : null])
    );
  }

  // Putting a prompt back to the release: the role's own, given true, and each provider's named in the list.
  if ("promptFollowsRelease" in held) {
    if (held.promptFollowsRelease !== true) return null;

    change.promptFollowsRelease = true;
  }

  if ("providerPromptsFollowRelease" in held) {
    if (!Array.isArray(held.providerPromptsFollowRelease) || held.providerPromptsFollowRelease.length === 0 || !held.providerPromptsFollowRelease.every((one) => text(one) !== null)) return null;

    change.providerPromptsFollowRelease = held.providerPromptsFollowRelease as string[];
  }

  if (adding && (change.label === undefined || change.bundles === undefined || change.line === undefined)) return null;
  if (!adding && Object.keys(change).length === 0) return null;

  return change;
}

/** A new role; on a new role the agency is sent no prompt or description it was not given. */
export async function addRole(change: Schemas["RoleChange"] & { name?: string }, madeFor: H3Event): Promise<RoleView> {
  const { name, label, bundles, line } = change;

  if (name === undefined || label == null || bundles == null || line == null) throw fail(400, wording("common.error.bad_action"));

  const body: Schemas["RoleAsk"] = { name, label, bundles, line };

  if (change.prompt != null) body.prompt = change.prompt;
  if (change.description != null) body.description = change.description;
  if (change.skills != null) body.skills = change.skills;

  const prompts = Object.entries(change.providerPrompts ?? {}).filter((entry): entry is [string, string] => entry[1] !== null);

  if (prompts.length > 0) body.providerPrompts = Object.fromEntries(prompts);

  return roleViewOf(await agencyCall(agency(madeFor).POST("/roles", { body })));
}

export async function changeRole(name: string, change: Schemas["RoleChange"] & { name?: string }, madeFor: H3Event): Promise<RoleView> {
  const { name: _name, ...body } = change;

  return roleViewOf(await agencyCall(agency(madeFor).PATCH("/roles/{roleName}", { params: { path: { roleName: name } }, body })));
}

// A role still going or waiting, or one the policy names as a default, is not removed.
const ROLE_REMOVAL_CODES: Readonly<Record<string, string>> = { conflict: "agents.error.role_delete_refused" };

export async function removeRole(name: string, madeFor: H3Event): Promise<void> {
  await agencyCall(agency(madeFor).DELETE("/roles/{roleName}", { params: { path: { roleName: name } } }), { codes: ROLE_REMOVAL_CODES });
}

// A change of a person's own agent's roads the agency refuses is said in the words a person's own agents are: a seat
// given of a fixed declaration, and a road choice their organisation withholds. An advisor it refuses is answered with
// no field, its sentence beginning `advisor: ` (the agency's `docs/api.md`, 「roles」).
const AGENT_ROAD_CODES: Readonly<Record<string, string>> = {
  "advisor-refused": "agents.error.advisor_refused",
  "declared-fixed": "own_agents.error.fixed",
  "road-choice-withheld": "own_agents.error.road_withheld"
};
const ADVISOR_REFUSED = "advisor: ";

function agentRoadRefusal(body: RefusalBody): RefusalBody {
  return body.error?.startsWith(ADVISOR_REFUSED) === true ? { ...body, code: "advisor-refused", field: "advisor" } : body;
}

/** Where a change of a row's roads goes: an agent's or a supervisor's list (the agency's `docs/role-agents.md`,
 * 「An agent's roads」, and its `docs/supervisors.md`). */
export type RoadsHolder = { kind: "agent"; name: string } | { kind: "supervisor"; name: string };

/** The roads a holder holds after the change, as the agency answered it, and the place of the one in use, null for
 * an agent's list, which puts no road in use. */
export interface RoadsChanged {
  roads: AgentRoadView[];
  roadInUse: number | null;
}

const roadsChangedOf = (row: Pick<Supervisor, "roads"> & { roadInUse?: number }): RoadsChanged => ({ roads: agentRoadsOf(row.roads), roadInUse: row.roadInUse ?? null });

/** One road added to a holder's list at `position`, last where none is named. */
export async function addRoad(holder: RoadsHolder, road: Schemas["RoadAdd"] & Subagented, madeFor?: H3Event): Promise<RoadsChanged> {
  const answer = holder.kind === "agent"
    ? await agencyCall(agency(madeFor).POST("/role-agents/{agentName}/roads", { params: { path: { agentName: holder.name } }, body: road }), { codes: AGENT_ROAD_CODES, refusal: agentRoadRefusal })
    : await agencyCall(agency(madeFor).POST("/supervisors/{supervisorName}/roads", { params: { path: { supervisorName: holder.name } }, body: road }), { fields: ROAD_REFUSALS });

  return roadsChangedOf(answer);
}

/** The road at `position` of a holder's list changed by the fields named. */
export async function changeRoad(holder: RoadsHolder, position: number, change: Schemas["RoadChange"], madeFor?: H3Event): Promise<RoadsChanged> {
  const answer = holder.kind === "agent"
    ? await agencyCall(agency(madeFor).PATCH("/role-agents/{agentName}/roads/{position}", { params: { path: { agentName: holder.name, position } }, body: change }), { codes: AGENT_ROAD_CODES, refusal: agentRoadRefusal })
    : await agencyCall(agency(madeFor).PATCH("/supervisors/{supervisorName}/roads/{position}", { params: { path: { supervisorName: holder.name, position } }, body: change }), { fields: ROAD_REFUSALS });

  return roadsChangedOf(answer);
}

/** The road at `position` of a holder's list removed. */
export async function removeRoad(holder: RoadsHolder, position: number, madeFor?: H3Event): Promise<RoadsChanged> {
  const answer = holder.kind === "agent"
    ? await agencyCall(agency(madeFor).DELETE("/role-agents/{agentName}/roads/{position}", { params: { path: { agentName: holder.name, position } } }), { codes: AGENT_ROAD_CODES })
    : await agencyCall(agency(madeFor).DELETE("/supervisors/{supervisorName}/roads/{position}", { params: { path: { supervisorName: holder.name, position } } }));

  return roadsChangedOf(answer);
}

/** The road at `position` of a holder's list moved to `to`. */
export async function moveRoad(holder: RoadsHolder, position: number, to: number, madeFor?: H3Event): Promise<RoadsChanged> {
  const answer = holder.kind === "agent"
    ? await agencyCall(agency(madeFor).POST("/role-agents/{agentName}/roads/{position}/move", { params: { path: { agentName: holder.name, position } }, body: { to } }), { codes: AGENT_ROAD_CODES })
    : await agencyCall(agency(madeFor).POST("/supervisors/{supervisorName}/roads/{position}/move", { params: { path: { supervisorName: holder.name, position } }, body: { to } }));

  return roadsChangedOf(answer);
}

/** The road at `position` of a supervisor's list put in use, its place in the list left as it is. */
export async function useRoad(name: string, position: number, madeFor?: H3Event): Promise<RoadsChanged> {
  const answer = await agencyCall(agency(madeFor).POST("/supervisors/{supervisorName}/roads/{position}/use", { params: { path: { supervisorName: name, position } } }));

  return roadsChangedOf(answer);
}

function roleSessionOf(session: Schemas["RoleSession"]): RoleSessionView {
  const context = record(session.context);

  return {
    id: session.id,
    path: session.path,
    provider: session.provider,
    model: session.model,
    effort: session.effort,
    account: session.account,
    openedAt: session.openedAt,
    lastAnsweredAt: session.lastAnsweredAt,
    runs: session.runs,
    contextTokens: number(context.tokens),
    contextShare: number(context.share),
    valid: session.valid
  };
}

/** One page of a role's session history, newest first, the page before the session `before` names. */
export async function readRoleSessions(name: string, before: number | null, limit: number, madeFor: H3Event): Promise<RoleSessionPage> {
  const query = before === null ? { limit } : { before, limit };
  const page = await agencyCall(agency(madeFor).GET("/roles/{roleName}/sessions", { params: { path: { roleName: name }, query } }));

  return { items: page.items.map(roleSessionOf), more: page.more };
}

function checkoutOf(value: unknown): CheckoutView[] {
  const held = record(value);
  const path = text(held.path);

  if (path === null) return [];

  // The job holding it, as the agency answers it: an object of its own, or its fields on the checkout itself.
  const job = held.job === undefined ? held : held.job;
  const holding = record(job);
  const jobId = number(holding.jobId);
  const itemId = number(holding.itemId);
  const role = text(holding.role);

  const name = text(held.name);
  const kind = text(held.kind);

  if (name === null) throw new Error(`the agency answered no \`name\` for the checkout at ${path}`);
  if (kind === null) throw new Error(`the agency answered no \`kind\` for the checkout at ${path}`);

  return [{
    name,
    path,
    nodeName: text(held.nodeName),
    kind,
    job: job === null || (jobId === null && itemId === null && role === null) ? null : { jobId, itemId, role }
  }];
}

function samplingOf(value: unknown): Record<string, number | boolean> {
  const values: Record<string, number | boolean> = {};

  for (const [name, held] of Object.entries(record(value))) {
    if (typeof held === "number" || typeof held === "boolean") values[name] = held;
  }

  return values;
}

// A sampling change as a screen sent it: each setting a number, a switch, or none to give it back to the engine; null
// where any is none of these.
function samplingAsked(value: unknown): Record<string, number | boolean | null> | null {
  const values: Record<string, number | boolean | null> = {};

  for (const [name, held] of Object.entries(record(value))) {
    if (held !== null && typeof held !== "boolean" && (typeof held !== "number" || !Number.isFinite(held))) return null;

    values[name] = held;
  }

  return values;
}

// Every setting a repository's sampling may hold, by its name and bounds, as the agency answers them; one that does not
// read as a setting is left out.
function samplingSettingsOf(value: unknown): GenerationSetting[] {
  return list(value).flatMap((one): GenerationSetting[] => {
    const held = record(one);
    const name = text(held.name);

    if (name === null) return [];
    if (held.switch === true) return [{ name, switch: true }];

    return [{
      name,
      min: number(held.min) ?? 0,
      max: number(held.max),
      ...(held.aboveMin === true ? { aboveMin: true } : {}),
      ...(held.whole === true ? { whole: true } : {})
    }];
  });
}

// A node checkouts list as a screen sent it, whole: each a node and a path or none; null where any is not.
function nodeCheckoutsAsked(value: unknown): NodeCheckoutAsk[] | null {
  if (!Array.isArray(value)) return null;

  const asked = value.map((one): NodeCheckoutAsk | null => {
    const held = record(one);
    const nodeName = text(held.nodeName);

    return nodeName === null || (held.path !== null && held.path !== undefined && typeof held.path !== "string") ? null : { nodeName, path: text(held.path) };
  });

  return asked.every((one) => one !== null) ? (asked as NodeCheckoutAsk[]) : null;
}

/** One repository as the screen reads it. */
export function repositoryViewOf(repository: Repository): RepositoryView {
  return {
    name: repository.name,
    label: repository.label ?? repository.name,
    ownLabel: repository.label,
    icon: repository.icon,
    path: repository.path,
    nodeName: repository.nodeName,
    umbrella: repository.umbrella,
    prefixDocuments: repository.prefixDocuments,
    preamble: repository.preamble,
    rules: repository.rules,
    devCommand: repository.devCommand,
    pin: repository.pin,
    downgradeHeal: repository.downgradeHeal,
    sampling: samplingOf(repository.sampling),
    samplingSettings: samplingSettingsOf(repository.samplingSettings),
    checkouts: repository.checkouts.flatMap(checkoutOf)
  };
}

/** Every repository `listed` keeps of what the agency answers: all of them where none is named. */
export async function readRepositories(listed: (rows: Repository[]) => Repository[], madeFor: H3Event, scope?: OwnerParams): Promise<RepositoryView[]> {
  const page = await agencyCall(scope === undefined ? agency(madeFor).GET("/repositories") : agency(madeFor).GET("/repositories", scoped(scope)));

  return listed(page.items).map(repositoryViewOf);
}

/** A repository's fields as a screen sent them, each of its own shape; null where any is not. */
export function repositoryChangeOf(body: unknown, adding: boolean): Schemas["RepositoryAsk"] | null {
  const held = record(body);
  const change: Schemas["RepositoryAsk"] = {};

  if (adding) {
    if (text(held.name) === null) return null;

    change.name = (held.name as string).trim();

    // Where the row is filed is the agency's judgement of the caller; these only carry a whole number through.
    for (const field of ["ownerAccount", "ownerUnit"] as const) {
      if (!(field in held) || held[field] === undefined || held[field] === null) continue;
      if (!wholeFrom(held[field], 1)) return null;

      change[field] = held[field] as number;
    }
  }

  for (const field of ["label", "path", "nodeName", "preamble", "rules", "devCommand"] as const) {
    if (!(field in held)) continue;
    if (held[field] !== null && typeof held[field] !== "string") return null;

    change[field] = held[field] as string | null;
  }

  if ("umbrella" in held) {
    if (typeof held.umbrella !== "boolean") return null;

    change.umbrella = held.umbrella;
  }

  if ("prefixDocuments" in held) {
    if (!Array.isArray(held.prefixDocuments) || !held.prefixDocuments.every((one) => typeof one === "string")) return null;

    change.prefixDocuments = held.prefixDocuments as string[];
  }

  if ("pin" in held) {
    const pin = held.pin === null ? null : record(held.pin);

    if (pin !== null && (text(pin.provider) === null || text(pin.model) === null)) return null;

    change.pin = pin === null ? null : { provider: pin.provider as string, model: pin.model as string };
  }

  if ("downgradeHeal" in held) {
    if (typeof held.downgradeHeal !== "boolean") return null;

    change.downgradeHeal = held.downgradeHeal;
  }

  if ("sampling" in held) {
    const sampling = samplingAsked(held.sampling);

    if (sampling === null) return null;

    change.sampling = sampling;
  }

  if ("nodeCheckouts" in held) {
    if (adding) return null;

    const checkouts = nodeCheckoutsAsked(held.nodeCheckouts);

    if (checkouts === null) return null;

    change.nodeCheckouts = checkouts;
  }

  if (!adding && Object.keys(change).length === 0) return null;

  return change;
}

// An umbrella left with a node checkout is refused under its switch in words of its own.
const REPOSITORY_FIELDS: Readonly<Record<string, string>> = { umbrella: "agents.error.umbrella_refused" };

export async function addRepository(change: Schemas["RepositoryAsk"], madeFor: H3Event): Promise<RepositoryView> {
  return repositoryViewOf(await agencyCall(agency(madeFor).POST("/repositories", { body: change }), { fields: REPOSITORY_FIELDS }));
}

export async function changeRepository(name: string, change: Schemas["RepositoryAsk"], madeFor: H3Event): Promise<RepositoryView> {
  return repositoryViewOf(
    await agencyCall(agency(madeFor).PATCH("/repositories/{repositoryName}", { params: { path: { repositoryName: name } }, body: change }), { fields: REPOSITORY_FIELDS })
  );
}

// A repository is removed by the administrator alone, in the agency's two calls (its `docs/repositories.md`,
// 「Removing a repository」): the first answers what the removal would take and a confirmation, the second names it. A
// job holding a checkout refuses either call, a confirmation that no longer stands for this removal is refused, and a
// caller the agency will not let remove a repository is told the administrator's account alone may.
const REPOSITORY_REMOVAL_CODES: Readonly<Record<string, string>> = {
  conflict: "agents.error.repository_delete_refused",
  "confirmation-mismatch": "agents.error.repository_confirmation_stale",
  "removal-withheld": "agents.error.repository_removal_withheld"
};

/** What removing `name` would take, and the confirmation its second call names (the agency's
 * `docs/repositories.md`, 「Removing a repository」). This call removes nothing and answers 428 with the removal; every
 * other answer is the agency's own refusal, or an answer the console has no confirmation to read out of. */
export async function readRepositoryRemoval(name: string, madeFor: H3Event): Promise<RepositoryRemovalView> {
  const asked = await agencyAnswer(agency(madeFor).DELETE("/repositories/{repositoryName}", { params: { path: { repositoryName: name } } }));

  if (asked.response.status !== 428) {
    await agencyCall(Promise.resolve(asked), { codes: REPOSITORY_REMOVAL_CODES });

    throw fail(502, wording("agents.error.repository_removal_read_failed"));
  }

  const held = record(asked.error);
  const confirmation = text(held.confirmation);
  const expiresAt = number(held.expiresAt);

  if (confirmation === null || expiresAt === null) throw fail(502, wording("agents.error.repository_removal_read_failed"));

  return { repositoryName: text(held.repositoryName) ?? name, checkouts: list(held.checkouts).flatMap(checkoutOf), confirmation, expiresAt };
}

/** `name` removed, with the confirmation the removal's first call answered for it, carried to the agency in its
 * second call's query — the route the published client names no confirmation for (the agency's
 * `docs/repositories.md`, 「Removing a repository」). */
export async function removeRepository(name: string, confirmation: string, madeFor: H3Event): Promise<void> {
  await agencyRoute("DELETE", `/repositories/${encodeURIComponent(name)}?confirmation=${encodeURIComponent(confirmation)}`, undefined, { codes: REPOSITORY_REMOVAL_CODES }, madeFor);
}

/** The rooms a supervisor's rounds went into, the latest first, each with its latest run there (the agency's `docs/api.md`,
 * 「supervisors」). */
export async function readSupervisorRooms(name: string, madeFor: H3Event): Promise<SupervisorRoomView[]> {
  const page = await agencyCall(agency(madeFor).GET("/supervisors/{supervisorName}/rooms", { params: { path: { supervisorName: name } } }));

  return page.items.map((room) => ({ chatId: room.roomId, runs: room.runs, lastRun: room.lastRunUnit, lastStartedAt: room.lastStartedAt, lastFinishedAt: room.lastFinishedAt }));
}

/** Whether a supervisor's road can take a send now, as a send's start judges it, with the agency's sentence for why where
 * it cannot (the agency's `docs/api.md`, 「supervisors」). */
export async function readSupervisorRoadState(name: string, madeFor: H3Event): Promise<SupervisorRoadStateView> {
  const road = await agencyCall(agency(madeFor).GET("/supervisors/{supervisorName}/road", { params: { path: { supervisorName: name } } }));

  return { answers: road.answers, reason: text(road.reason) };
}

/** The nodes the agency places jobs on, in the node list's order, each by its label and how it is reached in the pack's
 * words (the agency's `docs/work-nodes.md`, 「Which nodes take jobs」). */
export async function readWorkNodes(): Promise<WorkNodeView[]> {
  const page = await agencyCall(agency().GET("/nodes"));

  return page.items.filter((node) => node.takesJobs).map((node) => ({ name: node.name, label: node.label === "" ? node.name : node.label, kind: nodeKindWord(node.kind) }));
}

// How a node is reached, in the pack's words: SSH, or the hub's own word for a node reached through one, which the agency
// calls `jake`.
function nodeKindWord(kind: string): string {
  if (kind === "ssh") return wording("hardware.label.kind_ssh");
  if (kind === "jake") return wording("hardware.label.kind_hub");

  return wording("agents.label.unknown_code", { code: kind });
}

/** The name a route's path names, or a refusal where it names none. */
export function axisName(value: string | undefined): string {
  const name = (value ?? "").trim();

  if (name === "") throw fail(400, wording("common.error.bad_action"));

  return name;
}

/** The confirmation a removal's second call names, read from its query; a removal asked with none confirms nothing and
 * is refused, since only the read of a removal answers one (the agency's `docs/repositories.md`,
 * 「Removing a repository」). */
export function removalConfirmation(madeFor: H3Event): string {
  const asked = getQuery(madeFor).confirmation;

  if (typeof asked !== "string" || asked.trim() === "") throw fail(400, wording("agents.error.repository_removal_unconfirmed"));

  return asked.trim();
}
