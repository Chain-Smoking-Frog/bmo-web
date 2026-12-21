import { wording } from "#shared/wording";

import { signedInUser } from "./accounts";
import { FEDERATION_CODES } from "./federation";
import { ownerHeaders } from "./owner-key";
import { receiver, receiverCall } from "./receiver";
import { requireWritableRoom } from "./room-reach";

import type { H3Event } from "h3";

// A person's own acts in a shared room, each handed to the receiver as the signed-in account's, which the room's rules
// judge there (the receiver's `docs/api.md`, 「Federation」).

type Client = ReturnType<typeof receiver>;

export interface SharedRoomAct {
  client: Client;
  roomId: number;
  by: number;
  headers: Record<string, string>;
}

/** Makes one act in the shared room the route names, answering nothing where the receiver took it. */
export async function actInSharedRoom(event: H3Event, act: (asked: SharedRoomAct) => Promise<{ error?: { code?: string; error?: string }; response: Response }>): Promise<null> {
  const signed = await signedInUser(event);
  const roomId = requireChatId(event);

  await requireWritableRoom(event, roomId);

  if (signed.id === null) throw fail(403, wording("room.error.no_account"));

  await receiverCall(act({ client: receiver(), roomId, by: signed.id, headers: ownerHeaders(signed) }), { passStatus: [403], codes: FEDERATION_CODES });

  return null;
}

/** The member or invite a route's path names. */
export function requireNamed(event: H3Event, name: "user" | "tokenId"): string {
  const value = getRouterParam(event, name, { decode: true }) ?? "";

  if (value === "") throw createError({ statusCode: 400, statusMessage: "Bad Request" });

  return value;
}
