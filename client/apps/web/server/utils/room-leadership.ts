import { receiver, receiverCall } from "./receiver";

// Who leads a room, as the receiver reads its leaders (the receiver's `docs/receiver.md`, 「Who governs a room」): the
// accounts owning a supervisor that answers it, and the organisation units its answer names. An organisation holds no
// supervisor (docs/accounts.md, 「Whose BMO a supervisor is」), so the agency is never asked for a unit. Who governs a
// room is judged by it, so the console judges the rooms the receiver's own checks judge.

/** A room's leading accounts and units. */
export interface RoomLeadership {
  accounts: readonly number[];
  units: readonly number[];
}

function unitsIn(value: unknown): number[] {
  return Array.isArray(value) ? value.filter((one): one is number => typeof one === "number" && Number.isSafeInteger(one)) : [];
}

/** A room's leadership, or null where its leaders cannot be read. */
export async function roomLeadership(roomId: number): Promise<RoomLeadership | null> {
  let answer: { leaders: number[]; units?: unknown };

  try {
    answer = await receiverCall(receiver().GET("/rooms/{roomId}/leaders", { params: { path: { roomId } } }));
  } catch {
    return null;
  }

  return { accounts: answer.leaders, units: unitsIn(answer.units) };
}
