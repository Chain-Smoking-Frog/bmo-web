import { senderLinks, userPictureOf } from "./account-service";
import { receiver } from "./receiver";
import { unitAt } from "./units";

import type { AvatarKind, KeptPicture } from "#shared/types";

// A room's and a person's profile picture, which the receiver keeps for every chat service and for the console and
// serves by its kind and number (docs/web.md, 「Profile photos」; the receiver's `docs/api.md`, `GET /avatars`,
// `GET /rooms/{roomId}/avatar` and `GET /people/{personId}/avatar`). The receiver is the one road a picture reaches
// the console by: no chat service is asked for one, so a chat service added to the system adds nothing here. The
// console serves it under its own path behind the sign-in, so the browser never names the unit.

const KINDS: readonly string[] = ["room", "person"];

export function isAvatarKind(value: unknown): value is AvatarKind {
  return typeof value === "string" && KINDS.includes(value);
}

// How many pictures one page of the receiver's list carries. The list is one row per room and per person, so a
// page of this size walks it in a few calls.
const AVATAR_PAGE = 200;

/** Whether the settings name the receiver: where they do not, no call is made and every screen stands its letters. */
export function receiverNamed(): boolean {
  return unitAt("RECEIVER") !== null;
}

// The address one kept picture is served at. It carries the moment the picture was received, so a browser keeps what
// it holds until the receiver keeps a new one and the address changes with it.
export function pictureAddress(kind: AvatarKind, subject: number, takenAt: number): string {
  return `/api/avatars/${kind}/${subject}?v=${takenAt}`;
}

// Every picture the receiver keeps, read from its `GET /avatars` a page at a time, each with the mark saying whether
// the standing picture is the one set in the console. A page is walked by the moment the last picture on it was taken,
// oldest first, so no picture is read twice or left behind. A page the receiver does not answer ends the walk with
// what has been read so far: the screens fall back to their letters rather than standing empty. What the console
// answers a reader with is decided from these rows in one place (`avatarFaces`, docs/web.md, 「Profile photos」).
export async function avatarRows(): Promise<KeptPicture[]> {
  if (!receiverNamed()) return [];

  const kept: KeptPicture[] = [];
  let after: number | null = null;

  for (;;) {
    const query: { limit: number; after?: number } = after === null ? { limit: AVATAR_PAGE } : { limit: AVATAR_PAGE, after };
    let page: { items?: unknown; more?: unknown };

    try {
      const { data } = await receiver().GET("/avatars", { params: { query } });

      if (data === undefined) return kept;

      page = data;
    } catch {
      return kept;
    }

    const items = Array.isArray(page.items)
      ? (page.items as { kind?: unknown; id?: unknown; takenAt?: unknown; set?: unknown }[])
      : [];

    for (const item of items) {
      if (!isAvatarKind(item.kind)) continue;
      if (typeof item.id !== "number" || !Number.isSafeInteger(item.id)) continue;
      if (typeof item.takenAt !== "number" || !Number.isFinite(item.takenAt)) continue;

      // A receiver that answers no mark hands over nothing the console set, which is what a receiver before the
      // mark stood answers, so every picture is then the chat service's own.
      kept.push({ kind: item.kind, id: item.id, takenAt: item.takenAt, set: item.set === true });
    }

    if (page.more !== true || items.length === 0) return kept;

    const last = items.at(-1)?.takenAt;

    if (typeof last !== "number" || !Number.isFinite(last) || (after !== null && last <= after)) return kept;

    after = last;
  }
}

// One subject's picture, its bytes and the type the receiver names, or null where the receiver keeps none or is not
// reached.
export interface AvatarPicture {
  bytes: Uint8Array;
  type: string;
}

/** The console user a person number is: the account linked to it where that account may sign in, or null where the
 * number is no console user's, linked to none or to a user made for a sender alone, an invitation not yet accepted
 * or an account that left (docs/accounts.md, 「Users and senders」). Throws where the account service cannot say. */
export async function consoleUserOf(number: number): Promise<number | null> {
  const link = (await senderLinks([number])).find((one) => one.sender === number);
  const account = link?.signsIn === true ? Number(link.user) : Number.NaN;

  return Number.isSafeInteger(account) ? account : null;
}

/** One subject's picture: a console user's number serves the picture the account registered with the account service
 * and nothing else, so the receiver's under that number never stands in; any other subject the receiver's. None
 * where the account service cannot say whose a number is, so no face is shown on a guess. */
export async function avatarPicture(kind: AvatarKind, subjectId: number): Promise<AvatarPicture | null> {
  if (kind === "person") {
    const account = await consoleUserOf(subjectId).catch(() => undefined);

    if (account === undefined) return null;
    if (account !== null) return await userPictureOf(account).then((picture) => ({ bytes: picture.bytes, type: picture.type }), () => null);
  }

  return await receiverPicture(kind, subjectId);
}

/** A subject's picture as the receiver keeps it. */
export async function receiverPicture(kind: AvatarKind, subjectId: number): Promise<AvatarPicture | null> {
  if (!receiverNamed()) return null;

  try {
    const { data, response } =
      kind === "room"
        ? await receiver().GET("/rooms/{roomId}/avatar", { params: { path: { roomId: subjectId } }, parseAs: "arrayBuffer" })
        : await receiver().GET("/people/{personId}/avatar", { params: { path: { personId: subjectId } }, parseAs: "arrayBuffer" });

    if (!response.ok || data === undefined) return null;

    return { bytes: new Uint8Array(data), type: response.headers.get("content-type") ?? "image/jpeg" };
  } catch {
    return null;
  }
}
