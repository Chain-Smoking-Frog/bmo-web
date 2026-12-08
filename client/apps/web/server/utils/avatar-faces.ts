import { senderLinks, userPictures, usersSenders } from "./account-service";
import { agentFaces } from "./agent-faces";
import { untitled } from "./archive";
import { avatarRows, pictureAddress } from "./avatars";
import { receiver, receiverCall } from "./receiver";
import { roomPrivacies, type RoomPrivacy } from "./room-privacy";

import type { AvatarRef, KeptPicture, WornPicture } from "#shared/types";

// The one place the console answers the pictures it shows (docs/web.md, 「Profile photos」). A person who is a console
// user wears the photo they registered, kept by the account service, under every number they hold, and nothing else; anyone else wears the
// picture their chat service handed in; a chat agent wears the picture set for it in the console and nothing else. No
// picture stands in for another. Every screen reads the answer given here, so no screen decides a face for itself.

/** The face each numbered person of a console user wears, by their number: the picture the account registered with
 * the account service, worn by every number the account holds, or none (`null`) where it registered none, so no
 * picture a chat service handed in under one of its numbers stands as a console user's face. A console user is an
 * account that may sign in (docs/accounts.md, 「Users and senders」), found through a number the receiver keeps a
 * picture of or through the picture it registered; a number of anyone else is absent, and wears its own picture. */
export async function wornFaces(kept: readonly KeptPicture[]): Promise<ReadonlyMap<number, WornPicture | null>> {
  const registered = await userPictures().catch(() => []);
  const registeredHeld = await usersSenders(registered.map((picture) => picture.user)).catch(() => []);
  const numbers = new Set([
    ...kept.filter((picture) => picture.kind === "person").map((picture) => picture.id),
    ...registeredHeld.flatMap((holder) => holder.senders)
  ]);
  const links = numbers.size === 0 ? [] : await senderLinks([...numbers]).catch(() => []);
  const linked = new Map<number, number[]>();

  for (const link of links) {
    const account = Number(link.user);

    if (link.signsIn && Number.isSafeInteger(account)) linked.set(account, [...(linked.get(account) ?? []), link.sender]);
  }

  const pictures = new Map(registered.map((picture) => [picture.user, picture.setAt]));
  const accounts = [...linked.keys()];

  if (accounts.length === 0) return new Map();

  const faces = new Map<number, WornPicture | null>();
  const held = await usersSenders(accounts).catch(() => []);

  for (const account of accounts) {
    const setAt = pictures.get(account);
    const every = new Set([...(held.find((holder) => holder.user === account)?.senders ?? []), ...(linked.get(account) ?? [])]);
    const worn = setAt === undefined ? null : { account, setAt, number: Math.min(...every) };

    for (const number of every) faces.set(number, worn);
  }

  return faces;
}

// The person numbers chat agents' words stand under, whose only face is the one set for the agent in the console;
// none where the agency cannot be read.
async function agentNumbers(): Promise<ReadonlySet<number>> {
  const faces = await agentFaces().catch(() => []);

  return new Set(faces.flatMap((face) => (face.personId === null ? [] : [face.personId])));
}

/** Every picture the console can show the reader: a room's own, a console user's registered photo under each of
 * their numbers, any other person's chat service picture, a chat agent's picture set in the console, and the
 * one-to-ones among `rooms` wearing their console user's photo or none. */
export async function avatarFaces(rooms: ReadonlySet<number>): Promise<AvatarRef[]> {
  const kept = await avatarRows();
  const [faces, agents] = await Promise.all([wornFaces(kept), agentNumbers()]);
  const refs = new Map<string, AvatarRef>();

  for (const picture of kept) {
    if (picture.kind === "person" && faces.has(picture.id)) continue;
    // A picture a chat service handed in under an agent's own number is not the agent's face.
    if (picture.kind === "person" && agents.has(picture.id) && !picture.set) continue;

    refs.set(`${picture.kind}:${picture.id}`, { kind: picture.kind, id: picture.id, url: pictureAddress(picture.kind, picture.id, picture.takenAt) });
  }

  for (const [number, worn] of faces) {
    if (worn !== null) refs.set(`person:${number}`, { kind: "person", id: number, url: pictureAddress("person", worn.number, worn.setAt) });
  }

  for (const [number, worn] of await oneToOnes(rooms, faces)) {
    if (worn === null) refs.delete(`room:${number}`);
    else refs.set(`room:${number}`, { kind: "room", id: number, url: pictureAddress("person", worn.number, worn.setAt) });
  }

  return [...refs.values()];
}

// The readable rooms the console names from a person (「Sidebar」) who is a console user: no title of their own, not a
// private room, and standing under a number of an account, the only numbers `faces` holds. Such a room stands for its
// console user, so it wears the photo they set or none (`null`), never the picture its chat service gave the room; the
// room list and the conversation then read alike. Where no number is a console user's nothing is asked of the
// receiver, and every room keeps its own picture.
async function oneToOnes(
  rooms: ReadonlySet<number>,
  faces: ReadonlyMap<number, WornPicture | null>
): Promise<ReadonlyMap<number, WornPicture | null>> {
  const worn = new Map<number, WornPicture | null>();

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
