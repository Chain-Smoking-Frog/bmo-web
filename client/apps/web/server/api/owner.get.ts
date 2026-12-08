import { userOf } from "../utils/account-service";
import { recordIdentity } from "../utils/console-rooms";
import { privateRoomsOf } from "../utils/room-privacy";
import { sectionAccessOf } from "../utils/section-access";
import { mayWrite } from "#shared/sections";

import type { OwnerChat } from "#shared/types";

// Of the one signed in: their own private room, found as anyone's is (the receiver's `docs/api.md`, 「The owner」,
// `GET /accounts/{account}/private-room`); the sender their console words stand under, their identity on the record
// road; the senders whose messages are their own (docs/web.md, 「Which messages stand on the right」), every identity
// linked to their account; whether they are the administrator, whether they answer the job questions that name no
// account, which writing the live section gives, and the room their questions' card stands in: their own private room,
// else the first room kept private to their account. A receiver or an account service that is not reached names none.
export default defineEventHandler(async (event): Promise<OwnerChat> => {
  const signed = await signedInUser(event);
  const account = signed.id;
  const key = account === null ? null : String(account);
  const [chatId, senderId, user, questions, ownRooms] = await Promise.all([
    ownRoom(account),
    account === null ? Promise.resolve(null) : recordIdentity(account).catch(() => null),
    account === null ? Promise.resolve(null) : userOf(account).catch(() => null),
    signed.administrator || key === null ? Promise.resolve(signed.administrator) : sectionAccessOf(key, { key }).then((access) => mayWrite(access, "live"), () => false),
    account === null ? Promise.resolve([]) : privateRoomsOf(account).catch(() => [])
  ]);
  const questionRoom = chatId ?? ownRooms[0] ?? null;
  const senders = [...new Set([...(user?.senders ?? []).map(Number), ...(senderId === null ? [] : [senderId])])];
  const name = user === null || user === undefined ? null : user.fullName?.trim() || user.name;

  return { chatId, senderId, senders, administrator: signed.administrator, questions, questionRoom, name };
});
