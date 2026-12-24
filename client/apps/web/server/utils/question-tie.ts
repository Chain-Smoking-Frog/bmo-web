import { within } from "./push";

import type { ExactMessageId } from "#shared/types";

// Which of an agent's lines tell of a question, and which devices each of the two reached, so one question does not ring
// a device twice (docs/web.md, 「Notifications」). A question's asker hands the agent an instruction to tell of it, and a
// line is tied to the question where it was said in the question's own room, in a round of that room which, once it has
// ended, is known to have taken that instruction and nothing else. Time ties nothing, and a line that cannot be judged
// is tied to nothing, so it rings.

// How many questions and how many lines are kept, the oldest let go first.
const KEPT = 200;

// How long one ringing waits to learn where the other side has already rung.
const TIE_WAIT_MS = 15_000;

// How long a line's round is waited for to end, since only then does the receiver name what it took, and how long
// after one look at its record the next is made.
const ROUND_WAIT_MS = 30_000;
const ROUND_LOOK_MS = 1_000;

/** A round under way as the receiver's live board shows it. */
export interface LiveRound {
  room: number;
  agent: string;
  // How many people's messages and how many instructions opened it.
  messages: number;
  instructions: number;
  // When it opened, in epoch seconds.
  since: number;
}

/** A line an agent said, with that agent's rounds under way as it was heard. */
export interface SaidLine {
  chatId: number;
  messageId: ExactMessageId;
  // Whether the agent's loop was known, as the line was heard, to have done nothing but this room's work.
  whole: boolean;
  rounds: Promise<readonly LiveRound[]>;
}

/** A question as a line is tied to it. */
export interface ToldQuestion {
  // The room it was asked for, null where none is known.
  room: number | null;
  // The instruction its asker handed the agent to tell of it, null where none is known.
  notice: number | null;
  // When it was asked, in epoch milliseconds.
  createdAt: number;
}

/** How far an instruction has gone, null where it was let go. */
export type NoticeState = "pending" | "handed" | "delivered" | null;

export interface QuestionTiesDeps {
  // The round a line was said in, null while the receiver names none, and when it was said, in epoch milliseconds.
  message: (chatId: number, messageId: ExactMessageId) => Promise<{ round: string | null; sentAt: number }>;
  instruction: (id: number) => Promise<NoticeState>;
  // The instructions a round settled, null while the receiver names none for it.
  opened: (room: number, round: string) => Promise<readonly number[] | null>;
  failed: (error: unknown) => void;
  waitMs?: number;
  roundWaitMs?: number;
  roundLookMs?: number;
}

type Devices = ReadonlySet<string>;

const NO_DEVICE: Devices = new Set();

interface RungQuestion {
  room: number;
  notice: number;
  createdAt: number;
  reached: Promise<Devices>;
  // Whether its instruction's round has ended, or never comes, so it is not read again.
  settled: boolean;
}

interface RungLine {
  line: SaidLine;
  reached: Promise<Devices>;
}

/** The rounds of the live board that say who speaks in them, whatever else the board holds left out. */
export function liveRounds(board: readonly unknown[]): LiveRound[] {
  return board
    .filter(isBoardRound)
    .map((round) => ({ room: round.chatId, agent: round.speaker.name, messages: round.messages, instructions: round.instructions, since: round.since }));
}

interface BoardRound {
  chatId: number;
  messages: number;
  instructions: number;
  since: number;
  speaker: { name: string };
}

function isBoardRound(round: unknown): round is BoardRound {
  if (typeof round !== "object" || round === null) return false;
  if (!("chatId" in round && "messages" in round && "instructions" in round && "since" in round && "speaker" in round)) return false;
  if (![round.chatId, round.messages, round.instructions, round.since].every((value) => typeof value === "number")) return false;

  return typeof round.speaker === "object" && round.speaker !== null && "name" in round.speaker && typeof round.speaker.name === "string";
}

// The room a round is named after, which need not be the room its line was said in.
function roomOfRound(round: string): number | null {
  const named = /^round:(-?\d+):/.exec(round)?.[1];

  return named === undefined ? null : Number(named);
}

/** One word of the receiver's stream about an agent's loop, as it tells it to one room. */
export interface LoopMark {
  room: number;
  agent: string;
  on: boolean;
  // When the loop began and when it was last seen to move, in epoch milliseconds.
  since: number;
  movedAt: number;
  // Whether all the loop does now is that room's work, with no other room's words in it.
  here: boolean;
}

/** The loop an event of the receiver's stream tells of, or null for any other event. */
export function loopMark(event: unknown): LoopMark | null {
  if (typeof event !== "object" || event === null || !("type" in event) || event.type !== "loop") return null;
  if (!("chatId" in event && "speaker" in event && "on" in event && "since" in event && "movedAt" in event)) return null;

  const { chatId: room, speaker, on, since, movedAt } = event;

  if (typeof room !== "number" || typeof on !== "boolean" || typeof since !== "number" || typeof movedAt !== "number") return null;
  if (typeof speaker !== "object" || speaker === null || !("name" in speaker) || typeof speaker.name !== "string") return null;

  return { room, agent: speaker.name, on, since, movedAt, here: "here" in event && event.here === true };
}

/** Which loops under way have done nothing but one room's work since they began. */
export class LoopWatch {
  private readonly loops = new Map<string, { since: number; whole: boolean }>();

  heard({ room, agent, on, since, movedAt, here }: LoopMark): void {
    const key = loopKey(room, agent);

    if (!on) {
      this.loops.delete(key);

      return;
    }

    const standing = this.loops.get(key);
    // The stream hands a loop already under way again as it opens, saying only what it does now, so a loop whose first
    // word is not its beginning is not known. Neither is one that runs beside another of the same agent.
    const known = standing === undefined ? movedAt === since : standing.whole && standing.since === since;

    this.loops.set(key, { since, whole: known && here });
  }

  whole(room: number, agent: string): boolean {
    return this.loops.get(loopKey(room, agent))?.whole ?? false;
  }

  /** Forgets every loop, what was told while the stream was away being unknown. */
  clear(): void {
    this.loops.clear();
  }
}

const loopKey = (room: number, agent: string): string => `${room}:${agent}`;

const secondOf = (ms: number): number => Math.floor(ms / 1000);

export class QuestionTies {
  private readonly questions: RungQuestion[] = [];
  private readonly lines: RungLine[] = [];

  private readonly waitMs: number;

  constructor(private readonly deps: QuestionTiesDeps) {
    this.waitMs = deps.waitMs ?? TIE_WAIT_MS;
  }

  /**
   * Rings lines of a room: at once those that can be about no question rung so far, and the others together once each
   * is judged. `send` is called for each of the two that holds a line, handed its lines with the devices each is left
   * out on, those a question it is tied to reached, and answers the devices it reached.
   */
  async ringLines<Line extends SaidLine>(lines: readonly Line[], send: (leftOut: ReadonlyMap<Line, Devices>) => Promise<Devices>): Promise<void> {
    // The questions rung so far are read and these lines are noted with nothing awaited between, so of a question and a
    // line ringing at once exactly one waits for the other.
    const questions = [...this.questions];
    const sorted = Promise.all(
      lines.map(async (line) => ({ line, asked: await this.inTime(this.waitMs, async () => await possible(line, questions), []) }))
    );
    const clear = sorted.then(async (all) => await this.sendLines(all.filter((one) => one.asked.length === 0), send));
    const judged = sorted.then(async (all) => await this.sendLines(all.filter((one) => one.asked.length > 0), send));

    for (const [at, line] of lines.entries()) {
      const reached = sorted
        .then(async (all) => await (all[at]?.asked.length === 0 ? clear : judged))
        .then((rung) => rung.get(line) ?? NO_DEVICE, () => NO_DEVICE);

      keep(this.lines, { line, reached });
    }

    await Promise.all([clear, judged]);
  }

  /** Rings a question. `send` is handed the devices a line tied to it already reached, and answers those it reached. */
  async ringQuestion({ room, notice, createdAt }: ToldQuestion, send: (heard: Devices) => Promise<Devices>): Promise<void> {
    if (room === null || notice === null) {
      await send(NO_DEVICE);

      return;
    }

    const said = [...this.lines];
    const told = Promise.withResolvers<Devices>();
    const question: RungQuestion = { room, notice, createdAt, reached: told.promise, settled: false };

    keep(this.questions, question);

    let reached = NO_DEVICE;

    try {
      const heard = await Promise.all(
        said.map(async (one) => ((await this.tiedTo(one.line, [question])).length === 0 ? NO_DEVICE : await this.reached([one])))
      );

      reached = await send(union(heard));
    } finally {
      told.resolve(reached);
    }
  }

  // Sends lines with the questions each may be tied to, and answers the devices each of them rang on.
  private async sendLines<Line extends SaidLine>(
    lines: readonly { line: Line; asked: readonly RungQuestion[] }[],
    send: (leftOut: ReadonlyMap<Line, Devices>) => Promise<Devices>
  ): Promise<ReadonlyMap<Line, Devices>> {
    if (lines.length === 0) return new Map();

    const leftOut = new Map(
      await Promise.all(lines.map(async ({ line, asked }) => [line, await this.reached(await this.tiedTo(line, asked))] as const))
    );
    const reached = await send(leftOut);

    return new Map([...leftOut].map(([line, left]) => [line, new Set([...reached].filter((device) => !left.has(device)))]));
  }

  // The devices the other side reached, and none where that is not known in time, so what is unknown rings.
  private async reached(rung: readonly { reached: Promise<Devices> }[]): Promise<Devices> {
    return await this.inTime(this.waitMs, async () => union(await Promise.all(rung.map((one) => one.reached))), NO_DEVICE);
  }

  // The questions among those given that a line is tied to, none where that is not known in time.
  private async tiedTo(line: SaidLine, questions: readonly RungQuestion[]): Promise<readonly RungQuestion[]> {
    const waitMs = this.deps.roundWaitMs ?? ROUND_WAIT_MS;

    return await this.inTime(waitMs, async () => await this.askedBy(line, await possible(line, questions), waitMs), []);
  }

  private async inTime<T>(limitMs: number, ask: () => Promise<T>, unknown: T): Promise<T> {
    try {
      return await within(limitMs, ask());
    } catch (error) {
      this.deps.failed(error);

      return unknown;
    }
  }

  // The questions whose instruction is all that the round the line was said in took.
  private async askedBy(line: SaidLine, questions: readonly RungQuestion[], waitMs: number): Promise<readonly RungQuestion[]> {
    if (questions.length === 0) return [];

    // Read again, since a line is told of before its round is written on it.
    const { round, sentAt } = await this.deps.message(line.chatId, line.messageId);
    const open = await openRound(line);

    if (round === null || roomOfRound(round) !== line.chatId || open === undefined || open.since >= secondOf(sentAt)) return [];

    const lookMs = this.deps.roundLookMs ?? ROUND_LOOK_MS;

    for (let looksLeft = Math.ceil(waitMs / lookMs); looksLeft > 0; looksLeft -= 1) {
      const took = await this.deps.opened(line.chatId, round);

      if (took !== null) return tookAlone(questions, took);
      if (!(await this.underWay(questions))) break;

      await new Promise((done) => setTimeout(done, lookMs));
    }

    // Looked at once more, since the round may have ended between its record and the instructions being read.
    return tookAlone(questions, (await this.deps.opened(line.chatId, round)) ?? []);
  }

  // Whether the instruction of any of these questions stands in a round that has not ended.
  private async underWay(questions: readonly RungQuestion[]): Promise<boolean> {
    const states = await Promise.all(
      questions
        .filter((question) => !question.settled)
        .map(async (question) => {
          const state = await this.deps.instruction(question.notice);

          question.settled = state === "delivered" || state === null;

          return state;
        })
    );

    return states.includes("handed");
  }
}

// The agent's round under way in the room its line was said in, where an instruction alone opened it.
async function openRound(line: SaidLine): Promise<LiveRound | undefined> {
  return (await line.rounds).find((round) => round.room === line.chatId && round.messages === 0 && round.instructions === 1);
}

// The questions a line may be tied to, by its room, its loop and the live board alone, which ask the receiver nothing.
async function possible(line: SaidLine, questions: readonly RungQuestion[]): Promise<readonly RungQuestion[]> {
  const here = line.whole ? questions.filter((question) => question.room === line.chatId) : [];

  if (here.length === 0) return [];

  const open = await openRound(line);

  return open === undefined ? [] : here.filter((question) => open.since >= secondOf(question.createdAt));
}

function tookAlone(questions: readonly RungQuestion[], instructions: readonly number[]): RungQuestion[] {
  return questions.filter((question) => instructions.length === 1 && instructions[0] === question.notice);
}

function union(sets: readonly Devices[]): Devices {
  return new Set(sets.flatMap((set) => [...set]));
}

function keep<T>(kept: T[], one: T): void {
  kept.push(one);

  if (kept.length > KEPT) kept.shift();
}
