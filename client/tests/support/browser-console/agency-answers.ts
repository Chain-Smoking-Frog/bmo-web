// What the agency's stand-in keeps and answers, resource by resource.

import { ASKED_RUN } from "../asked-run";
import { HARNESS_SCREEN_UNITS } from "../harness-screens";
import { LINE_AT, UNREAD_CHAT } from "./rooms";
import { state, TOKEN } from "./state";

// The nodes each account reaches, as the agency's `GET /person-nodes` answers them across every account (its
// docs/api.md): no fixture account holds a record.
export const personNodes: { ownerAccount: string; node: string; own: boolean; coOwned: boolean; default: boolean; setAt: number; linked: boolean }[] = [];
// The account whose own node the agency's stand-in supplies no agent on, so its table stands empty.
export let ownNoneAccount: string | null = null;

// The fixture accounts that administer, by their users, and the member who would hold a Claude login of their own: the
// agency answers a person their own logins alone (its `docs/api.md`, 「accounts」), and an administrator the platform's.
export const adminUsers = new Set<string>();
let usageMember: string | null = null;
export let reachPerson: number | null = null;

export const AGENTS_SUBJECT_SUPERVISORS = [
  { name: "subject-seeded", label: "Subject Seeded", seeded: true },
  { name: "subject-spare-1280", label: "Subject Spare 1280", seeded: false }
] as const;
export const supervisorsGone = new Set<string>();

export function subjectSupervisors(): Record<string, unknown>[] {
  if (state.agentsSubject === null) return [];

  return AGENTS_SUBJECT_SUPERVISORS.filter((one) => !supervisorsGone.has(one.name)).map((one) => supervisor(one.name, one.label, { ownerAccount: state.agentsSubject, seeded: one.seeded }));
}

// Every fixture room stands under a number of its own: the receiver's stand-in answers a room's reads by its number, so
// two rooms on one number would hand one of them the other's line. The harness refuses to stand where two share one.
// The number a member's own item stands under: past every item the console's board reads, the account added to it.
export const OWN_ITEM_BASE = 900_000;

// A member's own item as bmo-job holds it, labelled with the account whose supervisor filed it.
export function ownItem(account: number): Record<string, unknown> {
  return {
    id: OWN_ITEM_BASE + account,
    title: `Own item of ${account}`,
    brief: "A member's own item.",
    goal: null,
    background: null,
    conversation: [],
    state: "open",
    queueName: "todo",
    position: 1,
    priority: 0,
    assigneeName: null,
    requesterName: null,
    scope: null,
    labels: { account: String(account) },
    approvals: [{ kind: "approval", callerName: "chat", at: Date.now() }],
    mergedInto: null,
    leaseId: null,
    hold: null,
    noticesOff: null,
    raisedBy: null,
    rejections: 0,
    createdAt: Date.now(),
    changedAt: Date.now(),
    endedAt: null
  };
}

// The account of a person whose own gateway road and Claude account the supply pages show (docs/web.md, 「System and
// organisation」, the supply tab), and the seat whose run and session stand under it.
export const ACTIVITY_AGENT = "scout-12";
export const activity = { account: 0 };

// The Claude accounts the agency holds, with what each has left (docs/web.md, 「System and organisation」, the providers tab):
// two accounts on, one with a weekly window nearly spent and one with both windows, a third off, and a fourth whose CLI
// was never signed in on the agency's machine; the provider list
// beside them keeps a road with a balance and a request allowance. A fifth belongs to the activity person,
// the rest to the platform.
export function usageFallback(): Record<string, unknown> {
  const now = Math.floor(LINE_AT / 1000);
  const account = (id: string, name: string, place: number, over: Record<string, unknown> = {}) => ({
    id, name, place, enabled: true, credentialKind: "directory", credentialPath: `/srv/claude/${id}`, login: "standing", loginEndsAt: null,
    restUntil: null, ...over
  });

  return {
    active: { provider: "claude-code", account: "acct-b", accountName: "claude-02", accounts: 2, session: null, week: null, balance: null },
    routes: [{ name: "claude-code", label: "Claude Code" }],
    accounts: [
      account("acct-a", "claude-01", 1, { restUntil: now + 2 * 86_400 }),
      account("acct-b", "claude-02", 2),
      account("acct-c", "claude-03", 3, { enabled: false }),
      account("acct-d", "claude-04", 4, { login: "none" }),
      account("acct-e", "claude-05", 5, { userId: activity.account })
    ]
  };
}

// The model gateway's members (the agency's `docs/api.md`, 「providers, models and model files」): the DeepSeek road's
// two, both the activity person's, so the road is theirs alone, and the registered road's one, the platform's.
export function gatewayMembers(): Record<string, unknown> {
  const member = (name: string, road: string, provider: string, account: number | null) => ({ name, road, label: name, provider, account });

  return {
    items: [
      member("deepseek-pro", "deepseek", "deepseek", activity.account),
      member("deepseek-flash", "deepseek", "deepseek", activity.account),
      member("model-a", "registered", "openai", null)
    ]
  };
}

// Whether an agency call is a person's own logins alone: a person's who does not administer, or anyone's read asked
// `owned`, which holds what the relations say they own and nothing the administrator sees besides.
export function personAsking(request: Request): string | null {
  const asker = request.headers.get("owner-key");
  const owned = new URL(request.url).searchParams.get("owned") === "true";

  return asker !== null && (owned || !adminUsers.has(asker)) ? asker : null;
}

// A person's own Claude logins as the agency answers them, under the names it gives a person's: their account in front
// and their own number after (the agency's docs/supply.md), one of them addressed by an id its name does not repeat, as
// a login the agency named before it named a person's so. The usage member holds two, and anyone else none.
export function ownLogins(person: string): { id: string; name: string; session: number; week: number }[] {
  return person === usageMember
    ? [
        { id: `u${person}-claude-01`, name: `u${person}-claude-01`, session: 0.4, week: 0.7 },
        { id: "claude-09", name: `u${person}-claude-02`, session: 0.1, week: 0.2 }
      ]
    : [];
}

export function usageAccounts(person: string | null = null): Record<string, unknown> {
  const now = Math.floor(LINE_AT / 1000);
  const window = (name: string, utilization: number, resetsIn: number) => ({ name, utilization, resetsAt: now + resetsIn, seenAt: now, durationMinutes: null, limitName: null });

  if (person !== null) {
    return {
      items: ownLogins(person).map((one) => ({ id: one.id, provider: "claude-code", userId: Number(person), session: window("five_hour", one.session, 3_600), week: window("seven_day", one.week, 3 * 86_400) })),
      more: false
    };
  }

  return {
    items: [
      { id: "acct-a", provider: "claude-code", session: null, week: window("seven_day", 0.97, 2 * 86_400 + 3_600) },
      { id: "acct-b", provider: "claude-code", session: window("five_hour", 0.25, 2 * 3_600), week: window("seven_day", 0.16, 6 * 86_400) },
      { id: "acct-c", provider: "claude-code", session: null, week: window("seven_day", 0.5, 86_400) },
      { id: "acct-e", provider: "claude-code", userId: activity.account, session: window("five_hour", 0.7, 3_600), week: window("seven_day", 0.45, 4 * 86_400) }
    ],
    more: false
  };
}
// The activity person's run, ended an hour after it began, and its seat's session in the room they read.
export function activityRun(): Record<string, unknown> {
  return { id: 9_005_001, name: "scheduled-check", agentName: ACTIVITY_AGENT, startedAt: LINE_AT - 3_600_000, endedAt: LINE_AT - 3_540_000, roomId: UNREAD_CHAT, state: "closed", outcome: "ok" };
}

export function activitySession(): Record<string, unknown> {
  return { id: "session-activity", agentName: ACTIVITY_AGENT, scope: "room", roomId: UNREAD_CHAT, provider: "claude-code", model: "claude-sonnet-5", context: { carried: 12_000, window: 200_000 } };
}

// One supervisor as the agency's supervisor resource serves it: the default answerer, whose sends its window makes, and
// a supervisor of the room scope, whose sends its settings' pieces make.
// The owner parameters of a scoped list read by the agency's stand-in (its `docs/api.md`, 「Who a caller acts for」,
// as the agency really reads them): one account, or one unit and — where the read asks for the subtree — every unit
// under it, taken from the account service in the platform administrator's name.
export function ownerAsked(request: Request): { account: number | null; unit: number | null; subtree: boolean } {
  const said = new URL(request.url).searchParams;
  const whole = (value: string | null): number | null => (value !== null && /^[1-9][0-9]*$/.test(value) ? Number(value) : null);

  return { account: whole(said.get("ownerAccount")), unit: whole(said.get("unit")), subtree: said.get("unitSubtree") === "true" };
}

// The units a scoped list reaches, read as the reader the request names, as the agency reads them, the administrator
// standing in where it names none: a reader is answered the units below one only where they head it.
export async function unitSpan(unit: number, subtree: boolean, request: Request): Promise<Set<number>> {
  const reader = request.headers.get("owner-key") ?? (state.adminUser === null ? null : String(state.adminUser));

  if (!subtree || state.accountService === "" || reader === null) return new Set([unit]);

  const listed = await fetch(`${state.accountService}/units/${unit}/subtree`, { headers: { authorization: `Bearer ${TOKEN}`, "owner-key": reader } }).catch(() => null);

  if (listed === null || !listed.ok) return new Set([unit]);

  const { units } = (await listed.json()) as { units: { id: number }[] };

  return new Set(units.map((one) => one.id));
}

export function supervisor(name: string, label: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return onItsRoad({
    name, label, ownerAccount: null, aliases: null, icon: null, sessionScope: "room", promptShape: "pieces",
    brainFolder: `agents/${name}`, repository: "repo-a", provider: "claude-code", model: "claude-opus-5-5", effort: "high", thinking: null,
    answerTokens: null, warming: { "claude-code": true, deepseek: false }, foldRatio: 0.8, gates: null, voice: null, sampling: null, seeded: false,
    resetPoint: null, researchRoad: { kind: "agent" }, ...extra
  });
}

// A row's list as the agency answers it: the one road its own fields name, in use, or none.
function onItsRoad(row: Record<string, unknown>): Record<string, unknown> {
  const { provider, model, effort, thinking, answerTokens, advisor = null } = row;

  return { ...row, roads: provider === null ? [] : [{ provider, account: null, model, effort, thinking, answerTokens, advisor }], roadInUse: 0 };
}

// What the tests changed of a supervisor through the agency's `PATCH /supervisors/{name}`, laid over the row the
// stand-in serves, so a road changed on the screen is read back as changed.
const supervisorChanges = new Map<string, Record<string, unknown>>();

// The supervisors the stand-in holds: the default answerer, whose sends its window makes, and a supervisor of the room
// scope, whose sends its settings' pieces make, each with what the tests changed of it. They are the deployment's own,
// which the agency files under the administrator's account (its `docs/role-agents.md`, 「What an agent is」); every
// fixture login is a platform administrator, so each is filed under the administrator asking, the first fixture
// account where the read names none.
export function heldSupervisor(name: string, request?: Request): Record<string, unknown> {
  const base = name === "agent-c"
    ? supervisor("agent-c", "Agent C", { foldRatio: 0.85, provider: "deepseek", model: "deepseek-v4-pro", effort: null })
    : supervisor(name, name === "agent-a" ? "Agent A" : name, { sessionScope: "agent", promptShape: "window" });

  return onItsRoad({ ...base, ownerAccount: administratorAsking(request), ...supervisorChanges.get(name) });
}

// The administrator a read is made for: the account its `Owner-Key` names, else the first fixture account.
function administratorAsking(request?: Request): number | null {
  const key = request?.headers.get("owner-key") ?? null;

  return key !== null && /^[1-9][0-9]*$/.test(key) ? Number(key) : state.adminUser;
}

// A repository or role agent the stand-in keeps under no account and no unit, as the agency files the deployment's
// own: under the administrator asking, the first fixture account where the read names none, since a row of neither is
// nobody's and no list names it (docs/web.md, 「Access」).
export function filedUnderAdministrator(row: Record<string, unknown>, request: Request): Record<string, unknown> {
  const filed = (row.ownerAccount ?? null) !== null || (row.ownerUnit ?? null) !== null;

  return filed ? row : { ...row, ownerAccount: administratorAsking(request) };
}

// A supervisor's change as the agency takes it (its docs/api.md, 「supervisors」): a body naming an order, a quota share
// or a forced provider is refused, and a changed provider or model drops the effort, thinking, answer ceiling and
// advisor the body does not name.
export async function changeSupervisor(name: string, request: Request): Promise<Response> {
  const body = (await request.json()) as Record<string, unknown>;
  const gone = ["order", "quotaShare", "active"].find((field) => field in body);

  if (gone !== undefined) return Response.json({ code: "unknown-field", field: gone, error: `The field ${gone} is not taken.` }, { status: 400 });

  const held = heldSupervisor(name, request);
  const roadMoved = ("provider" in body && body.provider !== held.provider) || ("model" in body && body.model !== held.model);
  const dropped = roadMoved ? { effort: null, thinking: null, answerTokens: null, advisor: null } : {};

  supervisorChanges.set(name, { ...supervisorChanges.get(name), ...dropped, ...body });

  return Response.json(heldSupervisor(name, request));
}

// A role's agents as the agency's role resource serves them: `count` seats of the role on one road, or on none where
// the road is null, the first `carrying` of them with a run let in.
function seats(role: string, count: number, road: [string, string, string | null] | null, carrying = 0): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, index) => ({
    name: `${role}-${String(index + 1).padStart(2, "0")}`, role, provider: road?.[0] ?? null, model: road?.[1] ?? null, effort: road?.[2] ?? null, thinking: null,
    answerTokens: null, enabled: true, position: index + 1, keepsCache: false, sessions: "keep", foldRatio: null, prompt: null, bundles: null, skills: null,
    followsSupervisor: road === null, carries: index < carrying
  }));
}

// One role as the agency's role resource serves it, with its agents and how many of its runs go and wait: two seats on
// one road where it names no agents of its own.
function role(name: string, label: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const agents = (extra.agents as Record<string, unknown>[] | undefined) ?? seats(name, 2, ["claude-code", "claude-sonnet-5", "medium"]);

  return {
    name, code: name, label, prompt: null, description: null, providerPrompts: {}, promptFollowsRelease: true, promptDiffersFromRelease: false, providerPromptsFollowing: [], providerPromptsDiffering: [], bundles: [{ name: "web.read", code: "web-read", label: "Web reading" }],
    line: "worker", maxConcurrent: agents.filter((one) => one.enabled === true).length, followsSupervisor: agents.length > 0 && agents.every((one) => one.provider === null),
    running: 0, waiting: 0, provider: agents.length === 0 ? null : "claude-code", waitingFor: null, ...extra, agents
  };
}

// One repository as the agency's repository resource serves it, with its checkouts and the job holding one.
export function repository(name: string, label: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name, label, icon: null, ownerAccount: null, path: `/srv/checkouts/${name}`, nodeName: null, umbrella: false,
    prefixDocuments: [], preamble: null, rules: null, devCommand: null, pin: null, downgradeHeal: true, sampling: null,
    samplingSettings: [
      { name: "temperature", min: 0, max: 2 }, { name: "top_p", min: 0, max: 1, aboveMin: true }, { name: "top_k", min: 0, max: null, whole: true },
      { name: "preserve_thinking", switch: true }
    ],
    checkouts: [{ name, path: `/srv/checkouts/${name}`, nodeName: null, kind: "base", job: null }], ...extra
  };
}

const platformItem = (kind: string, name: string, description: string, fields: Record<string, unknown>) =>
  ({ kind, name, title: null, titles: {}, description, descriptions: {}, app: null, source: "agency", maker: "agency", repository: null, plugin: null, holds: [], system: false, users: [], supervisors: null, ...fields });
export const platformItems = [
  platformItem("tool", `${HARNESS_SCREEN_UNITS[1]}/send`, "Sends a letter to the person named.", { title: "Send", app: HARNESS_SCREEN_UNITS[1], source: "tool-host", maker: HARNESS_SCREEN_UNITS[1], users: [{ kind: "role", name: "worker", label: null }] }),
  platformItem("tool", "system-clock", "Reads the clock.", { system: true }),
  platformItem("app", HARNESS_SCREEN_UNITS[1], "Keeps letters and sends them.", { title: "Post", app: HARNESS_SCREEN_UNITS[1], source: "extension", maker: "publisher-a", plugin: "publisher-a-post", holds: [{ kind: "mcp", name: "post-files" }] }),
  platformItem("skill", "writing-plainly", "Read before writing any text a person reads: it lists the habits that make a text read as machine written, in every language the console speaks.", { title: "Writing plainly", users: [{ kind: "supervisor", name: "agent-a", label: "Agent A" }, { kind: "agent", name: "agent-b", label: null }] })
];

// The repositories the agency keeps: one a job holds a checkout of, with a support checkout and a node checkout; one
// pinned; one standing on a node; and an umbrella, which takes no node checkouts. A repository added through the
// agency's route stands beside them, and a confirmed removal takes it away — the list is what the store holds, read
// again after each call (tests/browser/agents-repository-removal.test.ts).
export const agencyRepositories = new Map<string, Record<string, unknown>>(
  [
    repository("repo-a", "Repository A", {
      prefixDocuments: ["docs/a.md"],
      checkouts: [
        { name: "repo-a", path: "/srv/checkouts/repo-a", nodeName: null, kind: "base", job: { jobId: 7, itemId: 12, role: "worker" } },
        { name: "repo-a-w2", path: "/srv/checkouts/repo-a-w2", nodeName: null, kind: "support", job: null },
        { name: "repo-a@node-a", path: "/srv/node-a/checkouts/repo-a-node-a", nodeName: "node-a", kind: "node", job: null }
      ]
    }),
    repository("repo-b", "Repository B", { pin: { provider: "registered", model: "model-a" }, downgradeHeal: false, sampling: { temperature: 0.6, preserve_thinking: true } }),
    repository("repo-c", "Repository C", { nodeName: "node-a" }),
    repository("repo-u", "Repository U", { umbrella: true })
  ].map((one) => [String(one.name), one] as const)
);

export function heldRepositories(): Record<string, unknown>[] {
  return [...agencyRepositories.values()];
}

// The confirmations a removal's first call answered and no second call has used yet, by token, each standing for one
// repository and the checkouts the first call listed (the agency's `docs/repositories.md`, 「Removing a repository」).
export const removalConfirmations = new Map<string, { repository: string; checkouts: unknown }>();

// One provider as the agency's provider resource serves it, with its switch, its lines and its quota.
export function provider(name: string, label: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name, code: name, label, enabled: true, registered: false, coworker: true, gateway: false, ownersEngine: true, lines: ["chat", "worker", "search", "browse"],
    quota: { left: 0.6, window: "week", balance: null, resetsAt: null }, reason: null, reasonCode: null, foldRatioDefault: 0.85,
    takesAdvisor: false, advisorWords: [], builtIn: true, road: name, protocol: "openai", addresses: null, models: null, ...extra
  };
}

// The custom providers the agency's stand-in keeps, in the order they were added (the agency's docs/providers.md):
// each on the registry's road, its addresses and the models it lists its own, added, changed field by field and
// removed as the agency does; an address not ending with its protocol's path is refused under the addresses.
export const customProviders = new Map<string, Record<string, unknown>>();

export function customProvider(body: Record<string, unknown>, held: Record<string, unknown> | null): Record<string, unknown> {
  const listed = (keys: unknown) => (Array.isArray(keys) ? keys : []).map((key) => ({ key: String(key), label: `Model ${String(key)}`, model: String(key), contextTokens: 8_192, answerTokens: 4_096, thinking: false }));
  const name = String(held?.name ?? body.name);

  return {
    ...provider(name, String(body.label ?? held?.label ?? name), { registered: true, gateway: true, quota: null }),
    ...(held ?? {}),
    ...("label" in body && body.label !== null ? { label: body.label } : {}),
    builtIn: false,
    road: "registered",
    protocol: body.protocol ?? held?.protocol,
    keyFile: "keyFile" in body ? body.keyFile : (held?.keyFile ?? null),
    addresses: body.addresses ?? held?.addresses,
    models: "models" in body ? listed(body.models) : held?.models,
    enabled: body.enabled ?? held?.enabled ?? true
  };
}

export function customRefusal(body: Record<string, unknown>): Response | null {
  const addresses = Array.isArray(body.addresses) ? (body.addresses as { url?: unknown }[]) : [];
  const path = body.protocol === "anthropic" ? "/v1/messages" : "/chat/completions";
  const at = addresses.findIndex((one) => !String(one.url ?? "").endsWith(path));

  return at === -1 ? null : Response.json({ code: "bad-request", error: "an address ends with its protocol's path", field: `addresses[${at}].url` }, { status: 400 });
}

// The platform's windows of peak hours the agency's stand-in keeps (the agency's docs/peak-hours.md). Each one's
// occurrence is read on UTC's clock from a fixed Monday, so a test writes its windows in UTC.
export function peakWindow(body: Record<string, unknown>, id: unknown = ++state.peakIds): Record<string, unknown> {
  const monday = (clock: unknown) => Date.parse(`2030-01-07T${String(clock)}:00Z`) / 1000;
  const startsAt = monday(body.starts);
  const endsAt = monday(body.ends);

  return { ...body, id, startsAt, endsAt: endsAt > startsAt ? endsAt : endsAt + 86_400 };
}

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
state.platformPeaks = [
  { providers: ["deepseek"], starts: "01:00", ends: "04:00" },
  { providers: ["claude-code", "deepseek"], starts: "06:00", ends: "10:00" },
  { providers: null, starts: "12:00", ends: "13:00" }
].map((one) => peakWindow({ ...one, days: EVERY_DAY, timezone: "UTC" }));

export const coversProvider = (window: Record<string, unknown>, name: string): boolean => window.providers === null || (window.providers as string[]).includes(name);

// One list of windows written as the routes under `root` write it: the answer, and the list after it.
export async function peakWrite(held: Record<string, unknown>[], id: string | undefined, request: Request): Promise<{ held: Record<string, unknown>[]; answer: Response }> {
  if (request.method === "DELETE") return { held: held.filter((one) => one.id !== Number(id)), answer: new Response(null, { status: 204 }) };

  const body = (await request.json()) as Record<string, unknown>;

  if (id === undefined) {
    const added = peakWindow(body);

    return { held: [...held, added], answer: Response.json(added, { status: 201 }) };
  }

  const window = peakWindow(body, Number(id));

  return { held: held.map((one) => (one.id === window.id ? window : one)), answer: Response.json(window) };
}

// The credentials a road may name, as the agency answers them (its `docs/api.md`, 「The credentials a road may name」):
// for a person, a Claude login and two DeepSeek keys of their own, the second switched off, and a unit's DeepSeek key
// their supply order keeps them off, read for the caller or the person `account` names; with `unit`, that unit's one
// key, open.
const CREDENTIAL_UNIT = 4_101;

export function credentialsAnswer(request: Request): Record<string, unknown> {
  const unit = Number(new URL(request.url).searchParams.get("unit") ?? "");
  const person = Number(new URL(request.url).searchParams.get("account") ?? "") || Number(request.headers.get("owner-key") ?? "") || null;
  const item = (reference: string, provider: string, kind: string, name: string | null, place: number, state: string, owner: Record<string, unknown>, closed: string | null = null) => ({
    reference, provider, kind, name, place, state, ownerAccount: null, ownerUnit: null, ...owner, closed
  });
  const ofUnit = { owner: "unit", ownerUnit: CREDENTIAL_UNIT };

  // A unit's read answers the keys its own supply holds; a person's, their logins and keys beside the sample rows.
  if (Number.isInteger(unit) && unit > 0) {
    const keys = (unitSupply.get(unit) ?? []).map((one, at) => item(one.id.replace("-", ":"), one.road, "key", null, at + 1, one.enabled ? "open" : "off", { owner: "unit", ownerUnit: unit }));

    return { holder: "unit", account: null, unit, units: [unit], order: null, items: keys };
  }

  const own = { owner: "person", ownerAccount: person };
  const logins = ownLogins(String(person)).map((one, at) => item(one.id, "claude-code", "directory", one.name, at + 1, "open", own));
  const added = (personalKeys.get(String(person)) ?? []).map((one, at) => item(`key:${String(one.id)}`, String(one.road), "key", null, at + 1, one.enabled === false ? "off" : "open", own));

  return {
    holder: "person", account: person, unit: null, units: [CREDENTIAL_UNIT], order: ["personal"],
    items: [
      item("acct-cred-a", "claude-code", "directory", "claude-01", 1, "open", own),
      item("key:41", "deepseek", "key", null, 1, "open", own),
      item("key:42", "deepseek", "key", null, 2, "off", own),
      item("key:43", "deepseek", "key", null, 1, "open", ofUnit, "the road names key:43, whose source organisation the person's supply order does not hold"),
      ...logins,
      ...added
    ]
  };
}

// The roads of the agent whose roads name credentials, kept as the agency keeps them: a road's credential changed one
// at a time, a reference the caller may not name on that road's provider refused as the agency refuses it.
export const CREDENTIAL_AGENT = "keyed-01";
export const credentialRoads = [
  { provider: "claude-code", account: null as string | null, model: "claude-opus-5-5", effort: "high", thinking: null, answerTokens: null, advisor: null },
  { provider: "deepseek", account: null as string | null, model: "deepseek-flash", effort: null, thinking: null, answerTokens: null, advisor: null }
];

export const ROLES = [
  role("worker", "Worker", { running: 2, waiting: 1, agents: seats("worker", 3, ["claude-code", "claude-opus-5-5", "high"], 2) }),
  role(ASKED_RUN.role, "Seeker", { running: 1, agents: seats(ASKED_RUN.role, 2, null, 1) }),
  role("producer", "Producer", { agents: [] }),
  role("builder", "Builder", { agents: seats("builder", 8, ["claude-code", "claude-sonnet-5", "medium"]) }),
  role("scout", "Scout", { agents: seats("scout", 12, ["claude-code", "claude-sonnet-5", "medium"]).map((one) => ({ ...one, sessions: "fresh" })) }),
  role("voyager", "Voyager", { line: "search", bundles: [{ name: "web.sites", code: "web-sites", label: "Site tools" }], agents: seats("voyager", 4, ["claude-code", "claude-sonnet-5", "medium"]) })
];

// One model file as the agency's model resource serves it, and the catalogue as a whole.
export function catalogueEntry(name: string, engine: string, registration: string): Record<string, unknown> {
  return {
    name, label: `Entry ${name}`, file: `${name}.gguf`, bytes: 1_000_000_000, sha256: "a".repeat(64),
    source: "https://example.invalid/model.gguf", engine, registration, nodes: ["node-a"], note: null,
    thinking: false, temperature: 0.7, topP: 0.9, presencePenalty: 0, maxTokens: 4_096, serving: false
  };
}

// The registered models and model files the agency's stand-in holds, so the two model sections of the
// agents screen render their lists and their changes as they would against the service.
export const models = new Map<string, Record<string, unknown>>([
  ["model-a", { key: "registered::model-a", name: "model-a", provider: "registered", model: "model-a-7b", cardService: null, roleFiles: false, tier: null, healthy: true, lastAnsweredAt: null, usedBy: ["repository repo-b"] }],
  ["model-b", { key: "registered::model-b", name: "model-b", provider: "registered", model: "model-b-7b", cardService: "service-b", roleFiles: true, tier: null, healthy: false, lastAnsweredAt: null, usedBy: [] }]
]);
// The agency's own settings, so the providers tab reads and changes the secrets its tools read, the deploy queue's
// flush minutes and the queue notices' spans and sizes; a secret whose name starts with `refused-` is refused as the
// agency refuses a name, and a figure that is no positive whole number or one below its least as it refuses them, each
// naming the field it was asked for. A figure set to null reads as its default.
const POLICY_FLUSH_MINUTES = 60;
export const FIGURE_SETTINGS: Record<string, { byDefault: number | null; least: number }> = {
  deployFlushMinutes: { byDefault: POLICY_FLUSH_MINUTES, least: 1 },
  standingMostItems: { byDefault: null, least: 1 },
  standingFreshSeconds: { byDefault: 300, least: 1 },
  noticeRetellSeconds: { byDefault: 300, least: 5 },
  noticeOweGraceSeconds: { byDefault: 120, least: 31 },
  waitRetellSeconds: { byDefault: 900, least: 1 },
  waitRaiseSeconds: { byDefault: 3600, least: 1 },
  startingSeconds: { byDefault: 900, least: 1 },
  deployStaleMinutes: { byDefault: 360, least: 1 },
  deployJournalLines: { byDefault: 20, least: 1 }
};
export const agencySettings: Record<string, unknown> = {
  researchSupervisor: null,
  downgradeReturn: null,
  deepseekCardSecret: null,
  deepseekLoginSecret: null,
  ...Object.fromEntries(Object.entries(FIGURE_SETTINGS).map(([field, { byDefault }]) => [field, byDefault]))
};
export const entries = new Map<string, Record<string, unknown>>([
  ["entry-a", catalogueEntry("entry-a", "engine-a", "model-a")],
  ["entry-b", catalogueEntry("entry-b", "engine-b", "model-b")]
]);
export const uses: Record<string, unknown>[] = [];

export const catalogueView = () => ({ entries: [...entries.values()], uses });

// A unit's own supply as the agency's stand-in keeps it, by unit (the agency's `docs/api.md`, 「accounts, rest and
// usage」): open for every unit, its items added, switched and removed as the agency keeps them.
const unitSupply = new Map<number, { id: string; road: string; secret: string; enabled: boolean; refusedAt: number | null }[]>();
let unitSupplyNext = 1;
// The user who owns the BMO the deployment's own read of the supervisors holds; no fixture account does.
export let ownedBmo: number | null = null;
// The repositories units own, by name, as the agency's stand-in keeps them.
export const unitRepositories = new Map<string, Record<string, unknown>>();
// The people the agency's stand-in answers as able to run on their own supply alone, holding none of their own.
export const ownSupplyOnly = new Set<string>();
// The people who may add a local AI of their own, their chain allowing it and a PC of theirs reached, and the local AIs
// each keeps, by the name they gave it (the agency's `docs/supply.md`, 「A person's local AI」).
export const localAiOwners = new Set<string>();
export const localAis = new Map<string, Record<string, unknown>[]>();
// The address a local AI standing in answers at, as a person's PC reaches it; any other the PC does not reach.
const LOCAL_AI_HOST = "localhost:11434";

// Whether an address is the local AI standing in.
export function localAiAnswers(url: unknown): boolean {
  if (typeof url !== "string") return false;

  try {
    return new URL(url).host === LOCAL_AI_HOST;
  } catch {
    return false;
  }
}
// Each person's own gateway keys as the agency's stand-in keeps them, by their owner key: a person holding one holds
// supply of their own that is on.
export const personalKeys = new Map<string, Record<string, unknown>[]>();
// The administrator the stand-in answers a platform with no working source: every provider but Claude Code unable to
// answer, and no Claude account (docs/web.md, 「The start guide」).
export let guideAdministrator: string | null = null;

export async function organisationSupplyAnswer(path: string, request: Request): Promise<Response | null> {
  const named = /^\/organisation-supply\/(\d+)(?:\/([^/]+))?$/.exec(path);

  if (named === null) return null;

  const unit = Number(named[1]);
  const items = unitSupply.get(unit) ?? [];
  const page = () => Response.json({ unit, open: true, items });

  unitSupply.set(unit, items);

  if (named[2] === undefined && request.method === "GET") return page();
  if (named[2] === undefined && request.method === "POST") {
    const body = (await request.json()) as { road: string; secret: string };
    const item = { id: `key-${unitSupplyNext++}`, road: body.road, secret: body.secret, enabled: true, refusedAt: null };

    items.push(item);

    return Response.json(item, { status: 201 });
  }

  const at = items.findIndex((one) => one.id === decodeURIComponent(named[2] ?? ""));

  if (at < 0) return Response.json({ code: "unknown-supply", error: "no such supply" }, { status: 404 });
  if (request.method === "PATCH") {
    items[at]!.enabled = ((await request.json()) as { enabled: boolean }).enabled;

    return page();
  }
  if (request.method === "DELETE") {
    items.splice(at, 1);

    return new Response(null, { status: 204 });
  }

  return null;
}

// The declarations as the agency's stand-in keeps them (the agency's `docs/api.md`, 「declarations」): each link's —
// a unit's, or the platform's where none is named — added, changed and removed, every caller answered as speaking
// for the link, a new one named as the agency names it, each holding the groups its people may not change and whether
// it locks its role. A unit's declaration or change of a role a platform declaration locks is refused 403
// `declaration-locked`; the stand-in reads no unit's links above, so the platform's lock is the one it holds to.
const DECLARATION_GROUPS = ["roads", "switch", "instructions", "extensions", "settings"] as const;

interface HeldDeclaration {
  name: string;
  role: string;
  ownerUnit: number | null;
  provider: string | null;
  model: string | null;
  effort: string | null;
  enabled: boolean;
  fixed: string[];
  locked: boolean;
}

// A declaration as the agency answers it, `editable` true where it holds no group fixed.
function declarationRow(held: HeldDeclaration): HeldDeclaration & { editable: boolean } {
  return { ...held, editable: held.fixed.length === 0 };
}

// The groups a body holds fixed: its `fixed`, or every group where it says `editable` false.
function fixedOf(body: { fixed?: unknown; editable?: unknown }, held: string[]): string[] {
  if (Array.isArray(body.fixed)) return DECLARATION_GROUPS.filter((group) => (body.fixed as unknown[]).includes(group));
  if (typeof body.editable === "boolean") return body.editable ? [] : [...DECLARATION_GROUPS];

  return held;
}

// The refusal of a unit's declaration of a role a platform declaration locks.
function lockedAbove(unit: number | null, role: string): Response | null {
  if (unit === null || !DECLARATIONS.some((one) => one.ownerUnit === null && one.role === role && one.locked)) return null;

  return Response.json({ code: "declaration-locked", error: `A link above locks the role ${role}` }, { status: 403 });
}

const DECLARATIONS: HeldDeclaration[] = [];

export async function declarationsAnswer(path: string, request: Request): Promise<Response | null> {
  if (path === "/declarations") {
    if (request.method === "GET") {
      const named = new URL(request.url).searchParams.get("unit");
      const unit = named === null ? null : Number(named);

      return Response.json({ link: unit === null ? "platform" : `unit:${unit}`, writable: true, items: DECLARATIONS.filter((one) => one.ownerUnit === unit).map(declarationRow) });
    }
    if (request.method !== "POST") return null;

    const body = (await request.json()) as { unit?: number | null; role?: string; editable?: boolean; fixed?: unknown; locked?: boolean };
    const role = ROLES.find((one) => one.name === body.role);

    if (role === undefined) return Response.json({ code: "unknown-role", error: `No role is named ${body.role}` }, { status: 422 });

    const unit = body.unit ?? null;
    const refused = lockedAbove(unit, role.name as string);

    if (refused !== null) return refused;

    const base = unit === null ? `${role.name}-p` : `${role.name}-n${unit}`;
    let name = base;

    for (let index = 2; DECLARATIONS.some((one) => one.name === name); index += 1) name = `${base}-${index}`;

    const made: HeldDeclaration = { name, role: role.name as string, ownerUnit: unit, provider: null, model: null, effort: null, enabled: true, fixed: fixedOf(body, []), locked: body.locked === true };

    DECLARATIONS.push(made);

    return Response.json(declarationRow(made), { status: 201 });
  }

  const named = path.match(/^\/declarations\/([^/]+)$/);

  if (named === null) return null;

  const at = DECLARATIONS.findIndex((one) => one.name === decodeURIComponent(named[1]!));

  if (at < 0) return Response.json({ code: "not-found", error: "No declaration is named so" }, { status: 404 });
  if (request.method === "DELETE") {
    DECLARATIONS.splice(at, 1);

    return new Response(null, { status: 204 });
  }
  if (request.method !== "PATCH") return null;

  const body = (await request.json()) as Partial<HeldDeclaration> & { editable?: boolean };
  const held = DECLARATIONS[at]!;
  const refused = lockedAbove(held.ownerUnit, held.role);

  if (refused !== null) return refused;

  const changed: HeldDeclaration = {
    ...held,
    provider: body.provider === undefined ? held.provider : body.provider,
    model: body.model === undefined ? held.model : body.model,
    effort: body.effort === undefined ? held.effort : body.effort,
    enabled: body.enabled ?? held.enabled,
    fixed: fixedOf(body, held.fixed),
    locked: body.locked ?? held.locked
  };

  DECLARATIONS[at] = changed;

  return Response.json(declarationRow(changed));
}

// The providers the agency's build carries, each declaring its two kinds on the chain as the agency does, and the few
// its stand-in lists models of for the withheld models; every other provider lists none.
export const ARCHIVE_PROVIDERS = ["claude-code", "codex", "openrouter", "registered", "deepseek", "anthropic"] as const;
const WITHHELD_LISTS: readonly { provider: string; label: string; models: readonly string[] }[] = [
  { provider: "claude-code", label: "Claude Code", models: ["claude-opus-5-5", "claude-sonnet-5", "claude-haiku-5"] },
  { provider: "deepseek", label: "DeepSeek", models: ["deepseek-v4-pro", "deepseek-flash"] }
];

// The models the chain withholds as the agency's stand-in answers them (the agency's `docs/api.md`, withheld models):
// every listed provider's models with whether a link of the unit's chain names it, read off the account service's
// chain as the agency reads it, the outermost link naming it its `from`; and a list judged as the agency judges it —
// each a model the provider lists, named once, in the provider's order — for the console to put on its own chain.
export async function withheldModelsAnswer(path: string, request: Request): Promise<Response | null> {
  const service = `http://127.0.0.1:${state.accountServicePort}`;

  if (path === "/withheld-models" && request.method === "GET") {
    const unit = new URL(request.url).searchParams.get("unit");

    if (unit === null || !/^\d+$/.test(unit)) return Response.json({ code: "bad-request", error: "Name a unit or a person, one of them" }, { status: 400 });

    const providers = await Promise.all(
      WITHHELD_LISTS.map(async ({ provider, label, models }) => {
        const resolved = (await (await fetch(`${service}/chain/kinds/provider.${provider}.withheld-models/resolve?unit=${unit}`, { headers: { authorization: `Bearer ${TOKEN}` } })).json()) as {
          layers?: { link: string; value: { withheld?: unknown } | null }[];
        };
        const from = (id: string): string | null => (resolved.layers ?? []).find((layer) => Array.isArray(layer.value?.withheld) && layer.value.withheld.includes(id))?.link ?? null;

        return { provider, label, models: models.map((id) => ({ id, withheld: from(id) !== null, from: from(id) })) };
      })
    );

    return Response.json({ subject: `unit:${unit}`, providers });
  }

  if (path !== "/withheld-models/judge" || request.method !== "POST") return null;

  const body = (await request.json()) as { provider?: unknown; value?: unknown };
  const listed = ARCHIVE_PROVIDERS.includes(body.provider as never) ? (WITHHELD_LISTS.find((one) => one.provider === body.provider)?.models ?? []) : null;

  if (listed === null) return Response.json({ code: "unknown-provider", error: `No provider named ${JSON.stringify(body.provider)} in this build` }, { status: 422 });
  if (body.value === null || body.value === undefined) return Response.json({ value: null });

  const asked = (body.value as { withheld?: unknown }).withheld;

  if (typeof body.value !== "object" || !Array.isArray(asked) || asked.some((id) => typeof id !== "string")) {
    return Response.json({ code: "bad-value", error: 'A list of withheld models is { "withheld": [<model id>, …] }' }, { status: 422 });
  }

  const unknown = (asked as string[]).find((id) => !listed.includes(id));

  if (unknown !== undefined) return Response.json({ code: "unknown-model", error: `${body.provider} lists no model ${JSON.stringify(unknown)}` }, { status: 404 });

  return Response.json({ value: { withheld: listed.filter((id) => (asked as string[]).includes(id)) } });
}

// A person's own rest hours (the agency's `docs/peak-hours.md`): each account's windows and the providers it takes
// none of the platform's for.
const ownPeaks = new Map<string, Record<string, unknown>[]>();
const withoutDefaults = new Map<string, string[]>();
const REST_PROVIDERS = [{ name: "claude-code", label: "Claude Code" }, { name: "deepseek", label: "DeepSeek" }];

export async function restHoursAnswer(path: string, request: Request): Promise<Response | null> {
  const asked = /^\/own-agents\/(\d+)\/rest-hours(?:\/(\d+))?$/.exec(path);

  if (asked === null) return null;

  const [, account, id] = asked;
  const windows = ownPeaks.get(account!) ?? [];

  if (id !== undefined || request.method === "POST") {
    const written = await peakWrite(windows, id, request);

    ownPeaks.set(account!, written.held);

    return written.answer;
  }
  if (request.method === "PUT") withoutDefaults.set(account!, ((await request.json()) as { withoutDefaults: string[] }).withoutDefaults);

  return Response.json({ windows, defaults: state.platformPeaks, withoutDefaults: withoutDefaults.get(account!) ?? [], providers: REST_PROVIDERS });
}

// A person's own roles as the agency's stand-in answers them (the agency's `docs/api.md`, 「own-roles」): a worker role
// their jobs run on and a seeker role, both supplied, and the roles they make. Every change is kept for the next read.
type OwnStandInRole = Record<string, unknown> & { name: string };
const OWN_ROLES = new Map<string, { layers: Map<string, Record<string, unknown>>; own: OwnStandInRole[] }>();
const SUPPLIED_ROLES = [
  { name: "worker", label: "worker", line: "worker", description: "Carries out jobs", prompt: "Carry out the job.", bundles: ["web.read"], skills: null },
  { name: "seeker", label: "seeker", line: "search", description: "Finds things", prompt: "Search well.", bundles: ["web.read", "web.sites"], skills: null }
];

export async function ownRolesAnswer(path: string, request: Request): Promise<Response | null> {
  const asked = /^\/own-roles\/(\d+)(?:\/([^/]+))?$/.exec(path);

  if (asked === null) return null;

  const [, account, named] = asked;
  const held = OWN_ROLES.get(account!) ?? { layers: new Map<string, Record<string, unknown>>(), own: [] };
  const name = named === undefined ? null : decodeURIComponent(named);
  const own = held.own.find((one) => one.name === name);

  OWN_ROLES.set(account!, held);

  if (request.method === "GET") {
    const roles = SUPPLIED_ROLES.map((role) => {
      const { off = false, ...layer } = held.layers.get(role.name) ?? {};

      return { ...role, layer: held.layers.has(role.name) ? { description: null, prompt: null, bundles: null, skills: null, ...layer } : null, off, offFrom: off === true ? `person:${account}` : null, needed: role.name === "worker", locked: null, fixed: [] };
    });

    return Response.json({ account: Number(account), change: { allowed: true, from: null }, roles, own: held.own, most: 20, nameMost: 24, bundles: [{ name: "web.read", code: "web-read", label: "Web reading" }, { name: "web.sites", code: "web-sites", label: "Site tools" }], skills: ["notes"], lines: ["worker", "search"] });
  }

  if (request.method === "DELETE") {
    if (own === undefined) held.layers.delete(name!);
    else held.own.splice(held.own.indexOf(own), 1);

    return new Response(null, { status: 204 });
  }

  const body = (await request.json()) as Record<string, unknown>;

  if (request.method === "POST") {
    const made: OwnStandInRole = { prompt: null, description: null, skills: null, followsAsker: true, ...body, name: `${body.name as string}-u${account}` };

    held.own.push(made);

    return Response.json(made, { status: 201 });
  }

  if (own !== undefined) Object.assign(own, body);
  else held.layers.set(name!, { ...held.layers.get(name!), ...body });

  return Response.json({ name });
}

// What an agent lays over its role's preset and holds itself, as an added one starts.
type OwnStandInSettings = { prompt: string | null; providerPrompts: Record<string, string>; bundles: string[] | null; skills: string[] | null; followsAsker: boolean | null; mcpOff: string[]; sessions: string; keepsCache: boolean; foldRatio: number | null };
const OWN_START: OwnStandInSettings = { prompt: null, providerPrompts: {}, bundles: null, skills: null, followsAsker: null, mcpOff: [], sessions: "keep", keepsCache: false, foldRatio: null };
// The groups of a declaration's settings each field of a change touches.
const OWN_GROUPS: Readonly<Record<string, string>> = {
  provider: "roads", followsAsker: "roads", enabled: "switch", projectUse: "switch", prompt: "instructions", providerPrompts: "instructions",
  bundles: "extensions", skills: "extensions", mcpOff: "extensions", sessions: "settings", keepsCache: "settings", foldRatio: "settings"
};
const OWN_BUNDLES = [{ name: "web.read", code: "web-read", label: "Web reading" }, { name: "web.sites", code: "web-sites", label: "Site tools" }];
const OWN_SKILLS = ["notes", "planning"];
const OWN_MCP = [{ name: "mail", title: "Mail", description: "Reads and drafts mail." }, { name: "calendar", title: "Calendar", description: "Reads the calendar." }];

function ownPreset(role: unknown): Record<string, unknown> {
  return { prompt: `Carry out the ${role}'s work.`, providerPrompts: { "claude-code": "Plan before editing." }, bundles: ["web.read"], skills: ["notes"], followsAsker: false };
}

function ownOrigins(held: OwnStandInSettings, declared: Partial<OwnStandInSettings> | undefined): Record<string, unknown> {
  const same = (field: keyof OwnStandInSettings) => declared !== undefined && JSON.stringify(declared[field]) === JSON.stringify(held[field]);
  const origin = (field: keyof OwnStandInSettings, unset: string) => (JSON.stringify(held[field]) === JSON.stringify(OWN_START[field]) ? unset : same(field) ? "supplied" : "own");

  return {
    ...Object.fromEntries((["prompt", "bundles", "skills", "followsAsker"] as const).map((field) => [field, origin(field, "role")])),
    ...Object.fromEntries((["mcpOff", "sessions", "keepsCache", "foldRatio"] as const).map((field) => [field, origin(field, "default")])),
    providerPrompts: Object.fromEntries(Object.entries(held.providerPrompts).map(([provider, text]) => [provider, declared?.providerPrompts?.[provider] === text ? "supplied" : "own"]))
  };
}

// A person's own agents as the agency's stand-in answers them (the agency's `docs/api.md`, 「own-agents」): a worker
// seat their company declares, on a road its declaration names, a scout seat their company declares fixed, which the
// agency refuses their changes of, and a seeker seat the platform declares; the
// producer role turned off by the company; adding agents and choosing roads allowed, their own instructions withheld
// by the company, a unit the account service does not hold. Every change is kept in the stand-in for the next read.
// An agent holds its road first and those after it, each with its advisor (the agency's `docs/api.md`, 「roles」).
type OwnStandInRoad = { provider: string; model: string; effort: string | null; advisor?: string | null; subagentModel?: string | null };
const OWN = {
  agents: new Map<string, { role: string; label?: string; road: OwnStandInRoad | null; advisor?: string | null; subagentModel?: string | null; then?: OwnStandInRoad[]; enabled: boolean; projectUse: boolean; supplied: boolean; settings: OwnStandInSettings }>(),
  all: "Answer in short lines." as string | null,
  made: 0
};
const OWN_SUPPLIED: Record<string, { role: string; road: { provider: string; model: string; effort: string | null } | null; then?: OwnStandInRoad[]; advisor?: string; from: string | null; fixed?: string[]; settings?: Partial<OwnStandInSettings> }> = {};

function ownSeat(account: string, role: string): string {
  return `${role}-u${account}`;
}

function ownRoads(name: string): OwnStandInRoad[] {
  const held = OWN.agents.get(name);

  if (held === undefined || held.road === null) return [];

  return [{ ...held.road, advisor: held.advisor ?? null, subagentModel: held.subagentModel ?? null }, ...(held.then ?? [])].map((road) => ({ ...road, advisor: road.advisor ?? null, subagentModel: road.subagentModel ?? null }));
}

export async function ownAgentsAnswer(path: string, request: Request): Promise<Response | null> {
  // One road of a person's agent added, given another advisor or subagent model, moved or removed, the changes of the settings' road list
  // the file makes. A list emptied leaves the agent following its asker.
  const road = /^\/role-agents\/([^/]+)\/roads(?:\/(\d+)(\/move)?)?$/.exec(path);
  const owned = road === null ? undefined : OWN.agents.get(decodeURIComponent(road[1]!));

  if (road !== null && owned !== undefined) {
    const name = decodeURIComponent(road[1]!);
    const body = (request.method === "DELETE" ? {} : await request.json()) as Partial<OwnStandInRoad> & { to?: number };
    const roads = ownRoads(name);
    const at = Number(road[2]);

    if (road[2] === undefined) roads.push({ provider: body.provider!, model: body.model!, effort: body.effort ?? null, advisor: body.advisor ?? null });
    else if (request.method === "DELETE") roads.splice(at, 1);
    else if (road[3] === undefined) roads[at] = { ...roads[at]!, ...body };
    else roads.splice(body.to!, 0, ...roads.splice(at, 1));

    const [first, ...then] = roads;

    Object.assign(owned, { road: first === undefined ? null : { provider: first.provider, model: first.model, effort: first.effort }, advisor: first?.advisor, subagentModel: first?.subagentModel, then });

    return Response.json({ name, roads: ownRoads(name) });
  }

  const asked = /^\/own-(agents|instructions)\/(\d+)(?:\/(.*))?$/.exec(path);

  const attached = /^\/attachments\/(\d+)(?:\/(supervisor|agent)\/([^/]+))?$/.exec(path);

  if (asked === null && attached === null) return null;

  const [, kind, account = attached![1]!, rest = ""] = asked ?? [];
  const none = account === ownNoneAccount;
  const worker = ownSeat(account!, "worker");
  const seeker = ownSeat(account!, ASKED_RUN.role);
  // A unit no account service holds, so the screen says it as an organisation it cannot name.
  const company: number | null = 999_999;

  if (OWN.agents.size === 0) {
    OWN_SUPPLIED[worker] = { role: "worker", road: { provider: "claude-code", model: "claude-opus-5-5", effort: "high" }, from: company === null ? null : `unit:${company}` };
    OWN_SUPPLIED[seeker] = { role: ASKED_RUN.role, road: null, from: null };
    OWN_SUPPLIED[ownSeat(account!, "scout")] = { role: "scout", road: { provider: "claude-code", model: "claude-sonnet-5", effort: "medium" }, advisor: "opus", from: company === null ? null : `unit:${company}`, fixed: ["roads", "switch", "instructions", "extensions", "settings"] };
    // A second seat of a declaration that holds only its switch fixed, leaving its road the reader's.
    OWN_SUPPLIED[`${ownSeat(account!, "scout")}-2`] = { role: "scout", road: { provider: "claude-code", model: "claude-sonnet-5", effort: "medium" }, from: company === null ? null : `unit:${company}`, fixed: ["switch"] };
    // The worker seat holds a second road, on a provider that takes no advisor.
    OWN_SUPPLIED[worker]!.then = [{ provider: "deepseek", model: "deepseek-flash", effort: null }];
    // The worker seat's declaration gives it a prompt and fresh sessions of its own.
    OWN_SUPPLIED[worker]!.settings = { prompt: "Report in short sentences.", sessions: "fresh" };
    for (const [name, seat] of Object.entries(OWN_SUPPLIED)) OWN.agents.set(name, { role: seat.role, road: seat.road, advisor: seat.advisor, then: seat.then, enabled: true, projectUse: true, supplied: true, settings: { ...OWN_START, ...seat.settings } });
  }

  // What each of the person's agents is given: their BMO's and their role agents' built-ins beside the items they own.
  if (attached !== null) {
    const [, , holderKind, named] = attached;
    const builtIn = { skills: OWN_SKILLS.map((name) => ({ name, on: true })), mcp: OWN_MCP.map((set) => ({ ...set, on: true })) };
    const holder = (kind: string, name: string) => ({ kind, name, label: null, role: null, line: "worker", takes: { skills: true, mcp: true }, skills: [], mcp: [], builtIn, builtInFixed: false });

    if (holderKind !== undefined) return Response.json(holder(holderKind, decodeURIComponent(named!)));

    return Response.json({
      holders: [...["agent-a", "agent-c", `u${account}`].map((name) => holder("supervisor", name)), ...[...OWN.agents.keys()].map((name) => holder("agent", name))],
      skills: [{ name: "meeting-notes", title: "Meeting notes", origin: "own" }],
      mcp: [{ name: "tickets", title: "Tickets", origin: "installed" }],
      may: { allowed: true, from: null }
    });
  }

  const view = (name: string) => {
    const held = OWN.agents.get(name);
    const supplied = OWN_SUPPLIED[name];
    const changed =
      held !== undefined && supplied !== undefined && (!held.enabled || !held.projectUse || JSON.stringify(held.road) !== JSON.stringify(supplied.road) || JSON.stringify(held.settings) !== JSON.stringify({ ...OWN_START, ...supplied.settings }));

    return {
      name,
      agent: held === undefined ? null : { name, label: held.label ?? null, role: held.role, ...(held.road ?? { provider: null, model: null, effort: null }), enabled: held.enabled, projectUse: held.projectUse, carries: false, roads: ownRoads(name), ...held.settings },
      supplied: supplied === undefined ? null : { road: supplied.road, from: supplied.from, declaration: `${supplied.role}-n${company}`, editable: (supplied.fixed ?? []).length === 0, fixed: supplied.fixed ?? [] },
      fixed: supplied?.fixed ?? [],
      origins: ownOrigins(held?.settings ?? OWN_START, supplied?.settings),
      changed
    };
  };

  if (kind === "agents" && request.method === "GET" && rest === "") {
    const roles = ROLES.map((role) => ({
      role: role.name,
      label: role.label,
      description: null,
      line: role.line,
      off: role.name === "producer",
      offFrom: role.name === "producer" && company !== null ? `unit:${company}` : null,
      most: 8,
      preset: ownPreset(role.name),
      agents: none ? [] : [...OWN.agents.entries()].filter(([, held]) => held.role === role.name).map(([name]) => view(name))
    }));

    return Response.json({
      account: Number(account),
      add: { allowed: true, from: null },
      road: { allowed: true, from: null },
      ownRoles: { allowed: true, from: null },
      extensions: { allowed: true, from: null },
      bundles: OWN_BUNDLES,
      skills: OWN_SKILLS,
      roles,
      providers: [{ name: "claude-code", label: "Claude Code", lines: ["chat", "worker", "search"] }, { name: "deepseek", label: "DeepSeek", lines: ["chat", "worker"] }, { name: "openrouter", label: "OpenRouter", lines: ["chat", "worker"], off: "owner" }]
    });
  }

  const models = /^models\/([^/]+)$/.exec(rest);

  if (kind === "agents" && models !== null) {
    const ids = models[1] === "deepseek" ? [["deepseek-v4-pro", true], ["deepseek-flash", false]] : [["claude-opus-5-5", true], ["claude-sonnet-5", true]];

    return Response.json({ provider: models[1], models: ids.map(([id, supplied]) => ({ id, efforts: ["low", "medium", "high"], inService: true, supplied })) });
  }

  if (kind === "agents" && request.method === "POST" && rest === "") {
    const body = (await request.json()) as { role: string; label?: string };

    // A name another of the person's agents is shown by is refused, as the agency refuses it.
    if (body.label !== undefined && [...OWN.agents.values()].some((held) => held.label === body.label)) {
      return Response.json({ code: "label-taken", field: "label", error: `an agent is shown as ${body.label} already` }, { status: 409 });
    }

    OWN.made += 1;

    const made = `${body.role}-u${account}-${OWN.made + 1}`;

    OWN.agents.set(made, { role: body.role, ...(body.label === undefined ? {} : { label: body.label }), road: null, enabled: true, projectUse: true, supplied: false, settings: { ...OWN_START } });

    return Response.json(view(made), { status: 201 });
  }

  const one = /^([^/]+)(\/back)?$/.exec(rest);
  const name = one?.[1] === undefined ? "" : decodeURIComponent(one[1]);

  if (kind === "agents" && one !== null && one[2] !== undefined && request.method === "POST") {
    const supplied = OWN_SUPPLIED[name];

    if (supplied === undefined) return Response.json({ code: "not-supplied", error: "no seat" }, { status: 404 });
    OWN.agents.set(name, { role: supplied.role, road: supplied.road, then: supplied.then, enabled: true, projectUse: true, supplied: true, settings: { ...OWN_START, ...supplied.settings } });

    return Response.json(view(name));
  }

  if (kind === "agents" && one !== null && request.method === "PATCH") {
    const held = OWN.agents.get(name);

    if (held === undefined) return Response.json({ code: "not-found", error: "no agent" }, { status: 404 });
    const body = (await request.json()) as { provider?: string | null; model?: string | null; effort?: string | null; enabled?: boolean; projectUse?: boolean };
    const fixed = OWN_SUPPLIED[name]?.fixed ?? [];

    if (Object.keys(body).some((field) => fixed.includes(OWN_GROUPS[field] ?? ""))) {
      return Response.json({ code: "declared-fixed", error: `${name} is given of a declaration that holds this fixed` }, { status: 403 });
    }

    if (body.model === "deepseek-flash") return Response.json({ code: "road-not-supplied", error: "not carried", field: "model" }, { status: 409 });
    if ("provider" in body) held.road = body.provider === null || body.provider === undefined ? null : { provider: body.provider, model: body.model!, effort: body.effort ?? null };
    if (typeof body.enabled === "boolean") held.enabled = body.enabled;
    if (typeof body.projectUse === "boolean") held.projectUse = body.projectUse;

    // A null follows the role or takes the default again, and a provider's prompt is laid by provider.
    const { providerPrompts, ...laid } = body as Partial<Record<keyof OwnStandInSettings, unknown>>;

    for (const field of Object.keys(OWN_START) as (keyof OwnStandInSettings)[]) {
      if (field in laid) Object.assign(held.settings, { [field]: laid[field as keyof typeof laid] ?? OWN_START[field] });
    }

    for (const [provider, text] of Object.entries((providerPrompts ?? {}) as Record<string, string | null>)) {
      const { [provider]: _, ...others } = held.settings.providerPrompts;

      held.settings.providerPrompts = text === null ? others : { ...others, [provider]: text };
    }

    return Response.json(view(name));
  }

  if (kind === "agents" && one !== null && request.method === "DELETE") {
    if (OWN_SUPPLIED[name] !== undefined) return Response.json({ code: "supplied-agent", error: "supplied" }, { status: 409 });
    OWN.agents.delete(name);

    return new Response(null, { status: 204 });
  }

  if (kind === "instructions") {
    // The judging the console asks before it writes the instructions on its chain.
    if (request.method === "POST" && rest === "judge") return Response.json({ code: "instructions-withheld", error: "withheld" }, { status: 403 });

    return Response.json({
      allowed: { allowed: false, from: company === null ? null : `unit:${company}` },
      all: OWN.all,
      agents: {},
      named: [{ name: `u${account}`, label: "My BMO", kind: "supervisor", role: null }, ...[...OWN.agents.entries()].map(([agent, held]) => ({ name: agent, label: null, kind: "agent", role: held.role }))],
      organisation: company === null ? [] : [{ from: `unit:${company}`, text: "Never share a customer's files outside the company." }],
      mostCharacters: 20000
    });
  }

  return null;
}
