import { questionPath } from "#shared/paths";
import { wording } from "#shared/wording";
import { builtConsole } from "./build";
import { oneAtATime } from "./note-settling";
import { clipBody, within } from "./push";
import { itemOfAccount } from "./todo-reach";

import type { JobQuestion, PushPayload } from "#shared/types";
import type { QuestionTies, ToldQuestion } from "./question-tie";
import type { QuestionHearer } from "./room-hearers";

// Turning the bot's news into the one line a notification carries. The bot's events say only
// that something moved, so what a notification says is read from the archive here; nothing of
// this machine goes into one — no path, no token, no agent's internals — only what the owner
// himself wrote or asked for and would recognise on a lock screen.

// The questions standing open that this console has not rung about yet. A question already
// settled is not news however lately it arrived, and one already rung about is not news twice.
export function unrungQuestions(questions: JobQuestion[], rung: ReadonlySet<number>): JobQuestion[] {
  return questions.filter((question) => question.settledAt === null && !rung.has(question.id));
}

// A notification names its item by number and title together: a number alone on a lock screen says
// nothing to somebody who does not keep every number in mind. A question whose item could not be
// read, or is not one the login may see, names the number alone, and one asked with no item names itself by its own number. It opens that question's card
// in the room it is answered in, under the console's base path, the one its configuration names.
export function questionPush(base: string, question: JobQuestion, room: number | null, itemTitle: string | null = null): PushPayload {
  return {
    kind: "question",
    title: questionTitle(question, itemTitle),
    body: clipBody(question.question),
    url: questionPath(base, room, question),
    // One question rings once and a repeat replaces it, so a device that was asleep wakes to
    // the question rather than to a pile of the same question.
    tag: `question:${question.id}`
  };
}

function questionTitle(question: JobQuestion, itemTitle: string | null): string {
  if (question.todoId === 0) return wording("push.title.question_unfiled", { id: question.id });
  if (itemTitle === null) return wording("push.title.question", { id: question.todoId });

  return wording("push.title.question_titled", { id: question.todoId, title: itemTitle });
}

// The least a question's notification is held for a device out of reach, in seconds, so one about to run out still arrives.
const QUESTION_TTL_LEAST = 60;

// How long one with no due time running is held, in seconds.
const QUESTION_TTL_UNTIMED = 24 * 60 * 60;

// How many seconds a push service holds a question's notification for a device out of reach: the time the question has
// left at `now`, in epoch milliseconds, and a day where none runs.
export function questionTtl(question: Pick<JobQuestion, "dueAt" | "pausedLeft">, now: number): number {
  if (question.dueAt === null || question.pausedLeft !== null) return QUESTION_TTL_UNTIMED;

  return Math.max(QUESTION_TTL_LEAST, question.dueAt - Math.floor(now / 1000));
}

// A question put to a person, with the account whose person answers it, null where it names none.
export interface AskedQuestion {
  question: JobQuestion;
  addressee: string | null;
  // When it was put to a person, in epoch milliseconds.
  putAt: number;
  told: ToldQuestion;
}

// How long after a reading that failed the next is made, and the longest the wait grows to while readings go on failing.
export const QUESTION_RETRY_MS = 2_000;
export const QUESTION_RETRY_MOST_MS = 15_000;

// How long each thing read to ring a question may take.
const QUESTION_READ_LIMIT_MS = 10_000;

// As much of a question's item as tells its title and whose it is.
export interface AskedItem {
  title: string;
  labels: unknown;
}

export interface QuestionRingerDeps {
  base: string;
  // The questions waiting on a person now.
  read: () => Promise<AskedQuestion[]>;
  item: (todoId: number) => Promise<AskedItem>;
  // The logins that have a device to ring.
  logins: () => Promise<readonly string[]>;
  hearer: QuestionHearer;
  // The logins looking at a room right now.
  lookingAt: (room: number) => ReadonlySet<string>;
  // Rings a login's devices, each with what `payloadFor` gives its endpoint, the push service holding it for `ttl`
  // seconds, and answers the endpoints it reached.
  ring: (payloadFor: (endpoint: string) => PushPayload, login: string, ttl: number) => Promise<ReadonlySet<string>>;
  ties: QuestionTies;
  now: () => number;
  later: (run: () => void, ms: number) => () => void;
  failed: (error: unknown) => void;
  limitMs?: number;
}

// Rings each question put to a person once, on the devices of each login that may answer it and is not looking at the
// room it answers in, each at that login's own room (docs/web.md, 「Notifications」). A question put to them before this
// ringer started listening rings nothing. A question that left the reading is forgotten, so one put to a person again
// rings again. A device that already rang for an agent's line about the question is sent it without a sound. One reading
// is made at a time, and one that failed or took too long is made again by itself. The questions are told of side by
// side, so one held up holds back no other.
export class QuestionRinger {
  // The questions the last reading held, null until one was made.
  private rung: ReadonlySet<number> | null = null;
  private retry: (() => void) | null = null;
  private retryMs = QUESTION_RETRY_MS;
  private stopped = false;
  private readonly reading: () => Promise<void>;
  private readonly limitMs: number;

  constructor(
    private readonly deps: QuestionRingerDeps,
    private readonly since: number = deps.now()
  ) {
    this.limitMs = deps.limitMs ?? QUESTION_READ_LIMIT_MS;
    this.reading = oneAtATime(() => this.read(), (error) => {
      deps.failed(error);
      this.readLater();
    });
  }

  // The questions moved. What moves while a reading is on its way is read by the next.
  async heard(): Promise<void> {
    if (!this.stopped) await this.reading();
  }

  stop(): void {
    this.stopped = true;
    this.retry?.();
    this.retry = null;
  }

  private async read(): Promise<void> {
    const asked = await within(this.limitMs, this.deps.read());
    const before = this.rung ?? new Set(asked.filter((one) => one.putAt < this.since).map((one) => one.question.id));
    const fresh = new Set(unrungQuestions(asked.map((one) => one.question), before));
    // Read before the new questions are taken as rung, so a failure here leaves them to the next reading.
    const logins = fresh.size === 0 ? [] : await within(this.limitMs, this.deps.logins());

    if (this.stopped) return;

    this.rung = new Set(asked.map((one) => one.question.id));
    this.retry?.();
    this.retry = null;
    this.retryMs = QUESTION_RETRY_MS;

    for (const one of asked) {
      if (fresh.has(one.question)) void this.tell(one, logins).catch(this.deps.failed);
    }
  }

  private readLater(): void {
    if (this.stopped || this.retry !== null) return;

    this.retry = this.deps.later(() => {
      this.retry = null;
      void this.heard();
    }, this.retryMs);
    this.retryMs = Math.min(this.retryMs * 2, QUESTION_RETRY_MOST_MS);
  }

  private async tell({ question, addressee, told }: AskedQuestion, logins: readonly string[]): Promise<void> {
    await this.deps.ties.ringQuestion(told, async (heard) => {
      const item = question.todoId === 0 ? null : await within(this.limitMs, this.deps.item(question.todoId)).catch(() => null);
      const reached = await Promise.all(logins.map(async (login) => await this.tellLogin({ question, addressee, item, login, heard })));

      return new Set(reached.flatMap((endpoints) => [...endpoints]));
    });
  }

  // Rings one login for a question, and answers the endpoints it reached: none where the login is passed over or fails.
  private async tellLogin({ question, addressee, item, login, heard }: {
    question: JobQuestion;
    addressee: string | null;
    item: AskedItem | null;
    login: string;
    // The endpoints a line about the question already rang.
    heard: ReadonlySet<string>;
  }): Promise<ReadonlySet<string>> {
    try {
      const answering = await within(this.limitMs, this.deps.hearer(login, addressee));

      if (answering === null || (answering.room !== null && this.deps.lookingAt(answering.room).has(login))) return new Set();

      const seen = item !== null && (answering.board === null || itemOfAccount(item.labels, answering.board));
      const payload = questionPush(this.deps.base, question, answering.room, seen ? item.title : null);
      const payloadFor = (endpoint: string): PushPayload => (heard.has(endpoint) ? { ...payload, quiet: true } : payload);

      return await this.deps.ring(payloadFor, login, questionTtl(question, this.deps.now()));
    } catch (error) {
      this.deps.failed(error);

      return new Set();
    }
  }
}

// Which console server rings, where more than one is up.
//
// The ringing is a Nitro plugin, so it is one per console server, and every console server that
// is up reads the same one stream from the bot. Two of them ring twice for the same event. That
// is not a rare shape: the deployed console is always up, and anybody working on the console has
// a second one beside it reading the same archive.
//
// A lock is this repository's own answer to two things wanting one thing — the job lock and the
// one in front of the synthesiser are both that — and it is the wrong answer here. Those
// arbitrate between equals: whoever took it first may have it and the other waits its turn.
// These two are not equals. The deployed console must ring always and the one somebody is
// working in must not, and no lock can tell which of its takers is which. First-come would let a
// development server somebody left running take the ringing away from the deployed one for as
// long as it stands, and a console that has gone quiet says nothing about having gone quiet —
// which is worse than hearing a thing twice.
//
// So it is decided by the one thing already true and different about the two, needing nothing
// said on either side: a console served from a build rings, and one served from source does not.
// The deployed unit is untouched by this and cannot be quietened by anything a developer does.
// The reading is written so that only a plain yes to the question "is this a development server"
// stops the ringing: anything else, an answer the runtime does not give included, rings.
//
// The way to watch this path ring from a development server is to say so when starting it. Both
// consoles then ring, which is the doubling on purpose; a developer who wants exactly one stops
// the deployed one first. Sending a notification to see that a device receives one at all needs
// none of this — that is what the test route is for, and it works from any server.
export function ringsFromThisServer(dev: unknown, asked: string | undefined): boolean {
  if (builtConsole(dev)) {
    return true;
  }

  const said = (asked ?? "").trim().toLowerCase();

  return said === "1" || said === "true" || said === "yes";
}

// Whether an event is worth reading the archive for at all. The stream carries a great deal
// that moves nothing a notification is about, and reading the archive for each of those would
// be work done to send nothing. A room's message comes by two words: `sent` for an answer a round
// filed, `message` for any row written in a room.
export function mayRing(type: string): boolean {
  return type === "todo" || type === "sent" || type === "message";
}
