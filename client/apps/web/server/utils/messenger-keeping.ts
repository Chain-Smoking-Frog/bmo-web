import type { H3Event } from "h3";

import { wording } from "#shared/wording";

import { messengersOf } from "./account-service";
import { callerOf } from "./organization";
import { chatRoadName, receiver, receiverCall } from "./receiver";

import type { SignedIn } from "./accounts";

// The keeping of the rooms a reader's own messenger accounts read that stand on no room list (docs/web.md,
// 「Settings」, the messengers section; the receiver's `docs/receiver.md`, 「Keeping a room never added」): every
// reader with a user of the account service sets their own, the administrator as anyone, on the chat services they
// set a messenger account on, and a room's own choice only on a room their account there lists.

/** The chat services the person set a messenger account on that read rooms, read as the messengers section reads
 * their accounts; a node service, which reads none, stands out of it. */
export async function ownServices(id: number, signed: SignedIn): Promise<Set<string>> {
  const read = await messengersOf(id, callerOf(signed));

  return new Set(read.items.filter((item) => item.offered && item.account !== null && item.readsRooms !== false).map((item) => item.service));
}

/** The reader's account-service user, refused where the login has none or they set no messenger account on the
 * service named. */
export async function keepingOn(event: H3Event, service: string): Promise<number> {
  const signed = await signedInUser(event);

  if (signed.id === null) throw fail(403, wording("messengers.error.no_user"));
  if (!(await ownServices(signed.id, signed)).has(service)) throw fail(403, wording("messengers.error.no_account", { service: chatRoadName(service) }));

  return signed.id;
}

/** Whether the person's own messenger account on the service lists the room, read page by page until it is found. */
export async function accountListsRoom(service: string, account: number, roomId: number): Promise<boolean> {
  let after: number | undefined;

  for (;;) {
    const page = await receiverCall(
      receiver().GET("/providers/{key}/rooms", { params: { path: { key: service }, query: { accountId: account, ...(after === undefined ? {} : { after }) } } })
    );

    if (page.items.some((room) => room.id === roomId)) return true;

    const last = page.items.at(-1);

    if (!page.more || last === undefined) return false;
    after = last.id;
  }
}
