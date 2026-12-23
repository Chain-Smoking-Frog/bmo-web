// The shapes of the console's own screens, services and settings.

import type { AgentMode } from "./agent-shapes";
import type { ChatCompaction, GateRunRecord, LiveRun, RunnerRecord, StopTarget } from "./live-shapes";

// A machine's hardware as the monitor screen reads it, stated once in the module that holds it.
export type {
  BoardView, ChipView, ClusterView, CoreView, CpuView, DieView, FanView, GpuView, HardwareCpuLimitChanged, HardwareTrackingChanged,
  HardwareView, HistoryBand, HistoryRange, HistorySpan, LiveRange, MachineHardware, MemoryView, MonitorNode, NodeOwnership,
  NodeOwnershipChange, PartView, SensorView, ServicesView, StorageKind, StorageView, VolumeView
} from "./hardware";

export interface JobRecord {
  id: number;
  // The systemd unit the job ran in, which is the name its log lines are kept under.
  unit: string;
  chatId: number;
  model: string | null;
  launchedAt: number;
  finishedAt: number | null;
  outcome: string | null;
  ok: boolean | null;
  // The TODO item this run belongs to — the only number the screen shows for it — and which
  // attempt of that item it was. Null and 0 for a job nobody filed an item for.
  todoId: number | null;
  attempt: number;
  // Why a job with no item was launched, as its launcher wrote it; null for a run of an item and
  // for a row written before launches had to say.
  purpose: string | null;
  // The role it ran as, which is the name its log is kept under and the screen it belongs to.
  worker: string;
  // The repository it ran in and the checkout of it, each null where the agency names none.
  repository?: string | null;
  checkout?: string | null;
}

// What the status route is answered with: the bot's picture of now, and the archive's
// record of what came before. A bot that does not answer leaves the first half empty.
export interface ExecutionHistory {
  id: string;
  root?: string;
  workKey?: string;
  model?: string | null;
  attempt?: number;
  nativeState?: string;
  sharedPane?: boolean;
  parent: string | null;
  provider: string;
  line: string;
  state: string;
  exitCode: number | null;
}

// A standing watch the chat agent set on itself: what it waits for and how its checks have gone. A check
// watch is held by a runner whose unit the row names; a timer is held by no run.
export interface WatchView {
  id: number;
  kind: "condition" | "timer";
  chatId: number;
  // The short name a line shows the watch by, and the note the whole of what it promised. A watch
  // carrying no name is shown by the head of its note instead, which is what a null means.
  name: string | null;
  note: string;
  condition: string | null;
  dueAt: number | null;
  deadlineAt: number;
  intervalSeconds: number | null;
  lastCheckedAt: number | null;
  lastExit: number | null;
  unit: string | null;
  // The memory it serves, or null for a watch nothing closing a memory will end. An archive copied
  // before the column reads it as null.
  memoryId: number | null;
  // The run holding this watch, as a stop names it. A timer and a check between two runs are held
  // by nobody and name nothing.
  stop?: StopTarget | null;
}

export interface StatusView {
  executions?: ExecutionHistory[];
  watches?: WatchView[];
  reachable: boolean;
  live: LiveRun[];
  compacting: ChatCompaction[];
  liveAt: number | null;
  gates: GateRunRecord[];
  runners: RunnerRecord[];
  jobs: JobRecord[];
}

export interface AccountUser {
  name: string;
}

// A user's person's name, job title, rank, duty, contact details and profile message (docs/accounts.md, 「Users and
// senders」); every field is empty where the account keeps none.
export interface UserProfile {
  fullName: string;
  jobTitle: string;
  rank: string;
  duty: string;
  landline: string;
  mobile: string;
  email: string;
  message: string;
}

// A profile as it is written: the name, the job title and the contact details whole, and the rank, the duty and the
// profile message where named, each left as it stands where absent.
export interface ProfileAsk {
  fullName: string;
  jobTitle: string;
  landline: string;
  mobile: string;
  email: string;
  rank?: string;
  duty?: string;
  message?: string;
}

// What a node's last check came to, in the words every list says it in (the node unit's docs/nodes.md, 「The state
// words」), read from the shared policy Rust reads them from too. The web console reads this file as
// herdr's labels do, so the lists cannot say a state differently. Nothing here touches the archive or
// the machine.

export const NODE_KINDS = ["ssh", "jake"] as const;

export type NodeKind = (typeof NODE_KINDS)[number];

export const NODE_STATES = ["connected", "disconnected", "auth", "hostkey", "unreachable", "error", "unknown"] as const;

export type NodeState = (typeof NODE_STATES)[number];

// How a state reads at a glance: reached, not reached, or not yet asked.
export type NodeTone = "good" | "bad" | "unknown";

// What a gate order is: where each gate stands against a chat round (`the gate unit's docs/gates.md`). The pre-gate
// and post-gate parts are steps in the order a round passes them, a step holding the gates the round
// starts together; the apart part is the gates that run outside any round. Which gates there are
// and where each stands is the deployment's own order, handed to whatever reads it.

// What a step of the gate order may run under, where it runs in some rounds only: the round replaces
// the agent's session, or the room's dialect folds its answers (`the gate unit's docs/chat-providers.md`).
export const gateConditions = ["fresh-session", "folding-dialect"] as const;

export type GateCondition = (typeof gateConditions)[number];

// A gate's place in a step: the gate alone, or the gate with the one condition its step runs under.
export type GatePlace = string | { readonly key: string; readonly condition: GateCondition };

export interface GateOrder {
  pre: readonly (readonly GatePlace[])[];
  post: readonly (readonly GatePlace[])[];
  apart: readonly string[];
}

export type GatePart = keyof GateOrder;

export interface GatePlaceView {
  key: string;
  condition: GateCondition | null;
}

export interface GateStepView {
  places: GatePlaceView[];
}

export interface GatePartView {
  part: GatePart;
  // Whether the steps are a round's order. The apart part's are not: each of its gates is a step of
  // its own, in the order the part lists them.
  inRound: boolean;
  steps: GateStepView[];
}

// The home and cache-siren screens' shapes.

// What moved the prefix a request lost, where the agency has it on record. The siren can tell that a prefix
// moved and never what moved it; this is the agency's side of that answer, matched to the request by the moment
// it happened in.
export interface SirenCause {
  // A document a session reads was written, the code went live, or the line a session is opened on moved with it.
  why: "reload" | "deploy" | "launch";
  // The document, or the commit, or the part of the line that moved.
  detail: string;
  at: number;
}

// One request as the cache siren saw it: which session made it, on what model, whether it went to the cache or
// burned new tokens, and how loud that is.
export interface SirenEvent {
  // The siren's own event number, which only grows and carries on across restarts.
  seq: number;
  // The second the request was made, which carries a press on the row to the place in the agent's log where
  // that request stands, and which the screen writes as a clock; null where the feed is too old to carry it.
  atSeconds: number | null;
  project: string;
  session: string;
  // Which agent made the request, by its registration name. A request the console has no ground to name one
  // for says nothing rather than guessing.
  agent: string | null;
  // The harness the request went out on, as the siren names it; null for a siren's own row, which a harness
  // did not make.
  mode: AgentMode | null;
  model: string;
  kind: string;
  level: string;
  note: string;
  // Why the prefix moved, where this request lost one and a move is on record in the gap before it.
  cause: SirenCause | null;
  newTokens: number;
  readTokens: number;
}

// The siren's own switch, the cache lifetime it assumes and the new tokens that make a cold or growth request
// red: the three settings `GET /settings` answers.
export interface SirenSettings {
  armed: boolean;
  ttlMs: number;
  threshold: number;
}

// The siren itself: whether it is up, the sums it keeps over its window, and how much new token has gone out
// lately — the last ten minutes a minute at a time, and the last one alone, both counted from the events it
// hands back. It keeps no quota source and no count of the files it watches, so the screen carries neither.
export interface SirenWatch {
  reachable: boolean;
  // When the sums start: the oldest event the siren holds.
  since: number | null;
  newLastMinute: number;
  perMinute: number[];
  // The sessions that saw a request in the last half hour.
  sessions30m: number;
  // The sirens raised over the window, and the sums the siren keeps over it.
  sirenCount: number;
  // Cached tokens over cached and new tokens, 0 to 1; null with neither.
  cacheShare: number | null;
  coldCount: number;
  settings: SirenSettings;
  events: SirenEvent[];
  // Whether the siren held more events than the screen asked for. It keeps a ring rather than a history, so
  // this says a reader who has scrolled to the foot has reached the end of what there is.
  hasMore: boolean;
}

/** What an ask on a supervisor's session came to (docs/web.md, 「A supervisor's session handed over or reset」):
 * `asked`, the handover or reset is on its way; `none`, the agent holds no session there to act on. */
export type SessionActOutcome = "asked" | "none";

/** The answer of a session's handover or reset. */
export interface SessionActAnswer {
  outcome: SessionActOutcome;
}

// A voice saved for the signed-in account (docs/web.md, 「Settings」, the voice section): claimed in a live talk, with
// the seconds of speech it was learnt from and when its owner consented, in milliseconds.
export interface VoicePrint {
  key: string;
  name: string;
  seconds: number;
  consentedAt: number;
}
