import { agency, agencyCall } from "./agency";
import { receiver, receiverCall } from "./receiver";
import { unitAt } from "./units";

import type { AgentFace } from "#shared/types";

// The person number each chat agent's own words stand under, which the picture set for the agent in the console is kept
// under (docs/web.md, 「Profile photos」). The receiver names the number per room (`GET /rooms/{roomId}/own-number`), so
// each chat agent is asked for in every room it speaks in (the agency's `GET /supervisors/{name}/rooms`), then in every
// other room — a room the console made on the record road numbers no agent — and the first number answered in that
// order stands. No room's picture is ever an agent's face. The answer changes only as agents and rooms are made, so it
// is kept for a minute, and for the units it was read from: settings naming another agency or receiver read it again.

const KEPT_MS = 60_000;

let kept: { at: number; from: string; faces: Promise<AgentFace[]> } | null = null;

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

async function readFaces(): Promise<AgentFace[]> {
  const [supervisors, rooms] = await Promise.all([
    agencyCall(agency().GET("/supervisors")).then((answer) => answer.items).catch(() => []),
    receiverCall(receiver().GET("/rooms")).then((answer) => answer.items).catch(() => [])
  ]);
  // The chat agents are the supervisors, every one alike (docs/web.md, 「Sidebar」).
  return await Promise.all(
    supervisors.map(async ({ name }): Promise<AgentFace> => {
      const spoken = await agencyCall(agency().GET("/supervisors/{supervisorName}/rooms", { params: { path: { supervisorName: name } } }))
        .then((page) => page.items.map((item) => item.roomId))
        .catch(() => [] as number[]);
      const places = [...new Set([...spoken, ...rooms.map((room) => room.id)])];
      const numbers = await Promise.all(places.map((place) => ownNumber(place, name)));

      return { name, personId: numbers.find((number) => number !== null) ?? null };
    })
  );
}

/** Each chat agent's own person number, where the receiver names one. */
export function agentFaces(now: number = Date.now()): Promise<AgentFace[]> {
  const from = source();

  if (kept === null || kept.from !== from || now - kept.at >= KEPT_MS) {
    const faces = readFaces();

    kept = { at: now, from, faces };
    faces.catch(() => {
      kept = null;
    });
  }

  return kept.faces;
}
