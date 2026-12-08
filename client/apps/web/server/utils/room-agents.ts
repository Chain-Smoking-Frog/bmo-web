import { chatAgent } from "#shared/agent-names";
import { wording } from "#shared/wording";

import { standingBmoOf } from "./account-service";
import { agency, agencyCall } from "./agency";
import { filedAccount } from "./agent-ownership";
import { defaultAnswerer } from "./owner";
import { receiverRoute } from "./receiver";

import type { RoomAgent } from "#shared/types";

// The agent a private room stands as (docs/web.md, 「An agent's private room stands as its agent」): every private room,
// the administrator's as anyone's, as the supervisor that answers it, under the name that agent answers to there. A person's own BMO
// answers to the name its profile stands with, never to a label made with the person's name; an agent the room's own
// account does not hold to its label. The receiver's own title for the room is left as it is.

/** What the receiver says of a room that tells whose private room it is and who answers it. */
export interface AnsweredRoom {
  id: number;
  privateOf: number | null;
  supervisors: readonly string[];
}

/** A supervisor as the agency lists it, as much of it as names it and says what account it is filed under. */
export interface NamedSupervisor {
  name: string;
  label?: string | null;
  ownerAccount?: number | null;
}

/** The answering agent of a room, and the account that holds it as its own where the room's own account is filed as
 * its owner — the one account whose BMO profile names the room. */
export interface AnsweringAgent {
  agent: NamedSupervisor;
  heldBy: number | null;
}

/** The answering agent a room stands as, before its name is read: for a private room the supervisor that answers it,
 * the one the room's account is filed as the owner of first among those the room names, else the default answerer
 * that answers every room naming none, else the chat agent the settings name; none for any other room. */
export function answeringAgent(room: AnsweredRoom, supervisors: readonly NamedSupervisor[], answerer: string | null = null): AnsweringAgent | null {
  if (room.privateOf === null) return null;

  const chat = chatAgent().name;
  const fallback = answerer ?? (chat === "" ? null : chat);
  const names = room.supervisors.length > 0 ? room.supervisors : fallback === null ? [] : [fallback];
  const answering = names.map((name) => supervisors.find((supervisor) => supervisor.name === name) ?? { name });
  const held = answering.find((supervisor) => filedAccount(supervisor) === room.privateOf) ?? null;

  const agent = held ?? answering[0];

  return agent === undefined ? null : { agent, heldBy: held === null ? null : room.privateOf };
}

/** The name a person's own BMO answers to: the name its profile stands with, the pack's word for a BMO where the
 * profile names none. */
export function profileName(standing: { name: { value: string | null } } | null): string {
  const name = standing?.name.value?.trim() ?? "";

  return name === "" ? wording("account.label.bmo_name") : name;
}

// The supervisors as the agency lists them; none where it does not answer, so each room's answering agent stands by its
// registration name alone.
async function listedSupervisors(): Promise<NamedSupervisor[]> {
  try {
    return (await agencyCall(agency().GET("/supervisors"))).items;
  } catch {
    return [];
  }
}

// The name a room's answering agent is read by: where the room's own account holds it, the name that account's BMO
// profile stands with; where it holds it not, the agent's own label or its registration name.
async function nameOf(answer: AnsweringAgent): Promise<string> {
  const { agent, heldBy } = answer;

  if (heldBy === null) return agent.label?.trim() || agent.name;

  const standing = await standingBmoOf(heldBy).catch((error: unknown) => {
    console.error(`account ${heldBy}: its BMO's profile could not be read for its room's name: ${String(error)}`);

    return null;
  });

  return profileName(standing);
}

/** The agent each private room among `rooms` stands as, by the room's number; a room standing as none is left out. */
export async function roomAgents(rooms: readonly AnsweredRoom[]): Promise<Map<number, RoomAgent>> {
  const answered = rooms.filter((room) => room.privateOf !== null);

  if (answered.length === 0) return new Map();

  const [supervisors, answerer] = await Promise.all([listedSupervisors(), answered.some((room) => room.supervisors.length === 0) ? defaultAnswerer() : null]);
  const named = await Promise.all(
    answered.map(async (room) => {
      const answer = answeringAgent(room, supervisors, answerer);

      return answer === null ? [] : [[room.id, { name: answer.agent.name, title: await nameOf(answer) }] as const];
    })
  );

  return new Map(named.flat());
}

/** The agent one room stands as, read off the receiver's own read of it; none where it stands as none. */
export async function roomAgentOf(room: number): Promise<RoomAgent | null> {
  const view = await receiverRoute<{ privateOf?: unknown; supervisors?: unknown } | null>(`/rooms/${room}`);
  const privateOf = typeof view?.privateOf === "number" && Number.isSafeInteger(view.privateOf) ? view.privateOf : null;
  const supervisors = Array.isArray(view?.supervisors) ? view.supervisors.filter((name): name is string => typeof name === "string") : [];

  return (await roomAgents([{ id: room, privateOf, supervisors }])).get(room) ?? null;
}
