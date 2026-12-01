import { agency, agencyCall } from "./agency";
import { chatRoadName, receiver, receiverCall } from "./receiver";

import type { RoomOwnerVoice, RoomSupervisorOption, RoomSupervisorStanding, RoomSupervisorsView } from "#shared/types";

// The supervisors a room names and the ones it may still be told to call (docs/web.md, the room screen's members tab):
// the list the room stands on, the supervisors standing in it as the receiver answers them, and the candidates, the
// supervisors the agency registers less the ones standing there, since one answering there already is no choice to
// make. Beside them, why a supervisor whose own account is not in the room cannot answer it in the owner's account,
// where it cannot (the receiver's `ownerVoice`). An agency that does not answer is a failure the row says, not an
// empty choice.

/** The names an answer holds in a list, each trimmed, none empty, none twice. */
function names(held: unknown): string[] {
  if (!Array.isArray(held)) return [];

  return [
    ...new Set(
      held
        .filter((one): one is string => typeof one === "string")
        .map((one) => one.trim())
        .filter((one) => one !== "")
    ),
  ];
}

/** Why the owner's account cannot answer the room, as the receiver's `ownerVoice` says it, by the chat service's name. */
function ownerVoiceOf(blocked: { code: string; provider: string } | null | undefined): RoomOwnerVoice | null {
  if (blocked === null || blocked === undefined) return null;

  return { why: blocked.code === "room-read-only" ? "read-only" : "service-down", service: chatRoadName(blocked.provider) };
}

/** The room's list of supervisors and the candidates to choose among, for the administrator who reads it. */
export async function roomSupervisors(roomId: number): Promise<RoomSupervisorsView> {
  const [room, supervisors, answerers] = await Promise.all([
    receiverCall(receiver().GET("/rooms/{roomId}", { params: { path: { roomId } } })),
    agencyCall(agency().GET("/supervisors")),
    receiverCall(receiver().GET("/rooms/{roomId}/answerers", { params: { path: { roomId } } }))
  ]);
  const labelOf = (name: string): string => supervisors.items.find((one) => one.name === name)?.label?.trim() || name;
  // The supervisors standing in the room, named or by their own accounts, as the receiver answers them.
  const standingSupervisors: RoomSupervisorStanding[] = answerers.items.map((answerer) => ({
    name: answerer.agentName,
    label: labelOf(answerer.agentName),
    named: answerer.named,
    byAccount: answerer.byAccount,
    on: answerer.on,
    voice: answerer.voice === "own-account" || answerer.voice === "record" ? answerer.voice : "owner-account"
  }));
  const standing = new Set(standingSupervisors.map((one) => one.name));
  const candidates: RoomSupervisorOption[] = [];

  for (const supervisor of supervisors.items) {
    const name = supervisor.name.trim();

    if (name === "" || standing.has(name) || candidates.some((one) => one.name === name)) continue;

    candidates.push({ name, label: supervisor.label?.trim() || name });
  }

  return { supervisors: names(room.supervisors), candidates, standing: standingSupervisors, ownerVoice: ownerVoiceOf(answerers.ownerVoice) };
}
