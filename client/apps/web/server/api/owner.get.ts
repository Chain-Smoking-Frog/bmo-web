import { userOf } from "../utils/account-service";
import { recordIdentity } from "../utils/console-rooms";
import { moveAdministratorKey } from "../utils/owner-key";
import { privateRoomsOf } from "../utils/room-privacy";
import { sectionAccessOf } from "../utils/section-access";
import { mayWrite } from "#shared/sections";

import type { OwnerChat } from "#shared/types";

// Whose chat is the owner's own, as the receiver names it (the receiver's `docs/boundary-api.md`, `GET /owner`), and of
// the one signed in: the sender their console words stand under, the owner's own sender for his account and their
// identity on the record road for anyone else; the senders whose
// messages are their own (docs/web.md, 「Which messages stand on the right」), every identity linked to their account;
// whether they are the administrator, whether their account is the deployment's own, whether they answer the job
// questions that name no account, which writing the live section gives, and the room their questions' card stands in:
// the owner's private chat for one who answers those, their own account's private room for any other, who answers
// the questions put to their account alone. A receiver or an account service that is not reached names none.
export default defineEventHandler(async (event): Promise<OwnerChat> => {
  const signed = await signedInUser(event);
  const account = signed.id;
  const key = account === null ? null : String(account);
  const [chatId, senderId, user, deployment, questions, ownRooms] = await Promise.all([
    ownerChat(),
    account === null ? Promise.resolve(null) : recordIdentity(account).catch(() => null),
    account === null ? Promise.resolve(null) : userOf(account).catch(() => null),
    key === null ? Promise.resolve(false) : moveAdministratorKey().then((held) => held === key, () => false),
    signed.administrator || key === null ? Promise.resolve(signed.administrator) : sectionAccessOf(key, { key, role: "member" }).then((access) => mayWrite(access, "live"), () => false),
    account === null ? Promise.resolve([]) : privateRoomsOf(account).catch(() => [])
  ]);
  const questionRoom = questions ? chatId : (ownRooms[0] ?? null);
  const senders = [...new Set([...(user?.senders ?? []).map(Number), ...(senderId === null ? [] : [senderId])])];
  const name = user === null || user === undefined ? null : user.fullName?.trim() || user.name;

  return { chatId, senderId, senders, administrator: signed.administrator, deployment, questions, questionRoom, name };
});
