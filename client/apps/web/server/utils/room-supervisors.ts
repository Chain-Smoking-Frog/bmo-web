import { agency, agencyCall, everySupervisor } from "./agency";
import { filedAccount } from "./agent-ownership";
import { acting } from "./console-rooms";
import { ADMINISTRATOR_ONLY, SUPERVISOR_CODES, chatRoadName, receiver, receiverCall, receiverRoute } from "./receiver";
import { privacyIn, privacyOf, writableBy } from "./room-privacy";

import type { components as ReceiverComponents } from "@bmo/receiver-client/schema";
import type { SignedIn } from "./accounts";
import type { RoomOwnerVoice, RoomSupervisorOption, RoomSupervisorOwnSession, RoomSupervisorStanding, RoomSupervisorsView } from "#shared/types";

// The vendored client predates `voiceless`, the receiver's code for why an answerer has no voice, and `ownProgram`,
// whether it keeps a program of its own for the room, so both stand optional here.
type ReceiverAnswerer = ReceiverComponents["schemas"]["Answerer"] & { voiceless?: string | null; ownProgram?: boolean };

// A supervisor as the agency registers it, as far as the room's list reads it.
type Registered = { name: string; label?: string | null };

// The supervisors a room names and the ones it may still be told to call (docs/web.md, the room screen's members tab):
// the list the room stands on, the supervisors standing in it as the receiver answers them, and the candidates, the
// supervisors the agency registers less the ones standing there, since one answering there already is no choice to
// make, and less those of one room, which the list is never told to call. Beside them, why a supervisor whose own account is not in the room cannot answer it in the owner's account,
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

  const why = blocked.code === "room-read-only" ? "read-only" : blocked.code === "avatar-off" ? "avatar-off" : "service-down";

  return { why, service: chatRoadName(blocked.provider) };
}

/** The supervisors standing in a room, named or by their own accounts, as the receiver answers them, each called by
 * the label the agency registers it under, its name where none stands. Whether a supervisor keeps its own session
 * there is set by the administrator and the supervisor's own account, in a room the reader may change. */
function standingOf(answerers: readonly ReceiverAnswerer[], supervisors: readonly Registered[], reader: SignedIn | null): RoomSupervisorStanding[] {
  const owns = (name: string): boolean => reader?.id !== null && supervisors.some((one) => one.name === name && filedAccount(one) === reader?.id);
  const labelOf = (name: string): string => supervisors.find((one) => one.name === name)?.label?.trim() || name;

  return answerers.map((answerer) => ({
    name: answerer.agentName,
    label: labelOf(answerer.agentName),
    named: answerer.named,
    byAccount: answerer.byAccount,
    on: answerer.on,
    voice: answerer.voice === "own-account" || answerer.voice === "record" || answerer.voice === "none" ? answerer.voice : "owner-account",
    voiceless: answerer.voice === "none" ? (answerer.voiceless ?? null) : null,
    ownSession: answerer.ownProgram === true,
    mayOwnSession: reader !== null && (reader.administrator || owns(answerer.agentName))
  }));
}

/** What a read answers, or what stands in for it where the read fails, before it is sent too: a unit with no address
 * set refuses as its client is made. */
async function orElse<T>(read: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await read();
  } catch {
    return fallback;
  }
}

/** The supervisors standing in a room, for the room's members tab, which every reader of the room reads: none where
 * the receiver does not answer, and each by its name where the agency does not, since the list only marks who
 * answers there. `reader` is left out where nothing is offered to change. */
export async function roomStandingSupervisors(roomId: number, reader: SignedIn | null = null): Promise<RoomSupervisorStanding[]> {
  const [writer, answerers, supervisors] = await Promise.all([
    reader === null ? null : orElse(async () => (writableBy(await privacyOf(roomId), reader.id) ? reader : null), null),
    orElse(async () => (await receiverCall(receiver().GET("/rooms/{roomId}/answerers", { params: { path: { roomId } } }))).items, [] as ReceiverAnswerer[]),
    orElse(async () => await everySupervisor(), [] as { name: string; label?: string | null }[])
  ]);

  return standingOf(answerers, supervisors, writer);
}

/** The numbers a supervisor's bot accounts stand under on the chat services, as the agency holds them: the number a
 * room's members show each under (docs/web.md, the supervisor's bot accounts). None where the agency does not
 * answer. */
async function botNumbersOf(name: string): Promise<string[]> {
  const accounts = await orElse(
    async () => (await agencyCall(agency().GET("/supervisors/{supervisorName}/accounts", { params: { path: { supervisorName: name } } }))).items,
    [] as { number: string }[]
  );

  return accounts.map((account) => account.number.trim()).filter((number) => number !== "");
}

/** Each supervisor standing in a room by one of its own accounts, by the member numbers its bot accounts stand under,
 * so its bot's row among the room's people is the supervisor's own. Only those the receiver says have an account in
 * the room are asked. */
export async function supervisorBotNumbers(standing: readonly RoomSupervisorStanding[]): Promise<Map<string, RoomSupervisorStanding>> {
  const byAccount = standing.filter((one) => one.byAccount);
  const numbers = await Promise.all(byAccount.map((one) => botNumbersOf(one.name)));
  const held = new Map<string, RoomSupervisorStanding>();

  for (const [place, supervisor] of byAccount.entries()) {
    for (const number of numbers[place]!) if (!held.has(number)) held.set(number, supervisor);
  }

  return held;
}

/** The room's list of supervisors and the candidates to choose among, for the administrator who reads it. */
export async function roomSupervisors(reader: SignedIn, roomId: number): Promise<RoomSupervisorsView> {
  const [room, supervisors, answerers] = await Promise.all([
    receiverCall(receiver().GET("/rooms/{roomId}", { params: { path: { roomId } } })),
    everySupervisor(),
    receiverCall(receiver().GET("/rooms/{roomId}/answerers", { params: { path: { roomId } } }))
  ]);
  const writer = writableBy(privacyIn(room), reader.id) ? reader : null;
  const standingSupervisors = standingOf(answerers.items, supervisors, writer);
  const standing = new Set(standingSupervisors.map((one) => one.name));
  const candidates: RoomSupervisorOption[] = [];

  for (const supervisor of supervisors) {
    const name = supervisor.name.trim();

    if (name === "" || (supervisor.boundRoom ?? null) !== null || standing.has(name) || candidates.some((one) => one.name === name)) continue;

    candidates.push({ name, label: supervisor.label?.trim() || name });
  }

  // The vendored client predates the room's `ownProgram` too.
  const ownSession = (room as { ownProgram?: boolean }).ownProgram === true;

  return { supervisors: names(room.supervisors), candidates, standing: standingSupervisors, ownSession, ownerVoice: ownerVoiceOf(answerers.ownerVoice) };
}

/** Whether a supervisor keeps a session of its own for a room, written as `signed`, on a supervisor not yet standing
 * there too. The receiver's published client carries no such route (docs/boundary.md, 「Gaps the console meets」). */
export async function writeOwnSession(signed: SignedIn, roomId: number, name: string, on: boolean): Promise<RoomSupervisorOwnSession> {
  const account = acting(signed).account;
  const query = account === undefined ? "" : `?account=${account}`;
  const answer = await receiverRoute<{ agentName: string; ownProgram: boolean }>(
    `/rooms/${roomId}/supervisors/${encodeURIComponent(name)}/own-program${query}`,
    { method: "PUT", body: { ownProgram: on } },
    { passStatus: [403], codes: { ...ADMINISTRATOR_ONLY, ...SUPERVISOR_CODES } }
  );

  return { name: answer.agentName, on: answer.ownProgram };
}
