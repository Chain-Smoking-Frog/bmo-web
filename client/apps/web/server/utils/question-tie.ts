import { within } from "./push";

import type { ExactMessageId } from "#shared/types";

// Which of an agent's lines tell of a question, and which devices each of the two reached, so one question does not ring
// a device twice (docs/web.md, 「Notifications」). A question's asker hands the agent an instruction to tell of it, and a
// line is tied to the question where it was said in a round that instruction alone opened. Time decides nothing, and a
// line that cannot be judged is tied to nothing, so it rings.

// How many questions and how many lines are kept, the oldest let go first.
const KEPT = 200;

// How long one ringing waits to learn whether, and where, the other side has already rung.
const TIE_WAIT_MS = 15_000;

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
  rounds: Promise<readonly LiveRound[]>;
}

/** A question as a line is tied to it. */
export interface ToldQuestion {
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
}

type Devices = ReadonlySet<string>;

const NO_DEVICE: Devices = new Set();

interface RungQuestion {
  notice: number;
  createdAt: number;
  reached: Promise<Devices>;
  // Whether its instruction's round has ended, or never comes: from then on only that round's own record names it.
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

const secondOf = (ms: number): number => Math.floor(ms / 1000);

export class QuestionTies {
  private readonly questions: RungQuestion[] = [];
  private readonly lines: RungLine[] = [];

  constructor(private readonly deps: QuestionTiesDeps) {}

  /**
   * Rings lines of a room. `send` is handed the devices each line is left out on, those a question it is tied to
   * reached, and answers the devices it reached.
   */
  async ringLines(lines: readonly SaidLine[], send: (leftOut: ReadonlyMap<SaidLine, Devices>) => Promise<Devices>): Promise<void> {
    // The questions rung so far are read and these lines are noted with nothing awaited between, so of a question and a
    // line ringing at once exactly one waits for the other.
    const ringing = this.sendLines(lines, [...this.questions], send);

    for (const line of lines) {
      const reached = ringing.then(
        (rung) => new Set([...rung.reached].filter((device) => rung.leftOut.get(line)?.has(device) !== true)),
        () => NO_DEVICE
      );

      keep(this.lines, { line, reached });
    }

    await ringing;
  }

  /** Rings a question. `send` is handed the devices a line tied to it already reached, and answers those it reached. */
  async ringQuestion({ notice, createdAt }: ToldQuestion, send: (heard: Devices) => Promise<Devices>): Promise<void> {
    if (notice === null) {
      await send(NO_DEVICE);

      return;
    }

    const said = [...this.lines];
    const told = Promise.withResolvers<Devices>();
    const question: RungQuestion = { notice, createdAt, reached: told.promise, settled: false };

    keep(this.questions, question);

    let reached = NO_DEVICE;

    try {
      const heard = await Promise.all(
        said.map((one) => this.inTime(async () => ((await this.tiedTo(one.line, [question])).length === 0 ? NO_DEVICE : await one.reached)))
      );

      reached = await send(union(heard));
    } finally {
      told.resolve(reached);
    }
  }

  private async sendLines(
    lines: readonly SaidLine[],
    questions: readonly RungQuestion[],
    send: (leftOut: ReadonlyMap<SaidLine, Devices>) => Promise<Devices>
  ): Promise<{ leftOut: ReadonlyMap<SaidLine, Devices>; reached: Devices }> {
    const leftOut = new Map(
      await Promise.all(
        lines.map(async (line) => {
          const devices = await this.inTime(async () => {
            const tied = await this.tiedTo(line, questions);

            return union(await Promise.all(tied.map((question) => question.reached)));
          });

          return [line, devices] as const;
        })
      )
    );

    return { leftOut, reached: await send(leftOut) };
  }

  // The devices an asking answers, and none where it fails or takes too long, so what is unknown rings.
  private async inTime(ask: () => Promise<Devices>): Promise<Devices> {
    try {
      return await within(this.deps.waitMs ?? TIE_WAIT_MS, ask());
    } catch (error) {
      this.deps.failed(error);

      return NO_DEVICE;
    }
  }

  // The questions among those given that a line is tied to. What the live board alone rules out asks the receiver nothing.
  private async tiedTo(line: SaidLine, questions: readonly RungQuestion[]): Promise<readonly RungQuestion[]> {
    if (questions.length === 0) return [];

    const alone = (await line.rounds).filter((round) => round.messages === 0 && round.instructions === 1);

    if (!questions.some((question) => alone.some((round) => round.since >= secondOf(question.createdAt)))) return [];

    // Read again, since a line is told of before its round is written on it.
    const { round, sentAt } = await this.deps.message(line.chatId, line.messageId);
    const room = round === null ? null : roomOfRound(round);
    const open = alone.find((one) => one.room === room);

    if (round === null || room === null || open === undefined || open.since >= secondOf(sentAt)) return [];

    const asked = questions.filter((question) => open.since >= secondOf(question.createdAt));

    if (asked.length === 0) return [];

    const ended = await this.deps.opened(room, round);

    if (ended !== null) return openedBy(asked, ended);

    // The instructions first and the round after them: one that ends in between is then found by its record.
    const handed = await this.handed(asked);
    const endedSince = await this.deps.opened(room, round);

    return endedSince === null ? handed : openedBy(asked, endedSince);
  }

  // The questions whose instruction stands in a round that has not ended.
  private async handed(questions: readonly RungQuestion[]): Promise<RungQuestion[]> {
    const handed = await Promise.all(
      questions.map(async (question) => {
        if (question.settled) return false;

        try {
          const state = await this.deps.instruction(question.notice);

          question.settled = state === "delivered" || state === null;

          return state === "handed";
        } catch (error) {
          this.deps.failed(error);

          return false;
        }
      })
    );

    return questions.filter((_, at) => handed[at]);
  }
}

function openedBy(questions: readonly RungQuestion[], instructions: readonly number[]): RungQuestion[] {
  return questions.filter((question) => instructions.length === 1 && instructions[0] === question.notice);
}

function union(sets: readonly Devices[]): Devices {
  return new Set(sets.flatMap((set) => [...set]));
}

function keep<T>(kept: T[], one: T): void {
  kept.push(one);

  if (kept.length > KEPT) kept.shift();
}
