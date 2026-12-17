import { wording } from "#shared/wording";

import { signedInUser } from "./accounts";
import { backgroundWork } from "./background-work";
import { fail } from "./fail";
import { toolHostCalls } from "./pocket";
import { roomJobsSource } from "./room-jobs";
import { governsRoom } from "./room-governance";
import { mayChangeRoom } from "./room-reach";

import type { SignedIn } from "./accounts";
import type { AgentLogPage, BackgroundCall, BackgroundOutput, BackgroundStopped } from "#shared/types";
import type { H3Event } from "h3";

// What is under way for a room (docs/web.md, the room screen's list of what is under way): the lines each source
// lists for the room, and the acts each source answers for its own lines. Which unit's verb an act is stays with the
// source that listed the line; nothing here reads a line's kind.

/** One source of a room's list of what is under way: its lines for the room, null where its unit cannot be read; the
 * stop of one of its lines, answering what ended; and, where its lines wrote anything, what one wrote, its last
 * lines or all of it. */
export interface BackgroundSource {
  read(room: number, reader: SignedIn): Promise<BackgroundCall[] | null>;
  stop(call: BackgroundCall, reason: string, reader: SignedIn): Promise<BackgroundStopped>;
  output?(call: BackgroundCall, all: boolean): Promise<BackgroundOutput>;
  lines?(call: BackgroundCall, read: { before?: number; after?: number }, limit: number): Promise<AgentLogPage>;
}

/** The sources a room's list of what is under way reads, in no order of their own: the list stands oldest first. */
const SOURCES: readonly BackgroundSource[] = [toolHostCalls, backgroundWork, roomJobsSource];

/** One line with the source that listed it, which answers every act on it. */
export interface BackgroundLine {
  call: BackgroundCall;
  source: BackgroundSource;
}

/** Every line under way for the room, oldest first; a source that cannot be read leaves its part out, and is told to
 * `unread`. */
export async function roomBackground(room: number, reader: SignedIn, unread: (source: BackgroundSource) => void = () => {}): Promise<BackgroundLine[]> {
  const read = await Promise.all(
    SOURCES.map(async (source) => {
      const calls = await source.read(room, reader);

      if (calls === null) unread(source);

      return (calls ?? []).map((call) => ({ call, source }));
    })
  );

  return read.flat().sort((one, other) => one.call.startedAt - other.call.startedAt);
}

/** The line a room's list holds under the id the request's path names, read afresh; undefined where no source read
 * lists it. */
export async function findRoomBackgroundLine(event: H3Event, room: number, reader: SignedIn, unread?: (source: BackgroundSource) => void): Promise<BackgroundLine | undefined> {
  const id = lineIdOf(getRouterParam(event, "id") ?? "");

  return id === null ? undefined : (await roomBackground(room, reader, unread)).find((one) => one.call.id === id);
}

/** As `findRoomBackgroundLine`, a line the list does not hold refused 404, so an act reaches only what is under way in
 * this room. */
export async function roomBackgroundLine(event: H3Event, room: number, reader: SignedIn): Promise<BackgroundLine> {
  const line = await findRoomBackgroundLine(event, room, reader);

  if (line === undefined) throw fail(404, wording("room.error.background_gone"));

  return line;
}

// A line's id as the path carries it, encoded; null where it decodes to nothing.
function lineIdOf(raw: string): string | null {
  try {
    const id = decodeURIComponent(raw);

    return id === "" ? null : id;
  } catch {
    return null;
  }
}

/** Who reads a room's list of what is under way and acts on it, in a room the route has found they read: the
 * administrator, and anyone else in a room they may change and govern. Anyone else is refused in the sentence a
 * room's governing refusal takes. */
export async function requireBackgroundKeeper(event: H3Event, room: number): Promise<SignedIn> {
  const signed = await signedInUser(event);

  if (signed.administrator) return signed;
  if (!(await governsRoom(signed, room, await mayChangeRoom(event, room)))) throw fail(403, wording("room.error.not_room_leader"));

  return signed;
}
