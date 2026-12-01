import { receiver, receiverCall } from "./receiver";
import { agency, agencyCall } from "./agency";
import { supervisorOwner } from "./agent-ownership";

// Who leads a room, as the receiver reads its leaders (the receiver's `docs/receiver.md`, 「Who governs a room」): the
// accounts owning a supervisor that answers it, and the organisation units leading it, those the receiver's answer
// names where it names units, else the units the agency files the room's supervisors under. The administrator's
// reach and the room screen's governance both judge a room by it, so both judge the rooms the receiver's own checks
// judge.

/** A room's leading accounts and units; `unitsKnown` false where the room names a supervisor the agency could not say
 * the unit of, so the room counts as led by a unit no one is known to head. */
export interface RoomLeadership {
  accounts: readonly number[];
  units: readonly number[];
  unitsKnown: boolean;
}

/** The units the agency files each supervisor under, of those it files under a unit and no account; null where the
 * agency cannot say. */
export type SupervisorUnits = ReadonlyMap<string, number> | null;

export async function supervisorUnits(): Promise<SupervisorUnits> {
  try {
    const { items } = await agencyCall(agency().GET("/supervisors"));

    return new Map(
      items.flatMap((one) => {
        const owner = supervisorOwner(one);

        return owner !== null && owner.of === "unit" ? [[one.name, owner.id] as const] : [];
      })
    );
  } catch {
    return null;
  }
}

function unitsIn(value: unknown): number[] | null {
  return Array.isArray(value) ? value.filter((one): one is number => typeof one === "number" && Number.isSafeInteger(one)) : null;
}

/** A room's leadership, or null where its leaders cannot be read. `supervisors` are the ones the room names, and
 * `units` the agency's filing, asked only where the receiver's answer names no units and the room names a supervisor. */
export async function roomLeadership(roomId: number, supervisors: () => Promise<readonly string[]>, units: () => Promise<SupervisorUnits>): Promise<RoomLeadership | null> {
  let answer: { leaders: number[]; units?: unknown };

  try {
    answer = await receiverCall(receiver().GET("/rooms/{roomId}/leaders", { params: { path: { roomId } } }));
  } catch {
    return null;
  }

  const named = unitsIn(answer.units);

  if (named !== null) return { accounts: answer.leaders, units: named, unitsKnown: true };

  const names = await supervisors();

  if (names.length === 0) return { accounts: answer.leaders, units: [], unitsKnown: true };

  const filed = await units();

  if (filed === null) return { accounts: answer.leaders, units: [], unitsKnown: false };

  return { accounts: answer.leaders, units: [...new Set(names.flatMap((name) => filed.get(name) ?? []))], unitsKnown: true };
}

/** Whether no account and no organisation unit leads the room, so it is no one's and the platform's. */
export function ledByNoOne(leadership: RoomLeadership): boolean {
  return leadership.accounts.length === 0 && leadership.units.length === 0 && leadership.unitsKnown;
}
