// The shapes of the console's own screens, services and settings.

import type { ChatCompaction, LiveRun } from "./live-shapes";

// A node as the console's screens read it, stated once in the module that holds it.
export type { MonitorNode, NodeOwnership } from "./hardware";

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

// What the status route is answered with: the bot's picture of now, and the jobs lately finished. A bot that does not
// answer leaves the first half empty.
export interface StatusView {
  reachable: boolean;
  live: LiveRun[];
  compacting: ChatCompaction[];
  liveAt: number | null;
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
