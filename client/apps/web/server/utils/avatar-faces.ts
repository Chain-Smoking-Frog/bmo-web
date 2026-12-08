import { senderLinks, userPictures, usersSenders } from "./account-service";
import { agentNumbers, type AgentNumbers } from "./agent-numbers";
import { untitled } from "./archive";
import { avatarRows, pictureAddress } from "./avatars";
import { receiver, receiverCall } from "./receiver";
import { roomPrivacies, type RoomPrivacy } from "./room-privacy";

import type { AvatarRef, KeptPicture, WornPicture } from "#shared/types";

// The one place the console answers the pictures it shows (docs/web.md, 「Profile photos」), by two rules and nothing
// else. A chat agent wears the picture set for it in the console, answered by the agent's name. A person who is a
// console user wears the photo they registered, kept by the account service, under every number they hold; anyone
// else wears the picture their chat service handed in. No picture stands in for another: a room's picture is never a
// face, a number an agent speaks under wears no chat service's picture, and a picture set in the console under a
// person's number is no person's face. Every screen reads the answer given here, so no screen decides a face for itself.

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

// Every number a chat agent's words stand under, none where the agency was never read.
async function readAgentNumbers(): Promise<readonly AgentNumbers[]> {
  return await agentNumbers().catch(() => []);
}

/** Every picture the console can show the reader as a room or a person: a room's own, a console user's registered
 * photo under each of their numbers, any other person's chat service picture, and the one-to-ones among `rooms`
 * wearing their console user's photo or none. A number a chat agent speaks under, and a picture the console set under
 * a person's number, stand in none of it. */
export async function avatarFaces(rooms: ReadonlySet<number>): Promise<AvatarRef[]> {
  const kept = await avatarRows();
  const [faces, agents] = await Promise.all([wornFaces(kept), readAgentNumbers()]);
  const spoken = new Set(agents.flatMap((agent) => agent.numbers));
  const refs = new Map<string, AvatarRef>();

  for (const picture of kept) {
    if (picture.kind === "person" && (faces.has(picture.id) || spoken.has(picture.id) || picture.set)) continue;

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

/** The picture each chat agent wears, by its name: the newest set in the console under a number its words stand under
 * that is its own alone, no other agent's and no console user's, whose numbers wear that user's photo; none where no
 * such picture stands, so the agent stands as its letter. A chat service's picture, a room's and a person's are never
 * an agent's face. */
export async function agentPictures(): Promise<ReadonlyMap<string, KeptPicture | null>> {
  const agents = await readAgentNumbers();

  if (agents.length === 0) return new Map();

  const kept = await avatarRows();
  const faces = await wornFaces(kept);

  return chosenPictures(kept, agents, new Set(faces.keys()));
}

/** The picture each agent wears out of what the receiver keeps, given the numbers of console users. */
export function chosenPictures(
  kept: readonly KeptPicture[],
  agents: readonly AgentNumbers[],
  users: ReadonlySet<number>
): ReadonlyMap<string, KeptPicture | null> {
  const holders = new Map<number, number>();

  for (const number of agents.flatMap((agent) => agent.numbers)) holders.set(number, (holders.get(number) ?? 0) + 1);

  const chosen = new Map<string, KeptPicture | null>();

  for (const agent of agents) {
    const own = new Set(agent.numbers.filter((number) => holders.get(number) === 1 && !users.has(number)));
    const set = kept.filter((picture) => picture.kind === "person" && picture.set && own.has(picture.id));

    chosen.set(agent.name, set.sort((one, other) => other.takenAt - one.takenAt || one.id - other.id)[0] ?? null);
  }

  return chosen;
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
