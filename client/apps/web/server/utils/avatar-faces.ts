import { senderLinks, usersSenders } from "./account-service";
import { untitled } from "./archive";
import { avatarRows, pictureAddress } from "./avatars";
import { receiver, receiverCall } from "./receiver";
import { roomPrivacies, type RoomPrivacy } from "./room-privacy";

import type { AvatarRef, KeptPicture, WornPicture } from "#shared/types";

// The one place the console answers the pictures it shows (docs/web.md, 「Profile photos」): what the receiver keeps,
// every number of an account wearing the photo set for it in the console, and a one-to-one wearing that photo too.
// Every screen reads the answer here gives, so the face of a person who speaks from several chat services is decided
// once for the whole console and no screen decides one for itself.

/** The face each numbered person wears, by their number: the newest of the pictures set in the console on one
 * account's numbers, worn by every number that account holds. A number linked to no account, and every number of an
 * account that set no picture in the console, are absent, which leaves each of them on its own picture or its
 * letter: a picture a chat service handed in is never another number's face. */
export async function wornFaces(kept: readonly KeptPicture[]): Promise<ReadonlyMap<number, WornPicture>> {
  const rows = new Map(kept.filter((picture) => picture.kind === "person").map((picture) => [picture.id, picture]));

  if (rows.size === 0) return new Map();

  const held = new Map<number, KeptPicture[]>();

  for (const link of await senderLinks([...rows.keys()]).catch(() => [])) {
    const account = Number(link.user);
    const picture = rows.get(link.sender);

    if (Number.isSafeInteger(account) && picture !== undefined) held.set(account, [...(held.get(account) ?? []), picture]);
  }

  const accounts = [...held.keys()];

  if (accounts.length === 0) return new Map();

  const faces = new Map<number, WornPicture>();
  const numbers = await usersSenders(accounts).catch(() => []);

  for (const account of accounts) {
    const pictures = held.get(account)!;
    const worn = faceOf(pictures);

    if (worn === undefined) continue;

    const every = new Set([...(numbers.find((holder) => holder.user === account)?.senders ?? []), ...pictures.map((picture) => picture.id)]);

    for (const number of every) faces.set(number, worn);
  }

  return faces;
}

// The one picture an account wears: the newest of those set in the console, none where it set none. Where two were
// taken at one moment the lower number stands, so the same list always answers the same face.
function faceOf(pictures: readonly KeptPicture[]): WornPicture | undefined {
  const worn = pictures.filter((picture) => picture.set).sort((one, other) => other.takenAt - one.takenAt || one.id - other.id)[0];

  return worn === undefined ? undefined : { id: worn.id, takenAt: worn.takenAt };
}

/** Every picture the console can show the reader: the ones the receiver keeps, the numbers of each account that set a
 * photo in the console wearing it, and the one-to-ones among `rooms` wearing the photo their person set. */
export async function avatarFaces(rooms: ReadonlySet<number>): Promise<AvatarRef[]> {
  const kept = await avatarRows();
  const faces = await wornFaces(kept);
  const refs = new Map<string, AvatarRef>();
  const keptPeople = new Set(kept.filter((picture) => picture.kind === "person").map((picture) => picture.id));

  for (const picture of kept) {
    const worn = picture.kind === "person" ? faces.get(picture.id) : undefined;

    refs.set(`${picture.kind}:${picture.id}`, {
      kind: picture.kind,
      id: picture.id,
      url: pictureAddress(picture.kind, worn?.id ?? picture.id, worn?.takenAt ?? picture.takenAt)
    });
  }

  // A number of an account that carries no picture of its own wears the photo that account set the same as the rest
  // of them, so a messenger that has handed nothing in still stands with the person's own photo.
  for (const [number, worn] of faces) {
    if (keptPeople.has(number)) continue;

    refs.set(`person:${number}`, { kind: "person", id: number, url: pictureAddress("person", worn.id, worn.takenAt) });
  }

  for (const [number, worn] of await oneToOnes(rooms, faces)) {
    refs.set(`room:${number}`, { kind: "room", id: number, url: pictureAddress("person", worn.id, worn.takenAt) });
  }

  return [...refs.values()];
}

// The readable rooms the console names from a person (「Sidebar」): no title of their own, not the owner's private
// chat, and a person wearing, under this very number, a photo set in the console, the only face `faces` holds. Those
// rooms are answered that photo, so the room list and the conversation read alike. Where nobody set a photo nothing is
// asked of the receiver, and a room keeps the picture its chat service gave it.
async function oneToOnes(
  rooms: ReadonlySet<number>,
  faces: ReadonlyMap<number, WornPicture>
): Promise<ReadonlyMap<number, WornPicture>> {
  const worn = new Map<number, WornPicture>();

  for (const [number, face] of faces) {
    if (rooms.has(number)) worn.set(number, face);
  }

  if (worn.size === 0) return worn;

  const [listed, privacies] = await Promise.all([
    receiverCall(receiver().GET("/rooms")).then((page) => page.items, () => []),
    roomPrivacies().catch(() => new Map<number, RoomPrivacy>())
  ]);
  const named = new Set<number>();

  // A private room stands as the agent that answers it and keeps its own picture (docs/web.md, 「An agent's private room
  // stands as its agent」), whoever's it is.
  for (const room of listed) {
    if (untitled(room.title) && !privacies.has(room.id)) named.add(room.id);
  }

  for (const number of [...worn.keys()]) {
    if (!named.has(number)) worn.delete(number);
  }

  return worn;
}
