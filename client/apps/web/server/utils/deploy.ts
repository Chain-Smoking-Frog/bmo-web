import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { deployPhase, readDeployProgress } from "#shared/deploy-progress";

import { holdOf, readDeployHold } from "./todos";

import type { DeployCommit, DeployEnd, DeployLogLine, DeployRunView, DeployView, DeployWaiting } from "#shared/types";
import type { DeployProgress, ProcessStands } from "#shared/deploy-progress";

// The deployment as the title bar reads it (docs/web.md, 「Deployment in the title bar」): the testbed's progress
// record (the testbed's `docs/deploy.md`, 「What a deployment says of itself as it runs」) of every unit whose deploy
// root the `DEPLOY_ROOTS` setting lists or a folder of `DEPLOY_ROOTS_UNDER` holds, whether the run behind each still runs, the commits the deploy carries,
// and the deployment's hold, which bmo-job keeps. None of the records asks a unit, so the reading stands while the
// units restart under a deployment; a console that lists no root has no deployment to show.

// The record's file under a deploy root, the record a finished deployment leaves, and its one line a deploy.
const RECORD_FILE = "deploy-progress.json";
const DEPLOYED_FILE = "deployed.json";
const DEPLOY_LOG_FILE = "deployed.log";
// The build tree the testbed keeps the repository in under a deploy root, whose own log carries the commits between
// two deploys.
const EXPAND_DIR = "deploy-expand";

// The deploy roots standing in a folder: each folder of it holding a deployment's record, running or finished, so a
// unit installed after the setting was written shows as well. The record is what makes a folder a deploy root, the
// testbed writing it under the root it deploys to and nowhere else, so no folder name is asked. None where the folder
// cannot be read.
function rootsUnder(folder: string): string[] {
  try {
    return readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(folder, entry.name))
      .filter((root) => existsSync(join(root, RECORD_FILE)) || existsSync(join(root, DEPLOYED_FILE)))
      .sort();
  } catch {
    return [];
  }
}

/** The deploy roots: those the setting lists, separated by `:`, then every one the folders `DEPLOY_ROOTS_UNDER` names
 * hold, each once. */
export function deployRoots(environment: Record<string, string | undefined> = process.env): string[] {
  const listOf = (value: string | undefined): string[] => (value ?? "").split(":").map((root) => root.trim()).filter((root) => root !== "");
  const roots = [...listOf(environment.DEPLOY_ROOTS), ...listOf(environment.DEPLOY_ROOTS_UNDER).flatMap(rootsUnder)];

  return roots.filter((root, at) => roots.findIndex((other) => resolve(other) === resolve(root)) === at);
}

// The state the kernel says a process stands in once it has ended and nothing has collected it: its number is
// still there, and its work is not.
const UNCOLLECTED = "Z";

// Where the kernel's line for a process carries the kernel's own moment for its start, counted among the
// fields after its name, which begin with its state.
const START_TICKS = 19;

// What the machine says of a process it still describes: its state and the kernel's own moment for its start,
// in clock ticks since the boot. Nothing the runtime holds reads the machine's process record, so its line is
// counted as `proc(5)` lays it out: the second field is the process's name in parentheses and may itself hold
// spaces or parentheses, so what follows it is counted from the last closing parenthesis.
function kernelRecord(pid: number): { state: string; startTicks: string } | null {
  let line: string;

  try {
    line = readFileSync(`/proc/${pid}/stat`, "utf8");
  } catch {
    return null;
  }

  const named = line.lastIndexOf(")");

  if (named < 0) return null;

  const fields = line.slice(named + 1).trim().split(/\s+/);
  const state = fields[0];
  const startTicks = fields[START_TICKS];

  return state === undefined || startTicks === undefined ? null : { state, startTicks };
}

// The machine's boot, which every mark of this boot begins with; it cannot change while the console server
// runs, so it is read once. Empty where the machine does not name it.
let boot: string | null = null;

function bootMark(): string {
  if (boot !== null) return boot;

  try {
    boot = readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim();
  } catch {
    boot = "";
  }

  return boot;
}

/** The machine's mark for a process of this number — its boot and the kernel's own moment for its start, in one
 * string, as the testbed writes it into a progress record — or null where none stands for it. */
export function processMark(pid: number): string | null {
  const seen = kernelRecord(pid);

  return seen === null || seen.state === UNCOLLECTED ? null : `${bootMark()} ${seen.startTicks}`;
}

/**
 * Whether the process a progress record names is still the one that wrote it (the testbed's `docs/testbed.md`,
 * 「A holder that dies lets go」). The machine gives a number out again once its process goes, so where the
 * record carries the machine's mark for its process the mark answers and the number alone never does: a number
 * the machine has since handed to another process, or to one that has ended and waits to be collected, is a run
 * that has gone, and its record is cut off. Where the machine will not describe the number at all the record
 * keeps its process, since a run the console cannot read is nobody's to cut, and a record carrying no mark —
 * one an earlier testbed began — is read by its number alone.
 */
export function processStands(pid: number, mark: string | null): boolean {
  if (pid <= 0) return false;

  const seen = kernelRecord(pid);

  if (seen === null) return numberStands(pid);
  if (seen.state === UNCOLLECTED) return false;

  return mark === null || `${bootMark()} ${seen.startTicks}` === mark;
}

/** Whether a process of this number is there to be signalled at all, whoever it belongs to. */
function numberStands(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    // Refused means it is there and is someone else's.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** The record and when it was last written, or nothing where there is none, with the unit whose run it is: its
 * deploy root's own folder name, and the root the record, its deploy log and its build tree stand under. */
export interface DeployReading {
  unitName: string | null;
  record: DeployProgress | null;
  writtenAt: number | null;
  root?: string | null;
  /** Whether the process of a run under way stood the moment its record was read; none for a record that ended. */
  stood?: boolean;
}

/** Every listed root's record, in the order the roots stand, each with whether its run's process stood as it was read. */
export function readDeployReadings(roots: readonly string[] = deployRoots(), stands: ProcessStands = processStands): DeployReading[] {
  return roots.map((root) => ({ ...readStanding(join(root, RECORD_FILE), stands), unitName: basename(root), root }));
}

// A record read with whether its run's process stands, judged the moment it is read rather than later in the answer: a
// run that ends writes its ending and then goes, so a record read just before its ending and weighed after its process
// went would read cut off. A run under way whose process is gone is read once more, and an ending written meanwhile
// stands for it; only a record still unended with its process gone is a run cut off.
function readStanding(path: string, stands: ProcessStands): Omit<DeployReading, "unitName"> {
  const read = readDeployReading(path);

  if (read.record === null || read.record.ending !== null) return read;
  if (stands(read.record.pid, read.record.processStart)) return { ...read, stood: true };

  const again = readDeployReading(path);

  if (again.record !== null && again.record.ending !== null) return again;

  return { ...read, stood: false };
}

/**
 * Each run's process as it stood when its record was read, so one answer weighs every record with the moment it was
 * read and never one read before its run ended against the process gone by the time the answer is built; a run read
 * with no judgement is judged now.
 */
export function standsAsRead(readings: readonly DeployReading[], now: ProcessStands = processStands): ProcessStands {
  const stood = new Map<string, boolean>();

  for (const reading of readings) {
    if (reading.record !== null && reading.stood !== undefined) stood.set(`${reading.record.pid} ${reading.record.processStart}`, reading.stood);
  }

  return (pid, mark) => stood.get(`${pid} ${mark}`) ?? now(pid, mark);
}

/**
 * The run the mark stands: a run under way before any that ended, the one begun last where several run at once;
 * with none under way, the one that ended last, a run cut off counting as ended at its record's last write.
 */
export function shownReading(readings: readonly DeployReading[], stands: ProcessStands = processStands): DeployReading {
  const held = readings.filter((reading) => reading.record !== null);
  const running = held.filter((reading) => deployPhase(reading.record!, stands) === "running");
  const endOf = (reading: DeployReading): number => reading.record!.ending?.at ?? reading.writtenAt ?? reading.record!.startedAt;
  const latest = (pool: DeployReading[], when: (reading: DeployReading) => number): DeployReading | undefined =>
    pool.reduce<DeployReading | undefined>((best, one) => (best === undefined || when(one) > when(best) ? one : best), undefined);

  return latest(running, (reading) => reading.record!.startedAt) ?? latest(held, endOf) ?? { unitName: null, record: null, writtenAt: null, root: null };
}

/** Every run under way, each read with the commits it brings live: several units deploy at once. */
export function runningDeployRuns(readings: readonly DeployReading[], stands: ProcessStands = processStands): DeployRunView[] {
  return readings
    .filter((reading) => reading.record !== null && deployPhase(reading.record, stands) === "running")
    .map((reading) => deployRunView(reading.record!, reading.writtenAt, reading.unitName, stands, readDeployCommits(reading)));
}

export function readDeployReading(path: string | null): Omit<DeployReading, "unitName"> {
  if (path === null) return { record: null, writtenAt: null };

  let text: string | null;

  try {
    text = readFileSync(path, "utf8");
  } catch {
    text = null;
  }

  const record = readDeployProgress(text);

  if (record === null) return { record: null, writtenAt: null };

  try {
    return { record, writtenAt: statSync(path).mtimeMs };
  } catch {
    return { record, writtenAt: null };
  }
}

// A deployment's own record of what it put live, and one line of its log of every deploy before it.
interface DeployedRecord {
  commit: string;
  subject: string;
  version: string | null;
  todoId: number | null;
}

interface DeployLogEntry {
  at: string;
  commit: string;
  subject: string;
}

function numberIn(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value)) return Number(value);

  return null;
}

// The item a deployed record names, where it names one: the field a record of this console's carries, or the first
// item of a list, which a record of another unit may write.
function itemInRecord(record: Record<string, unknown>): number | null {
  const direct = numberIn(record.todoId) ?? numberIn(record.item);

  if (direct !== null) return direct;

  const items = Array.isArray(record.items) ? record.items : [];

  for (const item of items) {
    const found = numberIn(item) ?? (typeof item === "object" && item !== null ? numberIn((item as Record<string, unknown>).id) ?? numberIn((item as Record<string, unknown>).todoId) : null);

    if (found !== null) return found;
  }

  return null;
}

function readDeployedRecord(root: string): DeployedRecord | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(root, DEPLOYED_FILE), "utf8"));
    const record = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
    const commit = typeof record?.commit === "string" ? record.commit : null;

    if (record === null || commit === null) return null;

    return {
      commit,
      subject: typeof record.subject === "string" ? record.subject : "",
      version: typeof record.version === "string" ? record.version : null,
      todoId: itemInRecord(record)
    };
  } catch {
    return null;
  }
}

function readDeployLog(root: string): DeployLogEntry[] {
  let text: string;

  try {
    text = readFileSync(join(root, DEPLOY_LOG_FILE), "utf8");
  } catch {
    return [];
  }

  return text.split("\n").flatMap((line) => {
    const match = /^(\S+)\s+([0-9a-f]{7,40})\s+(.*)$/.exec(line.trim());

    return match === null ? [] : [{ at: match[1]!, commit: match[2]!, subject: match[3]! }];
  });
}

// The checkout inside the build folder: the testbed puts the working tree under the folder at the repository's
// original absolute path, so the first folder holding a `.git` is it. Links are not followed, so a repository
// lying beside it by link is never taken. None where the folder holds no checkout.
function checkoutIn(expand: string): string | null {
  let level = [expand];

  while (level.length > 0) {
    const next: string[] = [];

    for (const folder of level) {
      if (existsSync(join(folder, ".git"))) return folder;

      try {
        for (const entry of readdirSync(folder, { withFileTypes: true })) {
          if (entry.isDirectory()) next.push(join(folder, entry.name));
        }
      } catch {
        continue;
      }
    }

    level = next.sort();
  }

  return null;
}

// The repository's own log, read in the build tree the deploy root keeps, which is a checkout of the repository at
// the commit it last expanded.
function gitIn(root: string, args: readonly string[]): string | null {
  const tree = checkoutIn(join(root, EXPAND_DIR));

  if (tree === null) return null;

  const done = Bun.spawnSync(["git", "-C", tree, ...args], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });

  return done.exitCode === 0 ? done.stdout.toString() : null;
}

// The commits between two deploys, oldest first, each with its subject.
function carriedBetween(root: string, from: string | null, to: string): { commit: string; subject: string }[] {
  const out = gitIn(root, from === null
    ? ["log", "--reverse", "-1", "--format=%H%x00%s", to]
    : ["log", "--reverse", "--format=%H%x00%s", `${from}..${to}`]);

  if (out === null) return [];

  return out.split("\n").flatMap((line) => {
    const [commit, subject] = line.split("\u0000");

    return commit === undefined || commit === "" || subject === undefined ? [] : [{ commit, subject }];
  });
}

function itemInSubject(subject: string): number | null {
  const named = /#(\d+)\b/.exec(subject);

  return named === null ? null : Number(named[1]);
}

// The commits from one deploy line to a commit, oldest first, as a tab reads them; where no commit stands between
// them the commit itself stands alone. Each carries the item its subject names, or, for the deployed record's own
// commit, the item that record names.
function commitsUpTo(root: string, from: DeployLogEntry | null, current: string, deployed: DeployedRecord | null, entries: readonly DeployLogEntry[]): DeployCommit[] {
  let commits = carriedBetween(root, from?.commit ?? null, current);

  if (commits.length === 0) {
    const subject = current === deployed?.commit && deployed.subject !== ""
      ? deployed.subject
      : entries.find((entry) => entry.commit === current)?.subject ?? gitIn(root, ["show", "-s", "--format=%s", current])?.trim() ?? "";

    if (subject !== "") commits = [{ commit: current, subject }];
  }

  return commits.map((commit) => ({
    commit: commit.commit,
    subject: commit.subject,
    todoId: itemInSubject(commit.subject) ?? (commit.commit === current && current === deployed?.commit ? deployed.todoId : null)
  }));
}

/**
 * What a deployment brings live, oldest first: the commits since the deploy line before it, which the release live
 * before it did not hold. It is what the popover lists and what a TODO row is carried by. The deployed log names the
 * deploys and their commits; the build tree the root keeps carries the commits in between.
 */
export function readDeployCommits(reading: DeployReading): DeployCommit[] {
  const root = reading.root ?? null;
  const deployed = root === null ? null : readDeployedRecord(root);
  // A run under way has its own commit already in its progress record, while the deployed record still names the
  // release before it.
  const current = reading.record?.commit ?? deployed?.commit ?? null;

  if (root === null || current === null) return [];

  const entries = readDeployLog(root);
  const at = entries.findLastIndex((entry) => entry.commit === current);
  // The deploy before this one: the line before it where the log names it, or the last line where the run has not
  // written its own yet.
  const before = at < 0 ? (entries.at(-1) ?? null) : (at > 0 ? entries[at - 1]! : null);
  // What a run brings is reckoned from the last deploy written before it began, never from an earlier line of its own
  // commit: a run that writes no line of its own, under way, failed or a deploy of the commit already live, would
  // otherwise bring again what that earlier deploy put live. A deploy read from its record alone has no start, and its
  // own line is the one the log names it by.
  const started = reading.record?.startedAt ?? null;
  const since = started === null ? before : (entries.findLast((entry) => Date.parse(entry.at) < started) ?? null);

  if (since !== null && sameCommitName(since.commit, current)) return [];

  return commitsUpTo(root, since, current, deployed, entries);
}

// Whether two names of a commit, either of them shortened, name the same one.
function sameCommitName(one: string, other: string): boolean {
  return one.startsWith(other) || other.startsWith(one);
}

/**
 * What a deployment waiting in the line would bring live: the commits from the release its root has live to the
 * commit it was asked for, none where the build tree does not hold that commit yet.
 */
export function readWaitingBrings(root: string, commit: string): DeployCommit[] {
  if (gitIn(root, ["cat-file", "-e", `${commit}^{commit}`]) === null) return [];

  const deployed = readDeployedRecord(root);

  // A deployment of the commit already live brings nothing.
  if (deployed !== null && sameCommitName(deployed.commit, commit)) return [];

  const live = deployed === null ? null : { at: "", commit: deployed.commit, subject: deployed.subject };

  return commitsUpTo(root, live, commit, deployed, readDeployLog(root));
}

/**
 * Whether the service manager was asked to stop a deployment unit: its journal holds the stop job systemd writes,
 * which a unit whose process ended on its own — a crash, the kernel's kill for memory — never gets.
 */
export function unitStopAsked(unit: string): boolean {
  const done = Bun.spawnSync(["journalctl", "--user", "-u", unit, "-o", "json", "-n", "1", "--no-pager", "JOB_TYPE=stop"], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });

  return done.exitCode === 0 && done.stdout.toString().trim() !== "";
}

/**
 * How a run ended, as the console tells it (docs/web.md, 「Deployment in the title bar」). The testbed writes a gate
 * that did not pass and a refusal alike as stopped, and only the refusal is a run that never began; a run whose
 * process went without ending its record was withdrawn where its unit was stopped on request, and failed otherwise. A
 * run ended live that names the live commit as containing its own laid nothing down, so it ended unchanged.
 */
export function runEnd(record: DeployProgress, phase: DeployRunView["phase"], stopAsked: (unit: string) => boolean = unitStopAsked): DeployEnd | null {
  if (phase === "running") return null;
  if (phase === "cut") return record.unit !== null && stopAsked(record.unit) ? "withdrawn" : "failed";

  switch (record.ending!.outcome) {
    case "live":
      return record.containedIn !== null ? "unchanged" : "live";
    case "rolled-back":
      return "rolled-back";
    case "stopped":
      return record.refused ? "refused" : "failed";
    default:
      return "failed";
  }
}

/** The run as a tab reads it. A run cut off ends at the record's last write, the latest moment known of it. */
export function deployRunView(record: DeployProgress, writtenAt: number | null, unitName: string | null, stands: ProcessStands = processStands, brings: DeployCommit[] = [], stopAsked: (unit: string) => boolean = unitStopAsked): DeployRunView {
  const phase = deployPhase(record, stands);

  return {
    unitName,
    phase,
    startedAt: record.startedAt,
    endedAt: record.ending?.at ?? (phase === "cut" ? (writtenAt ?? record.startedAt) : null),
    end: runEnd(record, phase, stopAsked),
    commit: record.commit,
    containedIn: record.containedIn,
    brings,
    plan: record.plan,
    stages: record.stages,
    steps: record.steps,
    ahead: record.ahead,
    running: record.running
  };
}

/** What the administrator is handed beside the run that stands: the deployment's hold, what that run brings live, every run under way and the deployments waiting in the line. */
export interface DeployDetail {
  hold: DeployView["hold"];
  brings: DeployCommit[];
  runs: DeployRunView[];
  line: DeployWaiting[];
}

/**
 * What a tab is handed: the detail for the administrator, none for a member. A member hears nothing of a run — not
 * that one goes, what goes live, how far it is or how it ended — nor the hold or the line, and reads only the
 * release, for the new-version mark (docs/web.md, 「Access」).
 */
export function deployViewFor(reading: DeployReading, release: string, detail: DeployDetail | null, stands: ProcessStands = processStands, stopAsked: (unit: string) => boolean = unitStopAsked): DeployView {
  if (detail === null) return { release, detailed: false, run: null, hold: null };

  const run = reading.record === null ? null : deployRunView(reading.record, reading.writtenAt, reading.unitName, stands, detail.brings, stopAsked);

  return { release, detailed: true, run, runs: detail.runs, line: detail.line, hold: detail.hold };
}

/** The deployment's hold as bmo-job keeps it; none where bmo-job does not answer, since the mark then knows of none. */
export async function readDeployHoldRow(): Promise<DeployView["hold"]> {
  try {
    const held = await readDeployHold();

    return held === null ? null : holdOf(held.hold);
  } catch {
    return null;
  }
}

/**
 * The last lines of a deployment unit's journal, oldest first. journalctl hands each entry as one JSON object a
 * line; a message that is not text — journald keeps raw bytes as an array — is left out.
 */
export function deployJournal(unit: string, count: number): DeployLogLine[] {
  const done = Bun.spawnSync(["journalctl", "--user", "-u", unit, "-o", "json", "-n", String(count), "--no-pager"], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });

  if (done.exitCode !== 0) return [];

  return done.stdout.toString().split("\n").flatMap((line) => {
    if (line.trim() === "") return [];

    try {
      const entry = JSON.parse(line) as { MESSAGE?: unknown; __REALTIME_TIMESTAMP?: unknown };
      const micros = Number(entry.__REALTIME_TIMESTAMP);

      return typeof entry.MESSAGE === "string" && Number.isFinite(micros) ? [{ at: Math.floor(micros / 1000), text: entry.MESSAGE }] : [];
    } catch {
      return [];
    }
  });
}
