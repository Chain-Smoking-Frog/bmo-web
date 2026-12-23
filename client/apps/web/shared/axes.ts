import type { GenerationSetting } from "./agency";
import type { HeldRestWindow } from "./rest-hours";

// The agency's two axes and its places as the agent management screen reads them (the agency's `docs/agents.md`,
// 「Two axes」; its `docs/api.md`, 「supervisors」, 「roles」, 「repositories, prefix-checks and room-holdings」 and
// 「providers, models and model files」): the supervisors, the roles, the repositories, the providers a road names
// and the models a provider holds. The console reads the agency over HTTP and imports none of its code, so the shapes
// a screen reads are written here; a field the agency's published types leave untyped is read as its `docs/api.md`
// states it, and one the answer does not carry stands as none (docs/boundary.md, 「Gaps the console meets」).

// One road: a provider and what runs on it there — the model, the effort level or none for the provider's own, `on`,
// `off` or none for the thinking, on the registry's provider the answer ceiling or none, and on a provider that takes
// one the advisor the model consults, a family word or a model id, or none; on a role agent's road, likewise, the model
// its subagents run on.
export interface RoadView {
  provider: string;
  model: string;
  effort: string | null;
  thinking: string | null;
  answerTokens: number | null;
  advisor: string | null;
  subagentModel: string | null;
}

// One provider the agency carries: its name, the pack's word for its code, the owner's switch, the lines its program
// carries, why it cannot answer now in the pack's words with the agency's own sentence beside, and
// the compaction threshold a row whose road stands on it is given where it sets none.
export interface ProviderView {
  name: string;
  label: string;
  enabled: boolean;
  registered: boolean;
  lines: string[];
  reason: string | null;
  reasonEnglish: string | null;
  foldRatioDefault: number | null;
  // The file under the data root's env/ the provider reads its own key from, or null for one that reads none.
  keyFile: string | null;
  // Whether its requests name a workspace the owner chooses, and the one they name now, null for the key's default
  // (the agency's `docs/provider-presence.md`, 「A provider's workspace」).
  takesWorkspace: boolean;
  workspace: string | null;
  // Whether its engine is the owner's own, as the provider declares it (the agency's `docs/supervisors.md`, 「What
  // confines a session allowed files」). A provider whose engine is not sends what a session reads to an outside party.
  ownersEngine: boolean;
  // Whether a road on it may name an advisor, and the family words it names one by beside a model of its own, as the
  // provider declares them; none where it takes none.
  takesAdvisor: boolean;
  advisorWords: string[];
  // The same of the model a role agent's road names for its subagents.
  takesSubagentModel: boolean;
  subagentModelWords: string[];
  // The platform's windows of peak hours that apply to it, in the order they were added (the agency's `docs/peak-hours.md`).
  peakHours: HeldRestWindow[];
}

// What a window of peak hours is written as: the ISO weekdays it starts on (1 Monday to 7 Sunday), its start and end as
// `HH:MM` on the clock of an IANA time zone, an end earlier than the start on the next day and one equal to it 24 hours.
export interface PeakHoursAsk {
  days: number[];
  starts: string;
  ends: string;
  timezone: string;
}

// The wire protocol a provider's addresses speak, as the agency's provider form names it (its `docs/providers.md`).
export type ProviderProtocol = "openai" | "anthropic";

// One address of a custom provider: its node label, its address, and the most requests it is sent at once, null for
// no limit of its own (the agency's `docs/providers.md`, 「One model at several addresses」).
export interface ProviderAddressView {
  node: string;
  url: string;
  mostRuns: number | null;
}

// One model a custom provider lists, as the registry holds it: its key, which is the registration's name, and its
// label and model where the registry answers them.
export interface ProviderListedModelView {
  key: string;
  label: string | null;
  model: string | null;
}

// One provider in the agency's one form (its `docs/providers.md`, 「Built-in and custom providers」): every field the
// switches read, and its place in the form. A built-in provider is the build's, switched alone; a custom one is the
// owner's, reached on the road `road` names, its addresses and its models its own. A built-in provider's addresses and
// models are its declaration's and stand null.
export interface ProviderFormView extends ProviderView {
  builtIn: boolean;
  road: string;
  protocol: ProviderProtocol | null;
  addresses: ProviderAddressView[] | null;
  models: ProviderListedModelView[] | null;
}

// What a custom provider's form sends: every field on an add, the fields that changed on a change, a list whole.
export interface ProviderFormAsk {
  name?: string;
  label?: string;
  protocol?: ProviderProtocol;
  keyFile?: string | null;
  addresses?: ProviderAddressView[];
  models?: string[];
}

/** Whether a road names the provider itself, as every built-in provider's does; a custom provider is reached on the
 * road of the provider its models are registered under, so no chooser of a road and no usage group names it. */
export function standsOnItsOwnRoad(provider: { name: string; road?: string | null }): boolean {
  return provider.road === undefined || provider.road === null || provider.road === provider.name;
}

// One model a road may name on a provider: its id, the effort levels a road on it takes (none listed is every
// level the harness declares), whether the catalogue serves its generation or has superseded it, and what its
// registration or road member declares — its thinking default and its answer ceiling, none where it declares none.
export interface ProviderModelView {
  id: string;
  efforts: string[];
  inService: boolean | null;
  thinking: boolean | null;
  answerTokens: number | null;
}

// The models a provider holds, with the moment a stale read was taken in epoch milliseconds, or null for a fresh one.
export interface ProviderModelsView {
  provider: string;
  models: ProviderModelView[];
  staleReadAt: number | null;
}

// One supervisor as its row holds it (the agency's `docs/supervisors.md`).
export interface SupervisorView {
  name: string;
  // The label it is shown by, its name where it keeps none.
  label: string;
  // The account whose BMO it is: the one the agency files it under, else the user its name `u<user>` names, else none,
  // the administrator's (docs/accounts.md, 「Whose BMO a supervisor is」).
  ownerAccount: number | null;
  // Whether its program runs as the owner's own user on this machine: the agency files it under no account or under
  // the owner's account (the agency's `docs/supervisors.md`, 「What confines a session allowed files」).
  runsAsOwner: boolean;
  icon: string | null;
  aliases: string | null;
  // The words its answers carry in its owner's own account; null keeps the default made of its label.
  nameTag: string | null;
  sessionScope: string;
  promptShape: string;
  defaultAnswerer: boolean;
  // Whether the deployment seeds it or it is the default answerer, either of which the agency never removes.
  seeded: boolean;
  repository: string | null;
  // The road in use, which its sends go out on; none where its row names no road.
  road: RoadView | null;
  // Its roads in their order, its own road first (the agency's `docs/provider-order.md`, 「A row's roads, in their
  // order」).
  roads: AgentRoadView[];
  // The place in `roads` of the road in use, asked first; the others are asked from the top where it clearly cannot
  // answer.
  roadInUse: number;
  warming: Record<string, boolean>;
  foldRatio: number;
  // The road the researches it asks go out on (the agency's `docs/supervisors.md`, 「The road its researches take」).
  researchRoad: ResearchRoadView;
}

// Which road a supervisor's researches take: the research agents' own, the supervisor's own roads, or one chosen.
export type ResearchRoadKind = "agent" | "supervisor" | "chosen";

// A supervisor's research setting; `provider` and `model` name the road on `chosen` alone, and are empty otherwise.
export interface ResearchRoadView {
  kind: ResearchRoadKind;
  provider: string;
  model: string;
}

// A supervisor's own account on one chat service as its settings read it (the agency's `docs/supervisors.md`,
// 「Its accounts on chat services」): the number a room's members show it under. The value it signs in with is kept
// as a saved secret and never answered back.
export interface SupervisorAccountView {
  number: string;
}

// What a save of one account sends: its number and the value it signs in with, the value left out where the one
// kept stays.
export interface SupervisorAccountWrite {
  number: string;
  value: string;
}

// One chat service's row of a supervisor's bot accounts: the service's key, its name in the pack, and the account the
// supervisor holds there, none where it holds none.
export interface SupervisorAccountRow {
  service: string;
  label: string;
  account: SupervisorAccountView | null;
}

// A supervisor's bot accounts as its settings read them: every chat service the receiver lists, in its order, then
// each one the supervisor holds an account on that the receiver no longer lists.
export interface SupervisorAccountsView {
  items: SupervisorAccountRow[];
}

// One bundle a role may give, by its name and the words the screen says it in.
export interface RoleBundleView {
  name: string;
  label: string;
}

export type RoleSessions = "keep" | "fresh";

// One role as its row holds it and what stands of it now (the agency's `docs/agent-roles.md`).
export interface RoleView {
  // Its key, which every screen shows it by alone; its label is the English word the agency's log keeps.
  name: string;
  label: string;
  description: string | null;
  prompt: string | null;
  // The text a run of the role carries after its prompt, by the provider its program stands on; a provider it names
  // none for is absent.
  providerPrompts: Record<string, string>;
  // Whether its own prompt follows the release, written again from the release's file at every start, or is a
  // person's own, left alone; and whether that text differs from what the release gives now, false where the release
  // gives none (the agency's `docs/agent-roles.md`).
  promptFollowsRelease: boolean;
  promptDiffersFromRelease: boolean;
  // The providers whose prompt of the role follows the release, and those whose text differs from the release's.
  providerPromptsFollowing: string[];
  providerPromptsDiffering: string[];
  bundles: RoleBundleView[];
  // The skills its runs carry; null where it names none and its runs carry the whole plugin the agency's release
  // places for it.
  skills: string[] | null;
  line: string;
  // Its agents, in the order a run looks for a free one (the agency's `docs/role-agents.md`): each a seat of the
  // role on one road.
  agents: RoleAgentView[];
  // The roads its runs go out on, read off its agents that are switched on, each once.
  roads: RoadView[];
  // How many of its agents are switched on: the most of its runs that go at once.
  maxConcurrent: number;
  // Whether its agents follow the supervisor that asks a run of them, each agent's own setting standing over it.
  followsAsker: boolean;
  running: number;
  waiting: number;
  // The provider its next run goes out on; none where none of its agents' roads can answer now.
  provider: string | null;
  waitingFor: string | null;
}

// One agent of a role (the agency's `docs/role-agents.md`, 「What an agent row holds」): its road, a provider and a
// model or neither, whether it is switched on, its place among its role's, and what it lays over its role's preset,
// each null where the role's own stands.
export interface RoleAgentView {
  // Its key, which every reference names it by and which never changes.
  name: string;
  // The name a screen shows it by, unique among its owner's agents; none where its key stands for it.
  label: string | null;
  role: string;
  provider: string | null;
  model: string | null;
  effort: string | null;
  thinking: string | null;
  answerTokens: number | null;
  // The advisor its model consults; none where it names none, and always none where it names no road and follows the
  // asking supervisor's.
  advisor: string | null;
  enabled: boolean;
  keepsCache: boolean;
  // The place it takes work of its own from: the supervisors' own queue, one project, or none — and where it has
  // none it takes only the runs that name it (the agency's `docs/role-agents.md`, 「The place a seat belongs to」).
  place: string | null;
  // Whether it rests: it asks for no work of its own, and is still handed a job named for it. Another thing than
  // `enabled`, which is switched off.
  rest: boolean;
  // Whether its runs keep their sessions.
  sessions: RoleSessions;
  // Its compaction threshold; null where the ratio its provider declares stands.
  foldRatio: number | null;
  prompt: string | null;
  bundles: string[] | null;
  skills: string[] | null;
  // Whether it follows the supervisor that asks its run while naming a road of its own, that road standing where no
  // supervisor's does; null where its role's setting stands.
  followsAsker: boolean | null;
  // Whether a run a supervisor asks of it goes out on that supervisor's road: it names no road, or it follows its asker.
  followsSupervisor: boolean;
  // Whether a run stands let in on it now.
  carries: boolean;
  // The credential its first road goes out on: a Claude account's id or a gateway key's `key:<id>`, none where its
  // road names none.
  account: string | null;
  // The person it is filed under, whose credentials its roads may name; none for a unit's or the platform's own.
  ownerAccount: number | null;
  // The unit it is filed under, whose declarations' credentials its roads may name; none for a person's or the
  // platform's own.
  ownerUnit: number | null;
  // Its roads in their order, its own road first, each asked only where those above it cannot answer for a clear
  // reason (the agency's `docs/role-agents.md`, 「An agent's roads」); empty where it names no road.
  roads: AgentRoadView[];
}

// One road of an agent's or a supervisor's list: a road, with the credential it goes out on — a Claude account's id
// on Claude Code, a subscription login or an API key, or a gateway road's key as `key:<id>` — and none where the
// supply chooses it.
export interface AgentRoadView extends RoadView {
  account: string | null;
}

// Every role in the agency's order, every bundle a role may give, every skill a role or an agent may name and every
// line a role may name.
export interface RolesView {
  roles: RoleView[];
  bundles: RoleBundleView[];
  skills: string[];
  lines: string[];
}

// One session a role's runs opened (the agency's `docs/sessions.md`, 「The session history of a role」): moments in
// epoch milliseconds, and the context its last answered send carried as tokens and a share of the window.
export interface RoleSessionView {
  id: number;
  path: string;
  provider: string;
  model: string;
  effort: string | null;
  account: string | null;
  openedAt: number;
  lastAnsweredAt: number | null;
  runs: number;
  contextTokens: number | null;
  contextShare: number | null;
  valid: boolean;
}

export interface RoleSessionPage {
  items: RoleSessionView[];
  more: boolean;
}

// One checkout of a repository: its name, path and node, its kind — `base`, `support` or `node` — and the job holding
// it, where one does.
export interface CheckoutView {
  name: string;
  path: string;
  nodeName: string | null;
  kind: string;
  job: { jobId: number | null; itemId: number | null; role: string | null } | null;
}

// One repository as its row holds it, with its checkouts (the agency's `docs/repositories.md`).
export interface RepositoryView {
  name: string;
  label: string;
  ownLabel: string | null;
  icon: string | null;
  path: string;
  nodeName: string | null;
  // A folder holding other repositories' checkouts, whose own tree its jobs never write; its jobs stand in the folder,
  // any number at once, and it takes no node checkouts.
  umbrella: boolean;
  prefixDocuments: string[];
  preamble: string | null;
  rules: string | null;
  devCommand: string | null;
  pin: { provider: string; model: string } | null;
  downgradeHeal: boolean;
  // The sampling a run on a pinned registration is sent, each setting by the name the engine reads it under, and every
  // setting it may hold with its bounds.
  sampling: Record<string, number | boolean>;
  samplingSettings: GenerationSetting[];
  checkouts: CheckoutView[];
}

// What removing one repository would take, read by the removal's first call, which removes nothing (the agency's
// `docs/repositories.md`, 「Removing a repository」): the repository, every checkout the removal takes with it, the
// confirmation its second call names, and the moment that confirmation lapses.
export interface RepositoryRemovalView {
  repositoryName: string;
  checkouts: CheckoutView[];
  confirmation: string;
  expiresAt: number;
}

// One checkout on a work node as a repository's change sends it: the node, and the path from the node's home or
// absolute, or none for the agency's own place or, on one already standing, the path it keeps.
export interface NodeCheckoutAsk {
  nodeName: string;
  path: string | null;
}

// One node the agency places jobs on (the agency's `docs/work-nodes.md`, 「Which nodes take jobs」): its name, its label
// and how it is reached, in the pack's words.
export interface WorkNodeView {
  name: string;
  label: string;
  kind: string;
}

/** A supervisor's settings that each hold one kind of its outgoing words to a language. */
export const OUTPUT_LANGUAGE_FIELDS = ["messageLanguage", "voiceLanguage", "briefingLanguage"] as const;

export type OutputLanguageField = (typeof OUTPUT_LANGUAGE_FIELDS)[number];

// The settings a supervisor whose sends its settings' pieces make holds of its own: its generation settings with their
// bounds and the values it holds, its reference switch, its persona — null where it keeps none and its file's text
// stands — the system prompt its next send carries, and how many room sessions a change of its generation starts afresh;
// and its live talk: whether it is on, which session answers it, that session's road (null for the supervisor's model),
// whether the two sessions talk to each other, and its speech services and waits with their bounds; the language its messages,
// voice messages and briefings are each held to, null for none, with the languages offered for each; and the
// registrations offered.
export type LiveAnswer = "separate" | "working";

export interface LiveRoad {
  provider: string;
  model: string;
}

export interface SupervisorSettingsView {
  name: string;
  sessions: number;
  generation: Record<string, number | boolean>;
  generationSettings: GenerationSetting[];
  referenceOn: boolean;
  persona: string | null;
  personaFile: string;
  system: { text: string; characters: number; hash: string };
  liveOn: boolean;
  liveAnswer: LiveAnswer;
  liveRoad: LiveRoad | null;
  liveExchange: boolean;
  // The registered speech services chosen and the waits set, each null for the default.
  liveHearing: number | null;
  liveVoice: number | null;
  liveSilenceMs: number | null;
  livePatienceMs: number | null;
  liveWaits: Record<"liveSilenceMs" | "livePatienceMs", { min: number; max: number; default: number }> | null;
  messageLanguage: string | null;
  voiceLanguage: string | null;
  briefingLanguage: string | null;
  outputLanguages: Record<OutputLanguageField, string[]>;
  registrations: { name: string; label: string }[];
}

// A supervisor the console added: its name, the console room it answers alone, and whether that room is one already
// standing under the title that the add took back.
export interface SupervisorAddedView {
  name: string;
  roomId: number;
  takenBack: boolean;
}

// The supervisor that answers every room naming none, as the receiver's setting holds it.
export interface DefaultAnswererView {
  supervisor: string;
}

// The supervisor a search or browse run no supervisor delegated writes its brain for, as the agency's own settings hold
// it, or none.
export interface ResearchSupervisorView {
  supervisor: string | null;
}

// One room a supervisor's rounds went into (the agency's `docs/api.md`, 「supervisors」): how many of its runs went there
// and its latest, the run a screen opens its log at, moments in epoch milliseconds.
export interface SupervisorRoomView {
  chatId: number;
  runs: number;
  lastRun: string;
  lastStartedAt: number;
  lastFinishedAt: number | null;
}

// Whether a supervisor's road can take a send now (the agency's `docs/api.md`, 「supervisors」), and the agency's
// sentence for why where it cannot.
export interface SupervisorRoadStateView {
  answers: boolean;
  reason: string | null;
}

/** A unit's repository as its dialog on the organisation screen reads it (docs/web.md, 「System and organisation」, the agents tab,
 * the unit's repositories): the repository whole, and what the dialog's choices offer — the nodes that take jobs and the providers a
 * pinned model may name. */
export interface UnitRepositoryDetail {
  repository: RepositoryView;
  nodes: WorkNodeView[];
  providers: ProviderView[];
}
