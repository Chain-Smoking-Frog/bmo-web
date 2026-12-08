import { checkUnit, homeUnit } from "./account-service";
import { agency, agencyCall } from "./agency";
import { supervisorOwner } from "./agent-ownership";
import { agentNumbers, type AgentNumbers } from "./agent-numbers";
import { agentPictures } from "./avatar-faces";
import { receiver, receiverCall } from "./receiver";

import type { SignedIn } from "./accounts";
import type { AgentFace } from "#shared/types";

// Each chat agent's face as a reader is answered it (docs/web.md, 「Profile photos」): the picture set for the agent in
// the console, by the agent's name and nothing else, of the chat agents the reader sees — their own, those filed under
// a person of a unit they head, and any other account's that has spoken in a room they read — and for the
// administrator every supervisor filed under an account. One filed under none is nobody's, and its face is nobody's to
// read (docs/accounts.md, 「Whose BMO a supervisor is」).

/** The address an agent's picture is read at. It carries the moment the picture was set, so a browser keeps what it
 * holds until a new one is set and the address changes with it. */
export function agentPictureAddress(name: string, takenAt: number): string {
  return `/api/agent-faces/${encodeURIComponent(name)}?v=${takenAt}`;
}

// Whether `head` heads the unit `person` stands in, or a unit above it, as the account service's unit check says; not
// where either cannot be read, so no face is shown on a guess.
async function headsPersonOf(head: number, person: number): Promise<boolean> {
  const unit = await homeUnit(String(person)).catch(() => null);

  if (unit === null) return false;

  return await checkUnit(unit.unit.id, head).catch(() => false);
}

/** The names of the chat agents a reader sees the faces of, given the rooms they read and each agent's numbers. */
export async function agentsSeenBy(
  signed: SignedIn,
  rooms: ReadonlySet<number>,
  numbers: readonly AgentNumbers[]
): Promise<ReadonlySet<string>> {
  const held = await agencyCall(agency().GET("/supervisors")).then((answer) => answer.items, () => []);
  const filed = held.flatMap((supervisor) => {
    const owner = supervisorOwner(supervisor);

    return owner === null ? [] : [{ name: supervisor.name, owner: owner.id }];
  });

  if (signed.administrator) return new Set(filed.map((one) => one.name));
  if (signed.id === null) return new Set();

  const account = signed.id;
  const listed = await receiverCall(receiver().GET("/rooms")).then((page) => page.items, () => []);
  const spoken = new Set(listed.flatMap((room) => (rooms.has(room.id) ? room.senders : [])));
  const seen = new Set<string>();
  const headed = new Map<number, Promise<boolean>>();

  for (const { name, owner } of filed) {
    const speaks = numbers.find((agent) => agent.name === name)?.numbers.some((number) => spoken.has(number)) ?? false;

    if (owner === account || speaks) {
      seen.add(name);
      continue;
    }

    if (!headed.has(owner)) headed.set(owner, headsPersonOf(account, owner));
    if (await headed.get(owner)!) seen.add(name);
  }

  return seen;
}

/** The face of every chat agent a reader sees, given the rooms they read. */
export async function agentFacesFor(signed: SignedIn, rooms: ReadonlySet<number>): Promise<AgentFace[]> {
  const numbers = await agentNumbers().catch(() => []);
  const [seen, pictures] = await Promise.all([agentsSeenBy(signed, rooms, numbers), agentPictures()]);

  return numbers
    .filter((agent) => seen.has(agent.name))
    .map((agent) => {
      const picture = pictures.get(agent.name) ?? null;

      return {
        name: agent.name,
        picture: picture === null ? null : agentPictureAddress(agent.name, picture.takenAt),
        numbered: agent.numbers.length > 0
      };
    });
}
