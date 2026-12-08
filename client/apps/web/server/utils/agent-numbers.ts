import { agency, agencyCall } from "./agency";
import { receiver, receiverCall } from "./receiver";
import { unitAt } from "./units";

// The person numbers each chat agent's own words stand under, which the picture set for the agent in the console is
// kept under (docs/web.md, 「Profile photos」). The receiver names the number per room (`GET /rooms/{roomId}/own-number`),
// so each chat agent is asked for in every room it speaks in (the agency's `GET /supervisors/{name}/rooms`) and in
// every other room, a room the console made on the record road numbering no agent. The answer changes only as agents
// and rooms are made, so it is kept for a minute, and for the units it was read from: settings naming another agency or
// receiver read it again. A read that cannot list the agents keeps the last answer for the same units, so a number an
// agent speaks under is never taken for a person's while the agency does not answer.

const KEPT_MS = 60_000;

/** Every number one chat agent's words stand under, as the receiver names them. */
export interface AgentNumbers {
  name: string;
  numbers: readonly number[];
}

let kept: { at: number; from: string; numbers: Promise<AgentNumbers[]> } | null = null;
let last: { from: string; numbers: AgentNumbers[] } | null = null;

// The units the answer is read from, as the settings name them now.
function source(): string {
  return `${unitAt("AGENCY")?.address ?? ""} ${unitAt("RECEIVER")?.address ?? ""}`;
}

async function ownNumber(roomId: number, agentName: string): Promise<number | null> {
  try {
    const answer = await receiverCall(
      receiver().GET("/rooms/{roomId}/own-number", { params: { path: { roomId }, query: { agentName } } })
    );

    return answer.number ?? null;
  } catch {
    return null;
  }
}

async function readNumbers(): Promise<AgentNumbers[]> {
  const [supervisors, rooms] = await Promise.all([
    agencyCall(agency().GET("/supervisors")).then((answer) => answer.items),
    receiverCall(receiver().GET("/rooms")).then((answer) => answer.items).catch(() => [])
  ]);
  // The chat agents are the supervisors, every one alike (docs/web.md, 「Sidebar」).
  return await Promise.all(
    supervisors.map(async ({ name }): Promise<AgentNumbers> => {
      const spoken = await agencyCall(agency().GET("/supervisors/{supervisorName}/rooms", { params: { path: { supervisorName: name } } }))
        .then((page) => page.items.map((item) => item.roomId))
        .catch(() => [] as number[]);
      const places = [...new Set([...spoken, ...rooms.map((room) => room.id)])];
      const numbers = await Promise.all(places.map((place) => ownNumber(place, name)));

      return { name, numbers: [...new Set(numbers.filter((number) => number !== null))] };
    })
  );
}

/** Each chat agent's own person numbers, where the receiver names any. Throws where the agents could never be listed
 * from these units. */
export function agentNumbers(now: number = Date.now()): Promise<AgentNumbers[]> {
  const from = source();

  if (kept === null || kept.from !== from || now - kept.at >= KEPT_MS) {
    const numbers = readNumbers().then(
      (read) => {
        last = { from, numbers: read };

        return read;
      },
      (error: unknown) => {
        kept = null;

        if (last !== null && last.from === from) return last.numbers;

        throw error;
      }
    );

    kept = { at: now, from, numbers };
  }

  return kept.numbers;
}
