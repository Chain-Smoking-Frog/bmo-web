import { roomPath } from "#shared/paths";
import { spokenWords } from "#shared/text-marks";
import { wording } from "#shared/wording";
import { clipBody } from "./push";

import type { Marked } from "#shared/text-marks";
import type { ExactMessageId, PushPayload } from "#shared/types";
import type { QuestionTies, SaidLine } from "./question-tie";

// What an agent said in a room, turned into the notification that tells the owner of it
// (docs/web.md, 「Notifications」). Every room's words reach the bot's stream by the same two words —
// an answer a round filed, and any row written in a room — so this is where all of them are caught,
// whichever agent spoke: the row is read, and only an agent's rings.

// How long one room's words are gathered before they go as one notification. An answer filed in
// several parts lands inside it, and the owner's phone rings once for it.
export const ROOM_GATHER_MS = 2_000;

// How long a room may go without ringing before its count starts again, where nobody has looked.
export const ROOM_QUIET_MS = 60 * 60 * 1000;

// How many messages are remembered as already heard. The stream names one message twice — its
// answer and its row — and names a row again when its files land.
const HEARD_KEPT = 500;

// One line an agent filed in a room, as much of it as a notification shows.
export interface RoomLine {
  sender: string;
  line: string;
}

// The same line with what ties it to a question.
export type HeardLine = RoomLine & SaidLine;

// The line a notification carries: the first one with words in it. A voice message carries none — it
// speaks a line that rang by itself.
export function firstLine(said: Marked): string | null {
  if (spokenWords(said) !== null) {
    return null;
  }

  return said.text.split("\n").map((line) => line.trim()).find((line) => line !== "") ?? null;
}

// The room it opens stands under the console's base path, the one its configuration names.
export function roomPush(input: { base: string; chatId: number; room: string; latest: RoomLine; count: number }): PushPayload {
  return {
    kind: "room",
    title: input.count > 1 ? wording("push.title.room_bundled", { room: input.room, n: input.count }) : input.room,
    body: clipBody(wording("push.message.room_line", { sender: input.latest.sender, line: input.latest.line })),
    url: roomPath(input.base, input.chatId),
    // The room rather than the message: a later notification of the room replaces the one standing,
    // which is how a room reads on a phone.
    tag: `room:${input.chatId}`
  };
}

export interface RoomRingerDeps {
  // The console's base path, the configuration's `app.baseURL`, which the room a notification opens stands under.
  base: string;
  // The agent's line a message of a room is, or null where it is not one to ring for.
  read: (chatId: number, messageId: ExactMessageId) => Promise<HeardLine | null>;
  title: (chatId: number) => Promise<string>;
  // The accounts looking at the room right now, whose devices it does not go to.
  lookingAt: (chatId: number) => ReadonlySet<string>;
  // When the room was last looked at, in epoch milliseconds.
  lastLooked: (chatId: number) => number | null;
  ties: QuestionTies;
  // Rings for the room every device whose account's room list holds it, save those of the accounts passed over, each
  // with what `payloadFor` gives its endpoint, null for nothing, and answers the endpoints it reached.
  ring: (payloadFor: (endpoint: string) => PushPayload | null, passedOver: ReadonlySet<string>, chatId: number) => Promise<ReadonlySet<string>>;
  now: () => number;
  later: (run: () => void, ms: number) => () => void;
  failed: (error: unknown) => void;
}

// A line with its place among all the lines heard.
interface PlacedLine extends HeardLine {
  place: number;
}

interface Gathered {
  lines: PlacedLine[];
  cancel: () => void;
}

// What a room has rung, which every notification of it is written from, so one that waited says no less than a newer one.
interface Tally {
  count: number;
  // How many of the count were left out on each device, by endpoint, a question having rung it for them.
  uncounted: Map<string, number>;
  // The lines that may still be the newest a device has rung for, oldest first, each with the devices it was left out on.
  lines: { line: PlacedLine; leftOut: ReadonlySet<string> }[];
  // When its newest line rang.
  at: number;
  // Whether an account was looking at the room as it rang, so the next count starts afresh.
  looked: boolean;
}

export class RoomRinger {
  private readonly heardKeys = new Set<string>();
  private readonly gathering = new Map<number, Gathered>();
  private readonly tallies = new Map<number, Tally>();
  private placed = 0;

  // Nothing said before this ringer started listening rings: the stream hands a new listener what
  // it kept, and a restart of this server would otherwise ring for all of it.
  constructor(
    private readonly deps: RoomRingerDeps,
    private readonly since: number = deps.now()
  ) {}

  // A message the stream named, at the time the stream says it was filed.
  async heard(chatId: number, messageId: ExactMessageId | null, at: number): Promise<void> {
    if (messageId === null || at < this.since) {
      return;
    }

    const key = `${chatId}:${messageId}`;

    if (this.heardKeys.has(key)) {
      return;
    }

    const line = await this.deps.read(chatId, messageId);

    // A row not yet written is not remembered, so the stream's next word about it is read again.
    if (line === null) {
      return;
    }

    this.remember(key);

    const placed = { ...line, place: (this.placed += 1) };
    const gathered = this.gathering.get(chatId);

    if (gathered !== undefined) {
      gathered.lines.push(placed);

      return;
    }

    this.gathering.set(chatId, {
      lines: [placed],
      cancel: this.deps.later(() => void this.send(chatId), ROOM_GATHER_MS)
    });
  }

  stop(): void {
    for (const gathered of this.gathering.values()) {
      gathered.cancel();
    }

    this.gathering.clear();
  }

  private async send(chatId: number): Promise<void> {
    const gathered = this.gathering.get(chatId);

    this.gathering.delete(chatId);

    if (gathered === undefined) {
      return;
    }

    const looking = this.deps.lookingAt(chatId);

    try {
      await this.deps.ties.ringLines(gathered.lines, async (leftOut) => {
        // An account looking at the room, as the lines were gathered or now, has them in front of it.
        const passedOver = new Set([...looking, ...this.deps.lookingAt(chatId)]);
        const tally = this.tallied(chatId, leftOut, passedOver.size > 0);
        const room = await this.deps.title(chatId);
        const payloadFor = (endpoint: string): PushPayload | null => {
          if ([...leftOut.values()].every((left) => left.has(endpoint))) return null;

          const latest = tally.lines.findLast((one) => !one.leftOut.has(endpoint))?.line;

          return latest === undefined ? null : roomPush({ base: this.deps.base, chatId, room, latest, count: tally.count - (tally.uncounted.get(endpoint) ?? 0) });
        };

        return await this.deps.ring(payloadFor, passedOver, chatId);
      });
    } catch (error) {
      this.deps.failed(error);
    }
  }

  // The room's tally with the lines about to ring counted in. The count runs on from the last notification only while
  // nobody has looked since and the room has not been quiet for long; lines older than the newest one rung, having
  // waited, always join the count that stands.
  private tallied(chatId: number, leftOut: ReadonlyMap<PlacedLine, ReadonlySet<string>>, looked: boolean): Tally {
    const now = this.deps.now();
    const tally = this.tallies.get(chatId) ?? { count: 0, uncounted: new Map(), lines: [], at: now, looked: false };
    const newestRung = tally.lines.at(-1)?.line.place ?? 0;

    if ([...leftOut.keys()].some((line) => line.place > newestRung)) {
      const lastLooked = this.deps.lastLooked(chatId);
      const runsOn = !tally.looked && (lastLooked === null || lastLooked < tally.at) && now - tally.at <= ROOM_QUIET_MS;

      if (!runsOn) {
        tally.count = 0;
        tally.uncounted.clear();
      }

      tally.at = now;
      tally.looked = false;
    }

    tally.count += leftOut.size;
    tally.looked ||= looked;

    for (const endpoint of [...leftOut.values()].flatMap((left) => [...left])) {
      tally.uncounted.set(endpoint, (tally.uncounted.get(endpoint) ?? 0) + 1);
    }

    const lines = [...tally.lines, ...[...leftOut].map(([line, left]) => ({ line, leftOut: left }))].sort((a, b) => a.line.place - b.line.place);

    // A line left out nowhere stands before every older one on every device.
    tally.lines = lines.slice(Math.max(0, lines.findLastIndex((one) => one.leftOut.size === 0)));
    this.tallies.set(chatId, tally);

    return tally;
  }

  private remember(key: string): void {
    this.heardKeys.add(key);

    if (this.heardKeys.size > HEARD_KEPT) {
      const oldest = this.heardKeys.values().next().value;

      if (oldest !== undefined) {
        this.heardKeys.delete(oldest);
      }
    }
  }
}
