import { ROOM_TITLE_LIMIT } from "#shared/config";
import { wording } from "#shared/wording";

import { signedInUser } from "../utils/accounts";
import { supervisorsOwnedBy } from "../utils/axes";
import { acting } from "../utils/console-rooms";
import { openedWith } from "../utils/room-opening";
import { ownerHeaders } from "../utils/owner-key";
import { roomReachChanged, roomReachSettled } from "../utils/room-reach";
import { writeOwnSession } from "../utils/room-supervisors";
import { unitsPeople } from "../utils/room-units";

import type { RoomAdded } from "#shared/types";
import type { H3Event } from "h3";

const isId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);

// A list whose every member reads as the kind asked; none where it is not a list or holds anything else. An absent list
// is empty.
function listOf<T>(value: unknown, reads: (one: unknown) => one is T): T[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every(reads)) return null;

  return value;
}

const isAccount = (one: unknown): one is string => typeof one === "string" && /^\d+$/.test(one);
const isName = (one: unknown): one is string => typeof one === "string" && one.trim() !== "";

// A group room opened in the console by any account (docs/web.md, the room screen's section on opening a room and
// letting people in): a room on the record alone, titled as typed, the opener's account its first member, the people
// and organisations chosen let in once it stands, and answered by the supervisors chosen. A person with no BMO of their
// own opens none. The opener's own BMO, their first supervisor, is named unless the administrator, who writes any
// room's supervisors, chose otherwise, none among it; every other opener names their own BMO alone, whatever was asked.
// The room stands in the opener's company and belongs to the opener's unit while it names their BMO, since a room
// belongs to its leader's unit. An organisation outside the reader's reach refuses the whole before anything is made;
// a person who cannot be let in is named in the answer, and the room stands with everyone else. `ownSessions` names
// those of the room's supervisors that start with a session of their own for it.
async function openedRoom(event: H3Event, asked: { title?: unknown; accounts?: unknown; units?: unknown; supervisors?: unknown; ownSessions?: unknown }): Promise<RoomAdded> {
  const signed = await signedInUser(event);
  const title = typeof asked.title === "string" ? asked.title.trim() : "";
  const accounts = listOf(asked.accounts, isAccount);
  const units = listOf(asked.units, isId);
  const names = listOf(asked.supervisors, isName);
  const ownSessions = listOf(asked.ownSessions, isName);

  if (title === "") throw fail(400, wording("room.error.open_title"));
  if (title.length > ROOM_TITLE_LIMIT) throw fail(400, wording("common.error.too_long", { n: ROOM_TITLE_LIMIT }));
  if (accounts === null || units === null || names === null || ownSessions === null) throw fail(400, wording("room.error.open_failed"));
  if (signed.id === null) throw fail(403, wording("room.error.no_account"));

  const own = (await supervisorsOwnedBy(signed.id))[0];

  if (own === undefined) throw fail(409, wording("room.error.open_no_bmo"));

  const organisations = await unitsPeople(signed, [...new Set(units)]);

  if (organisations === null) throw fail(403, wording("members.error.entry_forbidden"));

  const supervisors = signed.administrator && asked.supervisors !== undefined ? [...new Set(names.map((name) => name.trim()))] : [own.name];

  const apart = new Set(ownSessions.map((name) => name.trim()));

  return await openedWith(signed, title, supervisors, accounts, organisations, supervisors.filter((name) => apart.has(name)));
}

// A room added from a chat service, for the administrator: the service, a title that may be left out, and one of the room as the service numbers it, a contact to start a one-to-one with, or the
// contacts to start a group with, which needs the title; handed to the receiver as they came (the receiver's
// `docs/api.md`, 「Rooms」). A group may name its supervisor, one the signed-in person owns or none: the group
// carries only its creator's supervisor, never another person's, and a group added with none carries none. The
// receiver checks each against what the service declares, asks the service to start a conversation where one is
// chosen, in the signed-in person's own account as the contacts were listed in, and its refusals are said in the
// pack's words.
export default defineEventHandler(async (event): Promise<RoomAdded> => {
  const body = await readBody<{ provider?: unknown; roomId?: unknown; contactId?: unknown; contactIds?: unknown; title?: unknown; supervisor?: unknown; accounts?: unknown; units?: unknown; supervisors?: unknown; ownSession?: unknown; ownSessions?: unknown }>(event);

  if (body?.provider === undefined || body.provider === null) return await openedRoom(event, body ?? {});

  const signed = await requireAdministrator(event);
  const title = typeof body?.title === "string" && body.title.trim() !== "" ? body.title.trim() : null;
  const refused = (): never => {
    throw fail(400, wording("room.error.room_add_refused"));
  };

  if (typeof body?.provider !== "string") refused();

  const provider = body.provider as string;
  const chosen = [body.roomId, body.contactId, body.contactIds].filter((one) => one !== undefined && one !== null).length;

  if (chosen !== 1) refused();

  const groupContacts = Array.isArray(body.contactIds) && body.contactIds.length > 0 && body.contactIds.every(isId) && title !== null ? body.contactIds : null;
  const supervisor = typeof body.supervisor === "string" && body.supervisor.trim() !== "" ? body.supervisor.trim() : null;

  // Only a group started here names a supervisor, and only its creator's own; nothing is asked of the receiver
  // before that stands.
  if (supervisor !== null && (groupContacts === null || !(await supervisorOwnedBy(supervisor, signed.id)))) {
    throw fail(400, wording("room.error.room_add_supervisor"));
  }

  // A room is read, and a start goes out, in the account it was listed in: the signed-in person's own where the model
  // gives them a user, else the service's own, which is the owner's too. Every add names the signed-in person who adds
  // it in `Owner-Key`, so the receiver writes them its owner.
  const adder = { headers: ownerHeaders(signed) };
  let room;

  if (isId(body.roomId)) {
    room = await receiverCall(receiver().POST("/rooms", { body: { provider, roomId: body.roomId, title, ...(await chatAccountOf(signed)) }, ...adder }));
  } else if (isId(body.contactId)) {
    room = await receiverCall(receiver().POST("/rooms", { body: { provider, contactId: body.contactId, ...(await chatAccountOf(signed)), ...(title === null ? {} : { title }) }, ...adder }));
  } else if (groupContacts !== null) {
    room = await receiverCall(receiver().POST("/rooms", { body: { provider, contactIds: groupContacts, title, ...(await chatAccountOf(signed)) }, ...adder }));
  } else {
    return refused();
  }

  // The group stands before it can be named, so its supervisor is written on it as it comes; a group with none is
  // left naming none, which the default answerer answers.
  if (supervisor !== null) {
    // Before the name, so the supervisor's first words in the group already run in that session.
    if (body.ownSession === true) await writeOwnSession(signed, room.id, supervisor, true);

    await receiverCall(
      receiver().PUT("/rooms/{roomId}/supervisors", { params: { path: { roomId: room.id } }, body: { supervisors: [supervisor], ...acting(signed) } }),
      { codes: SUPERVISOR_CODES }
    );
  }

  // The receiver lets the account that adds a room in as a member, so a room it had left is no longer left; the rooms
  // everyone else reads are read again before the sidebar asks for them.
  if (signed.id !== null) await roomReachSettled({ account: signed.id, room: room.id, left: false });

  roomReachChanged({ account: null, room: room.id, left: false });

  return { chatId: room.id, title: room.title };
});
