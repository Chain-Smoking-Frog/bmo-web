// The shapes of the TODO items, their jobs and the work orders.

import type { JobLine, JobStageSeat } from "./agent-shapes";
import type { NoteStrand } from "./raised-from";
import type { TokenSplit } from "./usage-shapes";

// bmo-job's shapes (bmo-job's `docs/api.md`).

/** What the deployment's hold says of itself, for every screen and every fact that shows it. */
export interface DeployHold {
  /** When the hold was taken, in seconds. */
  since: number;
  /** When the deployment gives up waiting and lets it go, in seconds. */
  until: number;
  /** The commits that wait to go live, with their items. */
  commits: { commit: string; todoId: number | null }[];
  /**
   * What those commits take away that a process loaded before them may still name; null where it could
   * not be read.
   */
  breaks: string[] | null;
  /** The jobs at work it waits for, one line each with why, as of its last look; null where they could not be read. */
  waitingOn: string[] | null;
  /** The items of the jobs it waits for, as of its last look; null where they could not be read. */
  waitingFor: number[] | null;
  /** The jobs at work it does not wait for, one line each with why, as of its last look. */
  passing: string[];
}

/** What a job waits on: a unit by its name, or a process by its id. */
export type WaitTarget = { kind: "unit"; name: string } | { kind: "pid"; pid: number };

/** A stopped work order's place in its worker's queue. */
export interface WorkQueuePlace {
  // Its place to be resumed, a place it is passing to what stands behind it, or set aside.
  state: "resume" | "passed" | "held";
  // Why it has not been resumed yet, in the judgement's own words.
  why: string;
}

/** A stopped work order's stand. */
export interface WorkOrderStop {
  // The first line of what the order stopped for.
  reason: string | null;
  // Null where the order is not first in its worker's queue, or still holds its checkout.
  place: WorkQueuePlace | null;
  failures: number;
}

/** What a task ran on, and whether that changed from what it was planned on. */
/** What the jobs that carried an item say of it, for its run record and its stages (docs/web.md, the TODO modal's state tab). */
export interface ItemRuns {
  // How many jobs ran it, and their time added up in seconds, null before one ended.
  attempts: number;
  seconds: number | null;
  // The provider and model its latest job answered on, as that job's answer line names them.
  ranOn: RanOn | null;
  // The newest plan its latest job laid out with its plan tool.
  plan: { title: string; state: "pending" | "running" | "done" }[];
  // Its latest job, where one ran as a run of its own, as a job line reads it: the agent it ran as and the run to open
  // its log at, when it started and ended, its tool calls and its tokens.
  latest: JobLine | null;
  // Every job that carried it, newest first, each a line whose log opens at the job.
  jobs: ItemJob[];
  // What the runs of the item's jobs say of each stage of its plan (the agency's `docs/api.md`, 「runs」): the
  // figures per numbered stage, the whole over every run, and the send going now. Null where the ledger was not
  // read or nothing ran; numbered stages stay empty where the agency answers no stage on its runs, which is what
  // an older agency leaves the stage lines without.
  figures: ItemFigures | null;
}

// How long a stage ran, how many tool calls it made, and what it spent: summed over every run the item's jobs
// left at that stage. A figure no run reported is null, which reads as none, not nought.
export interface StageFigures {
  // Worked seconds, not the waiting between the runs; the run going now is counted to the read.
  seconds: number;
  tools: number | null;
  spent: TokenSplit | null;
}

// A stage's figures beside the stage number the item's plan and review count from 1.
export interface StageFiguresAt {
  stage: number;
  // How many runs named the stage.
  runs: number;
  figures: StageFigures;
}

// The runs that name no stage, a send run before the agency stamped stages among them: how many, and what they
// worked, which the whole counts and no stage does.
export interface UnstagedFigures {
  runs: number;
  figures: StageFigures;
}

// The whole of an item's work as its runs report it, and where a send stands going.
export interface ItemFigures {
  // Numbered stages, in the plan's order; empty where no run named a stage.
  stages: StageFiguresAt[];
  // Over every run of every job of the item, numbered or not, so the stages' sum meets it where every run named
  // its stage.
  total: StageFigures;
  // Seconds every job waited for a seat before the stages it took up, which the total counts none of.
  waited: number;
  // What of the whole the runs naming no stage hold; null where every run named one, so the stages add up to it.
  unstaged: UnstagedFigures | null;
  // When the reading was made, in epoch seconds: the run going now holds no figures until it ends, so a screen
  // counts its seconds on from here. Null where no send is going; its stage is null where the agency answers no
  // stage on its runs, which is where the seconds go to the whole but to no stage line.
  running: { stage: number | null; from: number } | null;
  readAt: number;
}

// One job that carried an item, as its record reads it: the run it is named by, the agent its lines stand under, how it
// stands, and when it started and ended (epoch seconds).
export interface ItemJob {
  job: number;
  run: string;
  agent: string;
  state: "running" | "ended" | "stopped";
  startedAt: number;
  finishedAt: number | null;
  // Seconds its runs worked and seconds it waited for seats; null where the ledger was not read.
  worked: number | null;
  waited: number | null;
}

export interface RanOn {
  provider: string;
  model: string;
  changed: boolean;
}

// What chose a job's provider and model, the first of four that stands: its item's `model`, its role's forced provider,
// its repository's pin, or its role's order (the agency's `docs/repositories.md`, 「A model an item names」).
export type JobChosenBy = "item" | "forced" | "pin" | "order";

// What the TODO rows name before anything of an item has run (docs/web.md, the TODO panel's section): each worker's own road, and
// the road the running job of each item went out on, both `provider/model` with a registered engine under its model's
// own name, and what chose each running job's road where the agency says.
export interface TodoModelPlan {
  workers: Record<string, string>;
  // Each agent's own road by its name, for an item that names its agent.
  agents: Record<string, string>;
  running: Record<number, string>;
  chosenBy: Record<number, JobChosenBy>;
}

/** A running item's job in the testbed's queue, as its TODO row's line says it (docs/web.md, the TODO panel's section). */
export interface ItemTestbedTurn {
  itemId: number;
  // The command as the testbed names it.
  command: string;
  // Its place in its lane's line, counted from one; null while it holds a seat.
  place: number | null;
}

// One of the things an item's runs spent their time on, with the figures added up across every
// run of that item: a phase of the run, a tool it called, a co-worker it opened. The kind is
// what keeps the two levels apart — the phases divide the whole of the item's time between them
// and everything else happened inside one of them — so nothing may add a phase to a tool.
//
// The name is the CLI's own and is read out through the span vocabulary rather than shown as it
// stands. What a job spent is no length of time and is not one of these; it is read where an
// item's cost is read.
export interface TodoSpan {
  kind: "phase" | "tool" | "agent";
  name: string;
  seconds: number;
  // How many calls the seconds are added over — a tool called two hundred times is one of
  // these — and the tokens whoever stated them stated, which for a Claude Workflow branch is its own
  // figure and for everything else is nothing measured.
  times: number;
  tokens: number | null;
}

// One report bmo-job keeps of an item: what the one doing it told of it, as its kind — the closing account, an
// account on the way, or why the item waits — the words whole, who wrote them, and when, in unix seconds.
export interface TodoReport {
  id: number;
  kind: "final" | "progress" | "held";
  body: string;
  actor: string;
  at: number;
}

// One entry of an item's review as bmo-job keeps it: its kind, the stage it is about (null for the work whole) and
// the round, the words whole, who wrote them, the check a question, rejection or pass was on, and when, in unix
// seconds. The kinds are the ones bmo-job answers today (`docs/api.md`, 「Reviews」); an entry of a kind it learns
// afterwards still reaches the screen, which reads it by the name it arrived with.
export interface TodoReview {
  id: number;
  kind: "opened" | "report" | "question" | "answer" | "rejection" | "correction" | "pass" | "escalation" | "ruling" | "accepted";
  stage: number | null;
  round: number;
  body: string;
  actor: string;
  check: string | null;
  // The job whose work the entry examines, as the agency names it in the entry's reference; null where it names none.
  job: number | null;
  at: number;
}

// One commit an item's close merged and left waiting for its repository's batch deployment, with that repository as
// the record of closes names it, or none where the change was closed in one repository that named none. The commit
// is none where the close named none.
export interface WaitingCommit {
  repository: string | null;
  commit: string | null;
}

// One thing a job's own wait stands on: a round of background work its program left running, or a shell command its
// send holds open. `kind` is the agency's word for what it is (`subagent`, `workflow`, `shell` and the rest of the
// kinds it writes down), `description` the words the program launched it with and `command` the command line itself,
// each the machine's own text rather than anybody's UI words. `since` is when it began, in epoch milliseconds;
// `lastWroteAt` when its log last grew, `passed` and `failed` how far its runner says it has come — each null where
// the thing says nothing of its own, since a run that prints no summary line is no run with nothing failing.
export interface JobWaitItem {
  id: string | null;
  kind: string;
  description: string | null;
  command: string | null;
  since: number;
  lastWroteAt: number | null;
  passed: number | null;
  failed: number | null;
}

// What a job under way waits on, as the agency answers it (its `docs/api.md`, 「assignments and jobs」 and 「item
// states」): the kind of wait under `for`, the moment it began under `since`, the kind's own value under the key that
// names it, and each thing it stands on under `waits`. Every key stands in every answer, null or empty where the kind
// names nothing beside it, so a screen reads one shape of every wait. `resting` is told for the two kinds read of the
// machine's send: `true` while its round rests on work its program left behind, `false` while its send itself holds
// commands open. A short shell command is answered no wait at all: the agency tells one only once the oldest of them
// has stood as long as its `command_wait_seconds` asks.
export type JobWaitKind =
  | "background-work"
  | "command"
  | "answer"
  | "seat"
  | "road"
  | "card"
  | "supply"
  | "checkout"
  | "room"
  | "review";

export interface JobWait {
  for: JobWaitKind;
  since: number | null;
  resting: boolean | null;
  // The agent, or the role where none was named, whose seat a `seat` wait waits for.
  seat: string | null;
  // The repository whose checkout a `checkout` wait waits to be let go.
  checkout: string | null;
  // The card service a `card` wait waits on.
  service: string | null;
  // The question an `answer` wait waits an answer to, or a `seat` wait whose stage's own ask is open.
  question: number | null;
  // Whether the job gave its checkout up while that question waits.
  parked: boolean | null;
  // The check a `review` wait stands at, the report being before its orderer for it, and the orderer it stands before.
  check: string | null;
  orderer: string | null;
  // The send a `review` wait with no check owes of its own, `close` or `live`.
  owes: "close" | "live" | null;
  // Why a `seat` wait of a stage still waits, as one code, and the words the agency keeps with a `seat-wait` code or a
  // `room` wait, which no screen shows.
  reason: string | null;
  said: string | null;
  waits: JobWaitItem[];
}

// A job whose send has made no progress for the stall span while it still works: `since` is the moment the span began,
// in epoch milliseconds (the agency's `docs/api.md`, 「item states」).
export interface JobStalled {
  since: number;
}

// A job whose send keeps running the same check over a checkout that did not change, and keeps failing it: the command,
// how many runs failed that way, how many cases the last run failed where it said, the moment the first of them ended
// and the moment the checkout last changed, each in epoch milliseconds.
export interface JobLooping {
  command: string;
  runs: number;
  failed: number | null;
  since: number;
  changedAt: number;
}

// What one item was set to wait on, as the agency read it off the item's two labels (its `docs/api.md`,
// 「item states」): `named` and `reason` are the orderer's own words carried whole, and `parts` is that named thing
// read part by part, in the order the label wrote it. An agency that answers no list leaves `parts` out, which a
// screen reads as a wait it can only give the reason for.
export interface ItemWait {
  named: string | null;
  reason: string | null;
  parts?: WaitPart[];
}

// One part of what an item was set to wait on: `kind` is the form its words are written in, and the value of that
// form stands under the key it names (`item`, `seat`, `at`). The agency answers only the keys of a part's own form,
// so every other key may be missing as well as null, and a reader takes none of them as present. `raw` is the part as the label
// holds it, and `come` whether that thing has come: null where the agency could not tell, where the form is unknown,
// or where the seat whose own ask carried the wait could not be read.
export interface WaitPart {
  kind: "item-end" | "item-deploy" | "seat" | "moment" | "unknown";
  item?: number | null;
  seat?: string | null;
  at?: number | null;
  raw: string;
  come: boolean | null;
}

// An item another item's wait names, read as far as this console reached: its title, none where the job service
// holds no such item, and where it stands, in the agency's own code. The console's one reading of a wait's words
// (`#shared/queue-standing`) takes these beside the parts and says an item it never reached as what it is.
export interface WaitedItem {
  item: number;
  title: string | null;
  state: ItemPlaceState;
}

// Where an item stands on its whole road, as the agency answers it (its `docs/api.md`, 「item states」): the one
// reading a screen takes an item's place from, so the list, an item's page and a job's page cannot say different
// things about it. The answer is no sentence of anybody's language: `state` is a code and the rest are the facts of
// that code, each null or empty where the state names none, so a screen reads the same keys of every row.
export interface ItemPlace {
  item: number;
  // The place the item is at, one of the codes below. `unread` is the agency's own code for having read nothing that
  // decides an item's place, which is what an item is answered where the console reaches no agency or the agency
  // answers no row for it.
  state: ItemPlaceState;
  // The job of the item under way, where one stands and the place is the job's, the close's or a report going out.
  job: number | null;
  // The stage of the plan that job runs, counted from 1; none while its final report is taken or it runs no plan.
  stage: number | null;
  // How many stages that plan holds; none where the job runs no plan of stages.
  stages: number | null;
  // The stage of the plan that first works on the live system; none where the plan marks none.
  liveStage: number | null;
  // What a review under way waits on: `close` or `live`; none at any other moment of the review.
  reviewWaits: "close" | "live" | null;
  // The repository whose deployment the row waits for, and the commit it stands on.
  repository: string | null;
  commit: string | null;
  // Every commit of the change not live yet, in the order the change goes live.
  waitingCommits: WaitingCommit[];
  // What the item waits on and why, as whoever ordered it wrote it: the thing a `wait` named and the reason left
  // under `waiting-why`, both the orderer's own words, beside that named thing read part by part. An item waiting on
  // nothing answers neither, and a wait's words are made from these parts (`#shared/queue-standing`), never by
  // reading the named thing's own words again.
  wait: ItemWait | null;
  // Why an item in the queue with no job of it under way waits, answered beside `waiting` alone: one code the
  // console has fixed words for, kept on the item at the moment a job's end was delivered or a hold taken off, and
  // derived of its last ended job where no label stands (the agency's `docs/api.md`, 「item states」). Null at every
  // other place and where nothing of the item holds a reason.
  waitReason: string | null;
  // What the job of it under way waits on, and null where it waits on nothing or where the row names no job of the
  // item. The same answer `GET /jobs` gives beside the job, so a row, an item's page and an agent's row say one wait in
  // one way (`#shared/job-wait`).
  jobWaiting: JobWait | null;
  // Whether the job's send stands without progress, and whether it keeps failing the same check over a checkout that
  // did not change; each null where the mark does not stand.
  jobStalled: JobStalled | null;
  jobLooping: JobLooping | null;
  // Whose hold is what says the item's place, where a hold says one.
  heldBy: string | null;
  // The moment that place was reached, in epoch milliseconds, where the reading holds one.
  at: number | null;
}

// The places the agency answers, each in its own code (its `docs/api.md`, 「item states」). The words a person reads
// are the console's, one for every code of this list, in each language of its pack (docs/web.md, the TODO panel's
// section).
export type ItemPlaceState =
  | "unread"
  | "dropped"
  | "merged"
  | "reporting"
  | "done"
  | "stopping"
  | "held"
  | "awaiting-approval"
  | "closing"
  | "awaiting-deploy"
  | "deploying"
  | "waiting-seat"
  | "waiting-model"
  | "starting"
  | "reviewing"
  | "checking-live"
  | "working"
  | "waiting";

// One thing said in the conversation an item was asked in: who wrote it, when they wrote it (epoch seconds) and
// the words as they were said.
export interface TodoWord {
  who: string;
  at: number;
  text: string;
}

// One piece of work the owner is owed, as bmo-job keeps it. An item says three things of itself — the words it was
// asked in, what stands around the work and what the work is to reach — and each travels with its row.
export interface TodoItem {
  id: number;
  title: string;
  // The item's brief: the one text of a row raised before the three below were fields, in the original a job
  // reads. Empty on a row raised after, which writes no brief.
  instruction: string;
  // What the work is to reach, in the language the asker used. Null only on a row raised before the three were
  // fields, whose text is its brief (bmo-job's docs/api.md, 「Its three texts」).
  goal: string | null;
  // What stands around the work; null where the item carries no background.
  background: string | null;
  // The words the item was asked in, copied as they were said, in the order the item holds them; empty where the
  // filer had none to copy.
  conversation: TodoWord[];
  requester: string;
  requesterId: number | null;
  chatId: number | null;
  // Whether an approver's approval stands on it, and, below, whether the chat agent recommended it, which moves
  // nothing; neither says whether it still waits on the owner.
  approved: boolean;
  // Whether the item waits on the owner's approval: its state is `draft`, which is the job service's one word on it.
  // An item past it carries no approval where it opened by itself under an unattended label.
  awaitingApproval: boolean;
  recommended: boolean;
  done: boolean;
  // The queue's order, the lowest first and a negative number allowed.
  priority: number;
  // The item's place among the items of its own priority, the lowest first, what bmo-job orders a queue by
  // beside its priority and its number. The board is drawn in that order, which is the order the agency's free
  // seats ask for work in.
  position: number;
  status: string;
  // Why a dropped item was dropped, the note its drop was made with; null for every other row, and for a drop that
  // carried none.
  dropReason: string | null;
  // The model the item names its work for, its `model` label: the launch seats its job on whichever agent of its role
  // running that model is free, unless `agent` names one (the agency's docs/repositories.md, 「An agent an item
  // names」). Null where it names none or `auto`.
  model: string | null;
  // The agent the item names its work for, its `agent` label, which stands over `model`; null where it names none.
  agent: string | null;
  // The role whose agents a `model` label is taken among, its `role` label; null or absent where it names none and the
  // role is the one its job runs as.
  role?: string | null;
  // The agent the job under way for this item runs on, the agency's job `agentName`: what launched it, which a change
  // of the item's label never moves. Null or absent where no job of it is under way.
  jobAgent?: string | null;
  // The seat of each stage of the plan the job of the item's place runs, in the plan's order, null for one the agency
  // answered no seat. Empty or absent where that job is not under way or the agency answers no seats.
  jobStageSeats?: (JobStageSeat | null)[];
  // The provider and model the item's work last went out on, which `model` — `auto` above all — does
  // not say: a co-work item's own line as its order keeps it, any other item's latest run. Null until a
  // run of it has gone out (bmo-job's docs/work-orders.md 「The model a step ran on」).
  ranOn: RanOn | null;
  // Which worker is to do this work, and so which checkout it will be done in. It is an
  // assignment and not a record: the queue reads it to decide whose turn the item is, and the
  // job is launched on the worker it names. Null is unassigned, which is host work in an empty work folder.
  worker: string | null;
  // How many times this item has been run. One run needs no saying; more than one is what makes
  // a row read as an attempt of this item rather than as a thing of its own.
  attempts: number;
  // Where the item's stopped work order stands — what it stopped for, its place at the head of its
  // worker's queue and why it is not resumed yet, the failures counted — as the bot left it on the
  // order. Null where no order of the item is stopped.
  stopped: WorkOrderStop | null;
  // What the item's work order is standing on while it holds its worker's checkout, in the words
  // the bot's runner wrote there. Null where no order of the item holds one or none is waiting.
  holding: string | null;
  // The long wait the job running this item marked for itself (the agency's docs/agent-control.md 「A job's own
  // mark on a long wait」): what it waits on, the one thing whose life says it goes on, and when it
  // expects to be done. Null where no job of the item carries a mark, or its target has gone.
  waiting: { what: string; target: WaitTarget; until: number } | null;
  // Whether a backlog deployment holding the queue is waiting for this item's job to end.
  deployWaits: boolean;
  // Where the item stands on its whole road, as the agency answers it (its `docs/api.md`, 「item states」): the one
  // reading every screen's word for an item is made from this, and nothing of it is worked out here again. Every row
  // the console's server reads carries one, the agency's `unread` where it answered nothing, and the list is drawn
  // all the same. Every word, colour and mark the panel wears for a row, every chip that holds it, and which of its
  // acts stand to be offered are read off this code, beside only the item's own facts — its work order, who set a hold,
  // the item a merge carried its work into: which place a deployment under way carries, that an item its own job holds
  // until its close's commits go live is held by the deployment rather than set aside, and that a hold made while a run
  // of it still goes only winds down, are all in the code the agency answered. What each of its commits stands on while
  // it goes live is not a place and reads from the deployment the title bar stands.
  place: ItemPlace;
  // The items this item's wait names, read as far as the reading that made this row reached them: their titles and
  // where they stand, so a screen says what the item waits for rather than only that it waits. A row carries none
  // where its wait names no item, where it was written down by hand rather than read, or where the read of them
  // failed, and each of those is said as what it is.
  waitingOn?: WaitedItem[];
  // Whether the item's work order is under way, a run of it going or not: what it has in flight —
  // a step waiting for a place included — is what a stop ends.
  orderActive: boolean;
  // How long the work took, in seconds: every job that carried the item added up, because an
  // attempt that failed is time the item cost. Null until a job of it has finished, and a job
  // still running counts as nothing rather than as a figure that grows while it is looked at.
  seconds: number | null;
  // What that time went to, longest first: the phases the item's runs were divided into and
  // everything that happened inside them, whole. Which of them a screen has room for is the
  // screen's own to decide, so nothing is left out on the way here.
  spans: TodoSpan[];
  // What the owner said when they approved it — a remark or a question of their own — and null
  // where they said nothing.
  note: string | null;
  // Every report kept of the item, the closing ones first, the latest of them leading, and the rest after
  // them in the order they were written, and what the work left behind. Both empty on an item nobody has reported on, and on one
  // finished before a closing job was asked for its account.
  reports: TodoReport[];
  // How many times its work was sent back by its review.
  rejections: number;
  unfinished: string | null;
  // Whether that open matter still stands, and the one line saying what makes it no longer outstanding.
  // The note itself is never taken off the row: what is added is when it was resolved and why.
  unfinishedResolvedAt: number | null;
  unfinishedResolution: string | null;
  // When it was set aside, and the line saying why where one was given. Null on everything the
  // queue can still see.
  heldAt: number | null;
  heldReason: string | null;
  // Which kind of setting aside: the owner stopping the work mid-run (a stop), the owner winding it down to be
  // resumed (waiting to resume), the failure count (held for failures), waiting for an item that has not ended
  // (follow), a hold neither the owner nor an item's wait made (check), or null for the owner's plain hold.
  heldKind: "stop" | "pause" | "failure" | "follow" | "check" | null;
  // Its job notices switched off: why, and since when. Null while they are on.
  noticesOff: { reason: string; at: number } | null;
  // The item this one was merged into — its number, its title and when — and null on a row never
  // merged. A merged row waits for that item and is finished with it; the link stays once it is.
  mergedInto: number | null;
  mergedAt: number | null;
  mergedIntoTitle: string | null;
  // The items merged into this one, in number order, with whether each is finished.
  mergedFrom: MergedTodo[];
  createdAt: number;
  doneAt: number | null;
}

// One item merged into another, as the item it was merged into lists it.
export interface MergedTodo {
  id: number;
  title: string;
  done: boolean;
}

// The three lists the panel stands on: what is approved and unfinished, in the owner's order;
// what a room has asked for and the owner has not approved; and what was lately finished, which stays
// in the table as the record of it.
export interface TodoBoard {
  queue: TodoItem[];
  pending: TodoItem[];
  // What the owner has set aside for now. It is out of the queue and out of the requests waiting on
  // them, and it is kept apart rather than mixed in, because the whole of setting one aside is
  // not seeing it.
  held: TodoItem[];
  // What is merged into another unfinished item and waits for it. Kept apart like what is set
  // aside, since its work is carried by the row it names.
  merged: TodoItem[];
  done: TodoItem[];
  // How many finished items there are behind the page in hand — every one of them where nothing
  // is being searched for, and the ones that match where something is. It is what tells the
  // panel there is more to fetch, and what lets it say how far through it has got.
  doneTotal: number;
  // What was dropped: finished without being done, kept apart from what was done, newest first, as far as the page in
  // hand reaches, and how many there are behind it.
  dropped: TodoItem[];
  droppedTotal: number;
  // What the table's own columns hold, for the panel's conditions to be picked from: every worker
  // that does a row (an unassigned row being the built-in worker's), every room a request came from (null for one filed outside every room) and
  // every name a request was filed under. Read from the whole table and never narrowed, so a
  // condition that empties the list can still be changed to another.
  choices: TodoChoices;
  // How many rows the unfinished lists hold, whatever a search or a condition left of them.
  standing: TodoStanding;
  // Whether the owner has paused the auto-progression. It rides on the board because the panel
  // already asks for the board and the pause is a fact about this queue; it is read from the
  // archive like the rows are, so the screen says what is true whether the bot is up or not.
  paused: boolean;
  // A deployment holding the queue until no job is at work, apart from the owner's pause and let go by
  // another button: what it carries, what it takes away, whom it waits for and until when.
  deployHold: DeployHold | null;
}

// One line of the board as the board reads it, with the list it stands in: what a word naming one item reads in place of
// the whole board.
export interface TodoBoardRow {
  list: "queue" | "pending" | "held" | "merged" | "dropped" | "done";
  item: TodoItem;
}

export interface TodoStanding {
  queue: number;
  // The rows of the queue a job works on now, a held one still ending included, one waiting for its seat not.
  running: number;
  // The rows of the queue whose close merged their commit and that wait, no run going, for its deployment, those a
  // deployment under way carries among them.
  deploy: number;
  // Of those, the rows a deployment under way carries: counted by the panel from the deploy view, 0 as the server
  // answers it.
  deploying: number;
  pending: number;
  held: number;
  merged: number;
}

export interface TodoChoices {
  workers: string[];
  chats: (number | null)[];
  requesters: string[];
}

// One finished item whose unfinished note still stands, as the raising form offers it beside the note being viewed:
// enough to pick it by, its numbered strands among it, and nothing else, since the note itself is read on the row it
// belongs to (docs/web.md, the TODO panel's section). A note already resolved is none: it has been settled, and
// settling it again is a different act done on its own row.
export interface StandingNote {
  id: number;
  title: string;
  // The note's numbered strands, none where it numbers none and is taken up whole.
  strands: NoteStrand[];
}

// Who settled a question a job put to the owner: their own answer, wherever they gave it, or the job's
// recommendation, which bmo-job settles it with once its time runs out with no answer.
export type QuestionSettler = "owner" | "recommendation";

// One question a job stopped to ask the owner, as the console reads it. The job is standing
// still while it is open, which is why the console shows it rather than leaving it to the chat.
export interface JobQuestion {
  id: number;
  // The item the asking job is a run of, or 0 for a question asked with no item. A question is read back with its item
  // afterwards.
  todoId: number;
  // Who asked: the name the asking run gave, which its talk messages carry too.
  asker: string;
  // The person the question is put to, where it names the account whose person answers it: that account's name, null
  // where the account service does not name it; null where the question names no account.
  answerer: { name: string | null } | null;
  question: string;
  options: string[];
  // Which option the job would take by itself, counted from zero, where its recommendation is that option word for word;
  // null where it names no choice, as words of its own or none at all, so no choice wears the mark.
  recommended: number | null;
  // The free answer the job would take by itself where it names no choice; null on every other. The wait settles on
  // it, or on the recommended option, where nobody answers.
  recommendation: string | null;
  // The one line saying why the job would not decide this itself; empty where it named none.
  why: string;
  askedAt: number;
  // When the question settles on the recommendation if nobody answers, in seconds, as bmo-job holds it: the end of the
  // countdown while it runs; null while it stands stopped, and on a question with no due time, which nothing settles
  // in his place.
  dueAt: number | null;
  // The option a settled question was settled on, counted from zero; null while open or where it was settled in words.
  chosen: number | null;
  // The words a settled question was settled on where no option was taken: the owner's own, or the recommendation's.
  answer: string | null;
  // The seconds the countdown still had when they stopped it, or null while it runs.
  pausedLeft: number | null;
  settledAt: number | null;
  settledBy: QuestionSettler | null;
}

// One lot of words added to an item that already stands, as the archive's todo_notes holds it.
// The job screens' shapes, as bmo-job answers them (bmo-job's `docs/api.md`).

// The work is often already under way when the next condition is thought of, and this is where
// those words wait: who added them, when, and which job was running at that moment. Nothing
// edits or deletes one, so an item read afterwards says what was asked of it while it was being
// done.
export interface TodoNote {
  id: number;
  todoId: number;
  author: string;
  // Who the author is in Telegram, where the words came from somebody the archive knows.
  authorId: number | null;
  text: string;
  addedAt: number;
  jobId: number | null;
  // When a running session was handed these words. Null is a note no running job has been handed.
  deliveredAt: number | null;
  // Whether the words may be in a run already: a change of the chat agent's made after them has been handed
  // to a job, or they were handed themselves. Taking them back does not reach into that run.
  carried: boolean;
  // "change" is the chat agent's change to the item's brief, the only kind a running job is handed; null is
  // words a person, a supervisor or a job added.
  kind: "change" | null;
  // When the words were taken back, and by whom. The row stays where it is and is marked instead
  // of being deleted, so the item still says that this was asked and then withdrawn; no reading
  // and no prompt carries it again.
  removedAt: number | null;
  removedBy: string | null;
}

// One change of an item's approval, given or taken back, as the item's approval record keeps it
// (docs/todo.md, 「Approval」): whose hand it was, the road it came by and when, in seconds. The way
// an approval came is null on one taken back.
export interface TodoApproval {
  id: number;
  // An approver's approval, which lets the item's work begin, or the chat agent's recommendation, which moves nothing.
  kind: "approval" | "recommendation";
  // The caller whose token gave it, or null for the shared token or one recorded with no caller.
  caller: string | null;
  at: number;
}

// What the console asks the bot to do to one row. reorder carries the whole queue in its new
// order rather than a step, since dragging says where every row stands rather than which way one
// of them went. resolve carries the line that says why a finished item's unfinished note no longer stands.
export type TodoAction =
  | "approve"
  | "move"
  | "top"
  // Behind every other row of the queue, in one step; the rest keep their numbers.
  | "bottom"
  | "drop"
  | "reorder"
  | "resolve"
  // A new row raised out of an unfinished note being read, on the reader's own words about it.
  | "raise"
  // Words added to an item that already stands. They accumulate on the row rather than replacing
  // anything, and a job that is running when they land is handed them before it may report.
  | "append"
  // One of those lots of words taken back. It is marked rather than deleted, so the item keeps
  // the record that it was said; what it asked for reaches no later reading and no later prompt.
  | "unappend"
  // Set aside for now, and taken back. Neither is a deletion: the row keeps its place.
  | "hold"
  | "release"
  // Its job notices switched off, with the reason required, and switched back on.
  | "notices_off"
  | "notices_on"
  // The check its supervisor left to the reader on it marked done: it leaves the notices tab.
  | "checked"
  // Set aside as the owner's stop: whatever of the item is running is ended now, and what it finished is
  // kept to resume from once the hold is taken back. A reason is required.
  | "stop"
  // Which worker is to do it. An assignment, not a record: it is what the queue reads to decide
  // whose turn the item is.
  | "worker"
  // The provider and model its jobs go out on, its `model` label: `<provider>/<model>`, or `auto` for the agency's choice.
  | "model"
  | "agent";

// A check left to the reader on an item whose work is done (docs/web.md, 「The side panel」): what only the reader can
// look at, decide or do, in the reader's language as the supervisor that took the item's report wrote it.
export interface OwnerCheck {
  id: number;
  title: string;
  check: string;
}

// One moment a held item's hold waits for (docs/web.md, 「The side panel」): the item waited on, whether it waits for
// that item to be done or to go live, and how it stands, null while it is still to come.
export interface HeldWait {
  item: number;
  until: "done" | "live";
  outcome: "met" | "unreachable" | null;
}

// A held item as the notices tab shows it: its number, its title, why it is held and what its hold waits for.
export interface HeldItem {
  id: number;
  title: string;
  reason: string;
  // `follow` where the hold waits for an item that has not ended, `check` where neither the owner nor such a wait
  // made it, null for the owner's own hold.
  kind: "follow" | "check" | null;
  waits: HeldWait[];
}

export interface TodoActionResult {
  ok: true;
  // The number of the row a raising made, so the console can name it back rather than leaving the owner
  // to go and find it. Absent for every other verb, which makes no row.
  raised?: number;
  // How many runs a stop asked to end. Absent for every other verb.
  stopped?: number;
}

export interface QuestionAnswerResult {
  ok: true;
}

// A question's clock stopped or started again: what the countdown has left while stopped, and
// the time the question now settles by.
export interface QuestionPauseResult {
  ok: true;
  pausedLeft: number | null;
  dueAt: number | null;
}

// What the bot answers a launch with. The unit is up; the run itself is watched in the log.
export interface LaunchResult {
  ok: true;
}

// What the bot answers a word to a worker with. It is written down and handed to that worker's
// own session; what the worker answers reaches the owner's private chat, not this call.
export interface WorkerWordSent {
  ok: true;
}

// What the bot answers when the auto-progression is switched. The queue result is what the
// naming a resume asks for found; a pause names nothing and answers null. A resume lets go of the
// owner's pause alone, so it says whether a deployment's hold still stands.
export interface QueuePauseChanged {
  ok: true;
  paused: boolean;
  queue: string | null;
  deployHold: boolean;
}

// What the bot answers when the deployment's hold is let go by hand: what the naming the queue is
// then told found.
export interface DeployHoldReleased {
  ok: true;
  queue: string | null;
}
