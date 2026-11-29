import { ROOM_REACH_REFRESH_MS } from "#shared/config";
import { wording } from "#shared/wording";

import { userOf } from "./account-service";

import { signedInUser } from "./accounts";
import { publishConsoleEvent } from "./console-events";
import { ROOMS_WORD } from "./room-stream";
import { accountRooms } from "./console-rooms";
import { SHARED, privacyOf, readableBy, roomPrivacies, writableBy } from "./room-privacy";
import { fail } from "./fail";
import { onOwnersRoad, ownerChat, ownerStanding } from "./owner";
import { receiver, receiverCall } from "./receiver";
import { agency, agencyCall } from "./agency";
import { supervisorOwner } from "./axes";
import { unitAt } from "./units";

import type { SignedIn } from "./accounts";
import type { RoomPrivacy } from "./room-privacy";
import type { OwnerStanding } from "./owner";
import type { H3Event } from "h3";

// The rooms a signed-in user reads on the console (docs/web.md, 「Access」): the rooms they read by their account,
// their console memberships and their own BMO's private room, and for the administrator the rooms his linked
// identities reach beside them, all of them his own rooms, and the deployment's rooms. Being the administrator reaches
// no other account's room: a room outside them answers as if it did not stand, to him as to anyone. A deployment's
// room he reads that is not his own leaves nothing its people can see.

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

// The rooms an administrator's linked identities reach: where one has a message, and the one-to-one each is. Anyone
// else's identities reach no room of their own, since the account service keeps no grant on a room.
async function linkedRooms(account: number, administrator: boolean): Promise<number[]> {
  if (!administrator) return [];

  const senders = (await userOf(account))?.senders ?? [];

  if (senders.length === 0) return [];

  return [...new Set([...(await roomsSpokenIn(senders)), ...senders])];
}

/** The rooms an account reads as any person does: its console memberships, its own private rooms among them — the
 * owner's private chat for the owner's account alone, as the receiver answers them — and, for an administrator, his
 * linked identities' rooms, each held to whose private room it is now, so a membership never outlives its room becoming another's or sealed. The
 * owner's private chat is the owner's account's own, the moment the console stands it (docs/accounts.md, 「The owner's
 * account」), and a console login standing before the account model, which is the owner's, holds it alone. */
export async function ownRooms(signed: SignedIn): Promise<ReadonlySet<number>> {
  if (signed.id === null) {
    const chat = signed.administrator ? await ownerChat() : null;

    return new Set(chat === null ? [] : [chat]);
  }

  // The receiver's memberships hold the account's private rooms beside the rooms it was let into or opened; of the
  // rooms its identities reach, another account's private room and a sealed one are no rooms of its own.
  const account = signed.id;
  const [memberships, linked, privacies, owner] = await Promise.all([
    accountRooms(account),
    linkedRooms(account, signed.administrator),
    roomPrivacies(),
    signed.administrator ? ownerStanding() : Promise.resolve(null)
  ]);
  const own = [...memberships, ...linked].filter((room) => readableBy(privacies.get(room) ?? SHARED, account));
  const chat = owner?.account === account ? await ownerChat() : null;

  return new Set([...own, ...(chat === null ? [] : [chat])]);
}

/** A change of the rooms an account reads, made through the console: a room it was let into or opened, or one it
 * left or was taken out of. */
export interface ReachChange {
  account: number;
  room: number;
  left: boolean;
}

const reachListeners = new Set<(change: ReachChange) => void>();

/** Hears every change of the rooms an account reads as it is said, until the answer is called. */
export function onRoomReachChange(listener: (change: ReachChange) => void): () => void {
  reachListeners.add(listener);

  return () => reachListeners.delete(listener);
}

/** Says to every open stream that an account's rooms changed, and to that account's open tabs, so their room lists
 * are read again whether or not the room's own news has reached them. */
export function roomReachChanged(change: ReachChange): void {
  administratorsKept.clear();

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

/** What of a room tells whether it bears the deployment's marks: the mode it was added in from the add dialog, none
 * where it was not, and whether the owner allowed it with his allow command. */
export interface DeploymentMarks {
  mode: string | null;
  listened: boolean;
}

/** Whether a room bears the deployment's marks: added in a mode or allowed by the owner's allow command, and neither
 * someone's private room nor sealed. Whether it is the deployment's asks besides that no account leads it. */
export function bearsDeploymentMarks(room: DeploymentMarks, privacy: RoomPrivacy): boolean {
  return (room.mode !== null || room.listened) && privacy.privateOf === null && !privacy.sealed;
}

/** The organisation units the agency files each supervisor under, of those filed under a unit and no account; null
 * where the agency cannot say. */
async function supervisorUnits(): Promise<ReadonlyMap<string, number> | null> {
  try {
    const { items } = await agencyCall(agency().GET("/supervisors"));

    return new Map(items.flatMap((one) => (one.ownerUnit === null || one.ownerUnit === undefined || supervisorOwner(one) !== null ? [] : [[one.name, one.ownerUnit] as const])));
  } catch {
    return null;
  }
}

/** Whether no account and no organisation unit leads a room, so it is no one's: the receiver names no account leading
 * it (its `GET /rooms/{roomId}/leaders`) and no unit, where its answer names units, and otherwise none of the
 * supervisors the room names is filed under a unit, as the agency files them. A room whose leaders cannot be read is
 * taken as led, so no account's or unit's room is read as the deployment's on a guess. */
async function ledByNoOne(roomId: number, supervisors: readonly string[], units: () => Promise<ReadonlyMap<string, number> | null>): Promise<boolean> {
  let answer: { leaders: number[]; units?: unknown };

  try {
    answer = await receiverCall(receiver().GET("/rooms/{roomId}/leaders", { params: { path: { roomId } } }));
  } catch {
    return false;
  }

  if (answer.leaders.length > 0) return false;
  if (Array.isArray(answer.units)) return answer.units.length === 0;
  if (supervisors.length === 0) return true;

  const filed = await units();

  return filed !== null && supervisors.every((name) => !filed.has(name));
}

/** The rooms the administrator reads (docs/web.md, 「Access」): his own and the deployment's, and no other. A room is
 * the deployment's where it bears the deployment's marks and no account or unit leads it, so a company's room led by
 * its own account's or unit's supervisor is none of the deployment's whatever mode it was added in. Kept a short while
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

async function administratorsRoomsRead(signed: SignedIn): Promise<ReadonlySet<number>> {
  const [own, every, privacies] = await Promise.all([ownRooms(signed), receiverCall(receiver().GET("/rooms")), roomPrivacies()]);
  const marked = every.items.filter((room) => bearsDeploymentMarks(room, privacies.get(room.id) ?? SHARED));
  let units: Promise<ReadonlyMap<string, number> | null> | null = null;
  const unitsOnce = async (): Promise<ReadonlyMap<string, number> | null> => await (units ??= supervisorUnits());
  const unled = await Promise.all(marked.map(async (room) => await ledByNoOne(room.id, room.supervisors, unitsOnce)));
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
 * nothing its people can see (docs/web.md, 「Access」); a console login standing before the account model is the owner's,
 * with no other person's room beside his. A room whose ownership cannot be told is looked at unseen, so no trace is left
 * by mistake. */
export async function looksUnseen(event: H3Event, chatId: number): Promise<boolean> {
  const signed = await signedInUser(event);

  if (!signed.administrator || signed.id === null) return false;

  return !(await isOwnRoom(event, chatId).catch(() => false));
}

/** The account a signed-in login changes a room as: its own, or for a console login standing before the account model,
 * which writes on the owner's own road, the owner's account where the owner's sender stands linked to one, and none
 * where it stands linked to none — the same account the receiver takes the owner's road to act for. */
export async function actingAccount(signed: SignedIn, standing: () => Promise<OwnerStanding> = ownerStanding): Promise<number | null> {
  if (signed.id !== null) return signed.id;
  if (!signed.administrator) return null;

  const owner = await standing();

  return owner.linked ? owner.account : null;
}

/**
 * A room the signed-in user may change something of, refused 403 where it is another account's private room or a sealed
 * one as the receiver says (its `privateOf` and `sealed`), whoever reads it (docs/web.md, 「Access」). The receiver refuses the same change by the account each write names; this refusal stands before it,
 * and is the only one for a console login standing before the account model, whose writes name no account.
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
 * its acting account's; a login on the owner's own road — a console login standing before the account model, and the
 * owner's account while his sender stands linked to none — writes in his own private chat always, sealed or not, and
 * in another private room only as the owner's linked account, never while it is unlinked (the receiver's
 * `docs/receiver.md`, 「Console rooms and accounts」). Who the login acts as is asked only where a room is
 * someone's. */
export function changeJudge(signed: SignedIn, standing: () => Promise<OwnerStanding> = ownerStanding): (room: number, privacy: RoomPrivacy) => Promise<boolean> {
  let account: Promise<number | null> | null = null;
  let road: Promise<boolean> | null = null;
  let ownChat: Promise<number | null> | null = null;

  // The owner's account while his sender stands linked to none speaks on his road, which acts for no account.
  const actsAs = async (): Promise<number | null> => (signed.id !== null && (await (road ??= onOwnersRoad(signed, standing))) ? null : await actingAccount(signed, standing));

  return async (room, privacy) => {
    if (privacy.privateOf === null && !privacy.sealed) return true;
    if ((await (road ??= onOwnersRoad(signed, standing))) && room === (await (ownChat ??= ownerChat()))) return true;

    return writableBy(privacy, await (account ??= actsAs()));
  };
}
