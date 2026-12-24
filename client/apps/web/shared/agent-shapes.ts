// The shapes of agents, their providers, models and roles.

import type { GatePartView } from "./console-shapes";
import type { PushKind } from "./config";
import type { RunRoad, SpendFigure } from "./room-shapes";
import type { TokenSplit, UsageTally } from "./usage-shapes";

// The agency's shapes (the agency's `docs/api.md`).

/** The providers an agent runs on, one name to each provider the agency carries. */
export const agentProviderNames = ["claude-code", "codex", "openrouter", "registered", "deepseek", "anthropic"] as const;

export type AgentProviderName = (typeof agentProviderNames)[number];

// The sorts of thing a `context` line carries, as its name: which of the things put in front of a
// send before it ran this one was. The writer settles it — a picker's library and a standing entry
// each answer for their own — and a sort this list does not know still reads as what it is.
// What a line says became of what it records, in the writer's own words.
// How a reference document went in, on its `context` line: its full text with that send, or a
// one-line mark for a version the session already held.
export type AgentLogContextState = "attached" | "held";

// One line of what an agent did, as whoever read that run's stream wrote it down. The bot
// writes it and this app only reads it.
// The tool a line is about, as its chip shows it.
export interface AgentLogTool {
  name: string;
  icon: string | null;
}

export interface PushDevice {
  endpoint: string;
  kinds: PushKind[];
  createdAt: number;
  lastSentAt: number | null;
}

// What the console can say about push before a browser has been asked anything: whether this
// machine holds keys at all, the public half a browser needs to subscribe, and the devices
// already subscribed under this account.
export interface PushState {
  configured: boolean;
  publicKey: string | null;
  devices: PushDevice[];
}

// What one notification carries. It is a nudge to open the console rather than the thing
// itself: a line to read at a glance and where to go for the rest of it.
export interface PushPayload {
  // The kind of news, or `test` for the account screen's test ring, which no device can refuse.
  kind: PushKind | "test";
  title: string;
  body: string;
  // Where pressing it goes, as a path inside the console.
  url: string;
  // What this notification is about, so a second one about the same thing replaces it on the
  // screen instead of standing beside it.
  tag: string;
  // Shown without a sound, on a device that already rang for the same thing.
  quiet?: boolean;
}

// Every provider the bot carries, as the bot names them.
export type AgentMode = AgentProviderName;

// The agency screens' shapes, as the agency, bmo-job and the receiver answer them (each one's `docs/api.md` or `docs/boundary-api.md`).

// What one run of an agent spent, named by the run its log lines are kept under. A send of the chat agent's
// chat carries its whole round — the roads of every run of it and their sum — and any other run
// carries its own reading with no roads. A run nothing was recorded for has no spend.
export interface RunFigures {
  run: string;
  roads: RunRoad[];
  spend: SpendFigure | null;
}

// Which of the agency's two axes or its places an entry of the agent list is (the agency's docs/agents.md, 「Two
// axes」): a supervisor, a role, or a repository.
export type AgentAxis = "supervisor" | "role" | "repository";

// One run a role's slot is let in for now, as the agency's `GET /slots` answers it: the path it works at, the
// provider and model it went out on, the source that asked for it, since when it holds the slot, in epoch
// milliseconds, the role session it is bound to, the run its binding names — for a slot on a role session, the run of
// that session's send while one runs —, the job whose run it is, and the line naming its work. A field the answer
// does not carry stands as none.
export interface RoleSlotRun {
  role: string;
  path: string | null;
  provider: string | null;
  model: string | null;
  source: string | null;
  since: number | null;
  session: string | null;
  runName: string | null;
  jobId: number | null;
  title: string | null;
  // The agent of the role the run was let in on; none where the agency names none.
  agent: string | null;
  // The place of that agent's seat; none where the agency names none.
  seatPlace: string | null;
  // The room the run ledger says the run works for, where it names one; read only where a list stands it.
  roomId: number | null;
}

// One checkout of a repository, as the agency answers it: its name, path and node, and the job holding it where one
// does — the job, its item and the role it runs as —, each none where it is not held or the answer does not say.
export interface RepositoryCheckout {
  name: string | null;
  path: string | null;
  node: string | null;
  jobId: number | null;
  itemId: number | null;
  role: string | null;
}

// One entry of the console's agent list: a supervisor, a role or a repository, as the agency's own lists answer it.
// Every field belongs to one axis and stands empty — null, false, nought or no entries — on the others.
export interface AgentSummary {
  name: string;
  kind: AgentAxis;
  // What the entry is called: a supervisor's and a repository's label, and a role's name alone. Null where the answer
  // names none.
  label: string | null;
  // The other names the owner calls a supervisor by.
  aliases: string | null;
  // The mark the agency answers for a supervisor and a repository; null where it answers none.
  icon: string | null;
  // How a supervisor's session is carried (the agency's docs/supervisors.md): one session across its rooms or one in
  // each, its window's rounds or its settings' pieces, and whether it answers every room that names nobody.
  sessionScope: "agent" | "room" | null;
  promptShape: "window" | "pieces" | null;
  defaultAnswerer: boolean;
  // A supervisor's road, or the provider a role's next run goes out on with the model and effort its roads name there,
  // and why a role's runs wait; each null where the agency names none.
  provider: string | null;
  model: string | null;
  effort: string | null;
  waitingFor: string | null;
  // A role's line, how many of its runs go and wait, its cap, and the runs its slots hold now.
  line: string | null;
  running: number;
  waiting: number;
  maxConcurrent: number | null;
  runs: RoleSlotRun[];
  // A repository's path, the node it stands on, and its checkouts.
  path: string | null;
  node: string | null;
  checkouts: RepositoryCheckout[];
}

// One job of a worker's as the foot of its screen reads it, the way the CLI's own status line does:
// which item it is, how long it went, how many tools it called and what each model it used spent.
export interface JobLine {
  // The job itself, by its number: what its log is read by and what its run's name is built from.
  job: number;
  // Its run's one name (docs/web.md, 「A run is named by the run its log lines are kept under」).
  run: string;
  // The agent under whose name the job's log lines stand: the worker it ran on, the agent of its session.
  agent: string;
  todoId: number | null;
  title: string | null;
  // Why a job with no item was launched, as its launcher wrote it.
  purpose: string | null;
  startedAt: number;
  // Null while the job runs.
  finishedAt: number | null;
  tools: number;
  // One entry a model, read off the usage rows of a finished job and off the session record of a
  // running one. Empty where neither has anything to say.
  models: Array<TokenSplit & { model: string }>;
  // What the job's send spent, every model's together: the agency's own figure once the job has ended, and while it
  // runs what its run's requests have reported so far. Null where nothing has been reported.
  spent: TokenSplit | null;
}

// A job's prompt as a person reads it (the agency's docs/worker-language.md, 「A job's prompt」): its Korean
// reading, and the English its worker was handed where that says something else.
export interface JobPrompt {
  text: string;
  english: string | null;
}

// What one agent's sessions carry now, as the agency counts it for the agent's jobs.
export interface AgentContext {
  agent: string;
  contextTokens: number;
}

// What one agent has cost over a window, counted from the rows the bot writes as each of its
// runs answers. Every run carries the name of the agent that made it, so this is a real sum per
// agent — and an agent with no row at all is simply absent, which is not the same as nought.
export interface AgentTokenUsage extends UsageTally {
  agent: string;
}

export interface RoleView {
  name: string;
  label: string;
  bundles: { name: string; label: string }[];
}

export interface AgentList {
  reachable: boolean;
  // The supervisors, then the roles, then the repositories, each in the order the agency lists them.
  agents: AgentSummary[];
  // Every role, with the bundles it gives, in the order the agency lists them; empty while it is not answering.
  roles: RoleView[];
  // The line a job's run goes out on: the line of the role the agency's newest job ran as, null where it lists no
  // job. A role on another line is one a runner runs as (docs/web.md, 「Home screen」). Absent before the list arrives.
  jobLine?: string | null;
  // The gate order is the gate unit's; null while no unit answers it.
  gateOrder: GatePartView[] | null;
  // The registration name of the receiver's default answerer, whose rounds are the chat agent's; null where the
  // receiver did not say.
  defaultAnswerer: string | null;
}

// The kinds of line an agent's log holds, in the words the writer stores. A `context` line is
// what a send was handed before it ran, and its name says which sort of thing that was.
export type AgentLogKind =
  | "start"
  | "thinking"
  | "text"
  | "tool"
  | "tool-result"
  | "prompt"
  | "context"
  | "note"
  | "end"
  // A pane program's record of what its send is doing — the phase, a call starting or settling, the usage, how full
  // the session stands — and the answer it gave (the agency's docs/run-records.md, 「Agent log」).
  | "progress"
  | "answer";

export type AgentLogState = "requested" | "running" | "succeeded" | "failed" | "unverified" | "unavailable" | AgentLogContextState;

export type AgentLogContext =
  | "room"
  | "memory"
  | "person"
  | "document"
  | "situation"
  | "knowledge"
  | "archive";

export interface AgentLogLine {
  id: number;
  agent: string;
  // Which single run of that agent the line belongs to, so the screen knows where one run
  // ends and the next begins.
  run: string;
  chatId: number | null;
  at: number;
  kind: AgentLogKind;
  // The tool a call or its result is about; an MCP tool keeps its own name, as its road wrote it.
  name: string | null;
  // How a call or its result shows the tool: the tool's own name — an MCP tool's without its server
  // — and the icon the tool declares, or null for the one icon every other tool takes. Null on a line
  // about no tool.
  tool: AgentLogTool | null;
  // The Task call this line came out of, so a co-worker's branch reads on its own.
  parent: string | null;
  // The tool_use id: a call carries its own, a result carries the id of the call it answers.
  ref: string | null;
  // How the run itself said that line ended: a call requested, a result succeeded or failed. Null
  // on a line whose writer said nothing of the sort.
  state: AgentLogState | null;
  // Whether the line was cut at the per-line cap.
  truncated: boolean;
  text: string;
  // What a result changed, file by file, where a job's record holds it: a file tool's one file, or
  // every file a shell command changed. Empty on every other line.
  patches: AgentLogPatch[];
  // Files a shell command changed that the provider counted but did not record.
  patchesMore: number;
  // What the agency's call clock said of a tool call, on a note it wrote; absent or null on every other line (the
  // agency's `docs/agent-control.md`, 「A run's tool calls are held to a clock」).
  clock?: AgentLogClock | null;
  // The move of a job's review a note records, as the fields the agency kept on it (its `docs/job-review.md`, 「The
  // record」); absent or null on every other line.
  review?: AgentLogReview | null;
}

// One move a job's review made, as the agency writes it down: the move's code, the stage of the plan and the round it
// was made at (the stage null where the job runs no plan), and who made it.
export interface AgentLogReview {
  code: string;
  stage: number | null;
  round: number;
  actor: AgentLogReviewActor;
}

export type AgentLogReviewActor = "supervisor" | "owner" | "verifier" | "agency";

// What befell a call when the clock wrote: it began, it was still running, the supervisor was asked about it, kept
// it, could not be asked, it was cut, or it ended.
export type AgentLogClockEvent = "started" | "running" | "asked" | "kept" | "ask-failed" | "cut" | "ended";

// One note of the agency's call clock, as fields: the call's id where the note carries one, the tool, the one-line
// summary of its command, its process, how long it had run, and what each event adds.
export interface AgentLogClock {
  event: AgentLogClockEvent;
  call: string | null;
  tool: string;
  command: string;
  pid: number | null;
  elapsedMs: number | null;
  silentMs: number | null;
  keptMs: number | null;
  why: string | null;
  cut: "no-progress" | "no-process" | "supervisor" | "stop" | null;
  outcome: "completed" | "failed" | "ended-with-send" | null;
}

// One run of changed lines as the provider recorded it: where it starts and how long it is on
// either side, and its lines, each led by "+", "-" or a space.
export interface AgentLogHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: string[];
}

// What was done to one file. An edit carries its hunks and no type; a write says whether it
// created the file or replaced it, and a created or deleted file comes as its content with no
// hunks. `by` says whether a file tool made the change or a shell command did, which is what the
// terminal heads it by.
export interface AgentLogPatch {
  filePath: string;
  type: "create" | "update" | "delete" | null;
  by: "tool" | "command";
  hunks: AgentLogHunk[];
  content: string | null;
  // The change is bigger than the screen is sent; the result is read the ordinary way instead.
  tooLarge: boolean;
}

// The seat one stage's own send took, as the job's review answers it (the agency's `docs/job-review.md`,
// 「Stages」): what it runs as, and what it settled on once its send opened. Every field is null where the answer
// names none, which is what an agency that answers no per-stage seat leaves every stage with.
export interface JobStageSeat {
  // The kind of stage it is — `investigation`, `implementation` or `verification` — as the agency's plan names it.
  key: string | null;
  role: string | null;
  agent: string | null;
  provider: string | null;
  model: string | null;
  // Whether its send has settled a seat yet; false for a stage the job has not reached.
  taken: boolean;
  // The part it works where the work was divided into parts, its place among them counted from 1, and how many
  // there are; each null where it works no part.
  part: string | null;
  partIndex: number | null;
  parts: number | null;
}

// What a stage's send last reported, off the item's review: its words, who wrote them and when, in epoch seconds.
export interface JobStageReport {
  body: string;
  actor: string;
  at: number;
}

// Where one stage of a job stands: over and done, its send going or its report under review, or not come to yet.
export type JobStageState = "done" | "running" | "waiting";

// One stage of a job's plan, as the console server folds the job's own review, the runs its sends left on the
// ledger and its item's review into it, for the job modal's stage list (docs/web.md, 「Where the log comes
// from」).
export interface JobStage {
  // The stage's place in the plan, counted from 1.
  n: number;
  // The plan's own sentence for the stage; null where the plan left it blank.
  label: string | null;
  seat: JobStageSeat | null;
  state: JobStageState;
  // What its runs took, in seconds, summed over the ledger's spans and counted to the reading while one runs;
  // null where neither the ledger nor the review says how long it stood.
  seconds: number | null;
  // Seconds its job waited for a seat before taking it up; null where nothing says, a stage not reached among them.
  waited: number | null;
  // Whether that wait goes now, `waited` counted to the reading.
  waiting: boolean;
  // How many times its work was sent back, counted from the item's review.
  rejections: number;
  report: JobStageReport | null;
}

// One job's stages, in its plan's order, as `GET /api/jobs/{jobId}/stages` answers them.
export interface JobStages {
  job: number;
  // Empty where the job runs no plan of stages, which is what a job of one stage does.
  stages: JobStage[];
}

// How long some stages took: how many there were, their seconds together and the average of one.
export interface StageTime {
  stages: number;
  seconds: number;
  average: number;
}

// The stages one role ran on one model; each null where the stage's seat names none.
export interface StageSeatTime extends StageTime {
  role: string | null;
  model: string | null;
}

// The stages of one kind, `investigation`, `implementation` or `verification`, together and by seat.
export interface StageKindTime extends StageTime {
  key: string;
  seats: StageSeatTime[];
}

// The stage times over the jobs read, as `GET /api/stage-statistics` answers them.
export interface StageStatistics {
  // The jobs some stage of which is counted, and when the oldest of them started, in epoch seconds.
  jobs: number;
  since: number | null;
  kinds: StageKindTime[];
}

export interface AgentLogPage {
  lines: AgentLogLine[];
  // Whether another page waits on the side this one was read towards: older lines for the page
  // a screen opens on, newer lines for a page read forward from a moment in the log.
  hasMore: boolean;
  // Only a page a screen opens at — a moment in the log, or one run — says this, since such a page has the log
  // above its head.
  hasOlder?: boolean;
  // The page a link names where the agency holds no such run: the screen says the log cannot be read.
  unavailable?: true;
  // A followed background line has left its room's list, so no more lines are asked after.
  ended?: boolean;
}
