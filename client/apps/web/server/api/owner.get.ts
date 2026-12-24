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
// else the first room kept private to their account. A receiver or an account service that does not answer fails the
// read.
export default defineEventHandler(async (event): Promise<OwnerChat> => {
  const signed = await signedInUser(event);
  const account = signed.id;
  const key = account === null ? null : String(account);
  const own = ownRoom(account);
  const [chatId, senderId, user, questions, questionRoom] = await Promise.all([
    own,
    account === null ? Promise.resolve(null) : recordIdentity(account),
    account === null ? Promise.resolve(null) : userOf(account),
    signed.administrator || key === null ? Promise.resolve(signed.administrator) : sectionAccessOf(key, { key }).then((access) => mayWrite(access, "live"), () => false),
    // The receiver's whole room list is slow, so it is read only for an account with no private room of its own.
    own.then(async (room) => (room !== null || account === null ? room : ((await privateRoomsOf(account))[0] ?? null)))
  ]);
  const senders = [...new Set([...(user?.senders ?? []).map(Number), ...(senderId === null ? [] : [senderId])])];
  const name = user === null || user === undefined ? null : user.fullName?.trim() || user.name;

  return { chatId, senderId, senders, administrator: signed.administrator, questions, questionRoom, name };
});
