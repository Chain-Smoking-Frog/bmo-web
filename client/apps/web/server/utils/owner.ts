import { receiver, receiverCall, receiverRoute } from "./receiver";

// An account's own private room, found as anyone's is (the receiver's `docs/api.md`, 「The owner」,
// `GET /accounts/{account}/private-room`): no room is the owner's or the administrator's by a mark of its own. Null for
// no account, for an account with no private room yet, and where the receiver is not reached.
export async function ownRoom(account: number | null): Promise<number | null> {
  if (account === null) return null;

  try {
    const held = await receiverRoute<{ room?: unknown } | null>(`/accounts/${String(account)}/private-room`);

    return typeof held?.room === "number" && Number.isSafeInteger(held.room) ? held.room : null;
  } catch {
    return null;
  }
}

// The supervisor the receiver's default answerer setting names, the one that answers every room naming none (the
// receiver's `docs/api.md`, 「Supervisors」); null where the receiver is not reached or names none.
export async function defaultAnswerer(): Promise<string | null> {
  try {
    const held = await receiverCall(receiver().GET("/default-answerer"));

    return held.supervisor === "" ? null : held.supervisor;
  } catch {
    return null;
  }
}
