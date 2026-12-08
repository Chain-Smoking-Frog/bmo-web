import { ROOM_REACH_REFRESH_MS } from "#shared/config";
import { wording } from "#shared/wording";

import { userOf } from "./account-service";

import { signedInUser } from "./accounts";
import { publishConsoleEvent } from "./console-events";
import { ROOMS_WORD } from "./room-stream";
import { accountRooms } from "./console-rooms";
import { SHARED, privacyOf, readableBy, roomPrivacies, writableBy } from "./room-privacy";
import { fail } from "./fail";
import { receiver, receiverCall } from "./receiver";
import { forgetRoomLeft, markRoomLeft, roomsLeft } from "./room-leaves";
import { ledByNoOne, roomLeadership } from "./room-leadership";
import { unitAt } from "./units";

import type { SignedIn } from "./accounts";
import type { RoomPrivacy } from "./room-privacy";
import type { H3Event } from "h3";

// The rooms a signed-in user reads on the console (docs/web.md, 「Access」): the rooms they read by their account,
// their console memberships, their own BMO's private room and the rooms their linked identities reach, all of them
// their own rooms, and for the administrator the deployment's rooms beside them. A room the account left reaches it
// through its memberships alone. Being the administrator reaches no other account's room: a room outside them answers
// as if it did not stand, to him as to anyone. A deployment's room he reads that is not his own leaves nothing its
// people can see.

/** The rooms a user may read. */
export type ReadableRooms = ReadonlySet<number>;

// The rooms each administrator's login reads, as `administratorsRooms` keeps them.
const KEPT_MS = 30_000;
const administratorsKept = new Map<string, { at: number; rooms: Promise<ReadonlySet<number>> }>();

// The rooms any of the senders has stood as a sender in, as the receiver's room list names each room's senders
// (the receiver's `docs/api.md`, 「The rooms」).
async function roomsSpokenIn(senders: readonly number[]): Promise<number[]> {
  const page = await receiverCall(receiver().GET("/rooms"));
  const ours = new Set(senders);

  return page.items.filter((room) => room.senders.some((sender) => ours.has(sender))).map((room) => room.id);
}

// The rooms an account's linked identities reach, as for anyone: where one has a message, and the one-to-one each
// is. An identity is linked only through its own sign-in or pairing, so its person already stands in those rooms.
// Each account's reading is kept for KEPT_MS, since every read of a room asks it.
const linkedKept = new Map<number, { at: number; rooms: Promise<number[]> }>();

async function linkedRoomsRead(account: number): Promise<number[]> {
  const senders = (await userOf(account))?.senders ?? [];

  if (senders.length === 0) return [];

  return [...new Set([...(await roomsSpokenIn(senders)), ...senders])];
}

function linkedRooms(account: number, now: number = Date.now()): Promise<number[]> {
  const held = linkedKept.get(account);

  if (held !== undefined && now - held.at < KEPT_MS) return held.rooms;

  const rooms = linkedRoomsRead(account);

  linkedKept.set(account, { at: now, rooms });
  rooms.catch(() => {
    if (linkedKept.get(account)?.rooms === rooms) linkedKept.delete(account);
  });

  return rooms;
}

/** The rooms an account reads as any person does: its console memberships, its own private rooms among them as the
 * receiver answers them, and its linked identities' rooms, each held to whose private room it
 * is now, so a membership never outlives its room becoming another's or sealed. A login with no account holds no room
 * of its own. */
export async function ownRooms(signed: SignedIn): Promise<ReadonlySet<number>> {
  if (signed.id === null) return new Set();

  // The receiver's memberships hold the account's private rooms beside the rooms it was let into or opened; of the
  // rooms its identities reach, another account's private room and a sealed one are no rooms of its own, and a room it
  // left is reached by no message its identities left there, nor by a membership the receiver has yet to take away.
  const account = signed.id;
  const [memberships, linked, privacies, { left, pending }] = await Promise.all([accountRooms(account), linkedRooms(account), roomPrivacies(), roomsLeft(account)]);
  const held = memberships.filter((room) => !pending.has(room));
  const reached = linked.filter((room) => !left.has(room));

  return new Set([...held, ...reached].filter((room) => readableBy(privacies.get(room) ?? SHARED, account)));
}

/** A change of the rooms an account reads, made through the console: a room it was let into or opened, or one it
 * left or was taken out of; or, under no account, a room added from a chat service, which the administrators read as
 * the deployment's. */
export interface ReachChange {
  account: number | null;
  room: number;
  left: boolean;
}

const reachListeners = new Set<(change: ReachChange) => void>();

/** A change of the rooms an account reads, kept and then said: a room it left is written down as left, so neither
 * the messages its identities left there nor the deployment's rooms reach it again, pending where the receiver still
 * owes taking its membership away; and a room it is let into again is no longer. */
export async function roomReachSettled(change: ReachChange, pending = false): Promise<void> {
  if (change.account !== null) await (change.left ? markRoomLeft(change.account, change.room, pending) : forgetRoomLeft(change.account, change.room));

  roomReachChanged(change);
}

/** Hears every change of the rooms an account reads as it is said, until the answer is called. */
export function onRoomReachChange(listener: (change: ReachChange) => void): () => void {
  reachListeners.add(listener);

  return () => reachListeners.delete(listener);
}

/** Says to every open stream that an account's rooms changed, and to that account's open tabs, so their room lists
 * are read again whether or not the room's own news has reached them. */
export function roomReachChanged(change: ReachChange): void {
  administratorsKept.clear();
  linkedKept.clear();

  for (const listener of reachListeners) {
    try {
      listener(change);
    } catch {
      // One stream's fault is no reason to keep the change from the others.
    }
  }

  publishConsoleEvent(ROOMS_WORD, { account: change.account });
}

/**
 * The rooms an open stream's reader reads, kept as they stand while the stream is open (docs/web.md, 「Access」): read
 * again whenever a change of the reader's account's rooms is said, a room it left or was taken out of dropped at once
 * so nothing more of it is heard, and read again every `ROOM_REACH_REFRESH_MS` for what changes elsewhere. Each read
 * asks again who the reader is: a login that no longer stands, or one that is no longer what it was when the stream
 * opened — the administrator no more, or the administrator now — loses the stream, and so does a read that cannot be
 * made, since rooms that cannot be confirmed are no rooms to hear. A stream lost hears no room from then on.
 */
export class LiveRooms {
  private rooms: ReadableRooms;
  // Rooms dropped by a change, each with the change that dropped it, kept out until a read begun after it lands.
  private readonly dropped = new Map<number, number>();
  private changes = 0;
  private reading: Promise<void> | null = null;
  private again = false;
  private lost: (() => void) | null = null;
  // Once lost, the stream hears no room again, whatever a later read would say.
  private gone = false;

  /** `standing` answers who the stream's login is now, and fails where its login no longer stands. */
  constructor(private readonly signed: SignedIn, rooms: ReadableRooms, private readonly standing: () => Promise<SignedIn>) {
    this.rooms = rooms;
  }

  has(room: number): boolean {
    return this.rooms.has(room);
  }

  /** Waits for the read under way, where one is. */
  async settled(): Promise<void> {
    await this.reading;
  }

  /** Follows the changes said and the clock until the returned stop is called; `lost` is called once where the
   * stream's rooms can no longer be confirmed. */
  follow(lost: () => void, refreshMs: number = ROOM_REACH_REFRESH_MS): () => void {
    const listener = (change: ReachChange): void => {
      if (change.account !== this.signed.id) return;

      if (change.left) this.drop(change.room);
      else this.refresh();
    };
    const timer = setInterval(() => this.refresh(), refreshMs);

    this.lost = lost;
    reachListeners.add(listener);

    return () => {
      this.lost = null;
      reachListeners.delete(listener);
      clearInterval(timer);
    };
  }

  /** A room was given another number, as the stream itself says it: where the reader read it under the old one, their
   * rooms are read again, so the room is heard under its new number and no longer under the old. */
  moved(from: number): void {
    if (!this.rooms.has(from)) return;

    forgetAdministratorsRooms();
    this.refresh();
  }

  private drop(room: number): void {
    this.changes += 1;
    this.dropped.set(room, this.changes);

    if (!this.gone) this.rooms = new Set([...this.rooms].filter((one) => one !== room));

    this.refresh();
  }

  private refresh(): void {
    if (this.gone) return;

    if (this.reading !== null) {
      this.again = true;

      return;
    }

    this.reading = this.readWhileAsked().finally(() => {
      this.reading = null;
    });
  }

  private lose(why: string): void {
    console.warn(`the stream of ${this.signed.name} was let go: ${why}`);
    this.gone = true;
    this.rooms = new Set();
    this.lost?.();
    this.lost = null;
  }

  private async readWhileAsked(): Promise<void> {
    do {
      this.again = false;

      const begun = this.changes;

      try {
        const now = await this.standing();

        if (now.id !== this.signed.id || now.administrator !== this.signed.administrator) return this.lose("its login is no longer what it was");

        const rooms = await roomsReadBy(now);

        for (const [room, at] of this.dropped) {
          if (at <= begun) this.dropped.delete(room);
        }

        this.rooms = new Set([...rooms].filter((room) => !this.dropped.has(room)));
      } catch (error) {
        return this.lose(`its rooms could not be read again: ${String(error)}`);
      }
    } while (this.again);
  }
}

/** What of a room tells whether it bears the deployment's marks: whether it was added from the add dialog, and
 * whether the owner allowed it with his allow command. */
export interface DeploymentMarks {
  added: boolean;
  listened: boolean;
}

/** Whether a room bears the deployment's marks: added from a chat service or allowed by the owner's allow command, and neither
 * someone's private room nor sealed. Whether it is the deployment's asks besides that no account leads it. */
export function bearsDeploymentMarks(room: DeploymentMarks, privacy: RoomPrivacy): boolean {
  return (room.added || room.listened) && privacy.privateOf === null && !privacy.sealed;
}

/** The rooms the administrator reads (docs/web.md, 「Access」): his own and the deployment's, and no other. A room is
 * the deployment's where it bears the deployment's marks and no account or unit leads it, so a company's room led by
 * one of its accounts' supervisors is none of the deployment's however it was added. Kept a short while
 * for the login and the receiver it was read of, since every request of a screen asks again, and forgotten wherever a
 * change of the rooms an account reads is said. */
export async function administratorsRooms(signed: SignedIn, now: number = Date.now()): Promise<ReadonlySet<number>> {
  const key = `${unitAt("RECEIVER")?.address ?? ""} ${signed.id ?? `login ${signed.name}`}`;
  const held = administratorsKept.get(key);

  if (held !== undefined && now - held.at < KEPT_MS) return await held.rooms;

  const rooms = administratorsRoomsRead(signed);

  administratorsKept.set(key, { at: now, rooms });
  rooms.catch(() => {
    if (administratorsKept.get(key)?.rooms === rooms) administratorsKept.delete(key);
  });

  return await rooms;
}

/** The rooms the administrators read forgotten, so the next ask reads them anew: a room was given another number. */
export function forgetAdministratorsRooms(): void {
  administratorsKept.clear();
  linkedKept.clear();
}

async function administratorsRoomsRead(signed: SignedIn): Promise<ReadonlySet<number>> {
  const [own, every, privacies, left] = await Promise.all([
    ownRooms(signed),
    receiverCall(receiver().GET("/rooms")),
    roomPrivacies(),
    signed.id === null ? new Set<number>() : roomsLeft(signed.id).then((rooms) => rooms.left)
  ]);
  // A deployment's room he left is his list's no more.
  const marked = every.items.filter((room) => bearsDeploymentMarks(room, privacies.get(room.id) ?? SHARED) && !left.has(room.id));
  // A room whose leaders cannot be read is taken as led, so no account's or unit's room is read as the deployment's on
  // a guess.
  const unled = await Promise.all(
    marked.map(async (room) => {
      const leadership = await roomLeadership(room.id);

      return leadership !== null && ledByNoOne(leadership);
    })
  );
  const deployment = marked.filter((_, at) => unled[at]).map((room) => room.id);

  return new Set([...own, ...deployment]);
}

/** The rooms a login reads, which are the rooms its lists hold: a member's own, the administrator's own and the
 * deployment's. */
export async function roomsReadBy(signed: SignedIn): Promise<ReadableRooms> {
  return signed.administrator ? await administratorsRooms(signed) : await ownRooms(signed);
}

/** The rooms the request's signed-in user reads, held for the request. */
export async function readableRooms(event: H3Event): Promise<ReadableRooms> {
  const held = event.context.readableRooms as ReadableRooms | undefined;

  if (held !== undefined) return held;

  const rooms = await roomsReadBy(await signedInUser(event));

  event.context.readableRooms = rooms;

  return rooms;
}

/** A room the signed-in user may read, or a refusal answering as if it did not stand. */
export async function requireReadableRoom(event: H3Event, chatId: number): Promise<void> {
  if (!(await readableRooms(event)).has(chatId)) {
    throw createError({ statusCode: 404, statusMessage: "Not Found" });
  }
}

/** Whether a room is the signed-in user's own: one they read by their account, never a deployment's room the
 * administrator reads beside his own. */
export async function isOwnRoom(event: H3Event, chatId: number): Promise<boolean> {
  const signed = await signedInUser(event);

  if (!signed.administrator) return (await readableRooms(event)).has(chatId);

  const held = event.context.ownRooms as ReadonlySet<number> | undefined;
  const own = held ?? (await ownRooms(signed));

  event.context.ownRooms = own;

  return own.has(chatId);
}

/** Whether the signed-in user looks at a room unseen: the administrator in a deployment's room that is not his own, whose read leaves
 * nothing its people can see (docs/web.md, 「Access」); a login with no account leaves no trace of a person. A room whose
 * ownership cannot be told is looked at unseen, so no trace is left by mistake. */
export async function looksUnseen(event: H3Event, chatId: number): Promise<boolean> {
  const signed = await signedInUser(event);

  if (!signed.administrator || signed.id === null) return false;

  return !(await isOwnRoom(event, chatId).catch(() => false));
}

/**
 * A room the signed-in user may change something of, refused 403 where it is another account's private room or a sealed
 * one as the receiver says (its `privateOf` and `sealed`), whoever reads it (docs/web.md, 「Access」). The receiver refuses the same change by the account each write names; this refusal stands before it.
 */
export async function requireWritableRoom(event: H3Event, chatId: number): Promise<void> {
  await requireReadableRoom(event, chatId);

  if (!(await mayChangeRoom(event, chatId))) throw fail(403, wording("room.error.private_room"));
}

/** Whether the signed-in user may change a room they read: any room but another account's private room or a sealed
 * one, as the receiver says it. */
export async function mayChangeRoom(event: H3Event, chatId: number): Promise<boolean> {
  return await changeJudge(await signedInUser(event))(chatId, await privacyOf(chatId));
}

/** How a login's changes are judged room by room, by the room's privacy: every room no one's goes, and any other as
 * the login's own account's, which a login with no account holds none of (the receiver's `docs/receiver.md`,
 * 「Console rooms and accounts」). */
export function changeJudge(signed: SignedIn): (room: number, privacy: RoomPrivacy) => Promise<boolean> {
  return async (_room, privacy) => writableBy(privacy, signed.id);
}
