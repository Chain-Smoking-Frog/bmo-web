import { wording } from "#shared/wording";

import { letSeveralIntoRoom, letUnitIntoRoom, openRecordRoom, recordNameOf } from "./console-rooms";
import { requireEntry } from "./room-entry";
import { roomReachChanged, roomReachSettled } from "./room-reach";

import type { SignedIn } from "./accounts";
import type { RoomAdded, RoomOpenMiss } from "#shared/types";

// The people chosen as a console room is opened, let in once it stands (docs/web.md, the room screen's section on
// opening a room and letting people in). Unlike letting people into a standing room, where one refusal refuses the whole, the room already
// stands here, so each person is asked of on their own: those the account service lets in go in, and every one
// refused, or whose letting in the receiver did not take, is named with the pack's reason, so nothing ends half made in
// silence. An organisation whose people all pass is let in by its name, as a standing room lets it in; one with anyone
// refused lets in the rest as people.

/** The reason a failure carries, in the pack's words where it was said in them. */
function reasonOf(error: unknown): string {
  const said = (error as { message?: unknown; statusMessage?: unknown } | null) ?? null;
  const reason = typeof said?.message === "string" && said.message !== "" ? said.message : said?.statusMessage;

  return typeof reason === "string" && reason !== "" ? reason : wording("members.error.entry_failed");
}

/** Each account of `accounts` the opener may let into `room`, and the reason for each one refused. */
async function entries(signed: SignedIn, room: number, accounts: readonly string[]): Promise<{ allowed: string[]; refused: Map<string, string> }> {
  const verdicts = await Promise.all(
    accounts.map(async (account) => {
      try {
        await requireEntry(signed, room, account, "let-in");

        return [account, null] as const;
      } catch (error) {
        return [account, reasonOf(error)] as const;
      }
    })
  );

  return {
    allowed: verdicts.filter(([, reason]) => reason === null).map(([account]) => account),
    refused: new Map(verdicts.flatMap(([account, reason]) => (reason === null ? [] : [[account, reason] as const])))
  };
}

/** The people chosen let into a room just opened by `signed`, the opener already its member; the ones that could not be
 * let in, by name with the reason. */
export async function letChosenIn(
  signed: SignedIn,
  room: number,
  accounts: readonly string[],
  units: readonly { id: number; people: readonly string[] }[]
): Promise<RoomOpenMiss[]> {
  const by = String(signed.id);
  const standing = new Set([by]);
  const fresh = (people: readonly string[]): string[] => [...new Set(people)].filter((account) => !standing.has(account));
  const throughUnits = new Set(units.flatMap((unit) => fresh(unit.people)));
  const alone = fresh(accounts).filter((account) => !throughUnits.has(account));
  const { allowed, refused } = await entries(signed, room, [...throughUnits, ...alone]);
  const passed = new Set(allowed);
  const missed = new Map(refused);
  const letIn: string[] = [];
  const several: string[] = alone.filter((account) => passed.has(account));

  for (const unit of units) {
    const people = fresh(unit.people);

    if (people.length === 0) continue;
    if (people.every((account) => passed.has(account))) {
      try {
        letIn.push(...(await letUnitIntoRoom(room, unit.id, by)));
      } catch (error) {
        for (const account of people) missed.set(account, reasonOf(error));
      }
    } else {
      several.push(...people.filter((account) => passed.has(account)));
    }
  }

  const rest = [...new Set(several)].filter((account) => !letIn.includes(account));

  if (rest.length > 0) {
    try {
      letIn.push(...(await letSeveralIntoRoom(room, rest, by)));
    } catch (error) {
      for (const account of rest) missed.set(account, reasonOf(error));
    }
  }

  for (const account of letIn) await roomReachSettled({ account: Number(account), room, left: false });

  return await Promise.all(
    [...missed].map(async ([account, reason]) => ({ name: (await recordNameOf(Number(account)).catch(() => null)) ?? account, reason }))
  );
}

/** A console room opened by `signed`, titled and answered as given, the people and organisations chosen let in once it
 * stands; the answer names each who could not be let in. `ownSessions` are those of the supervisors that keep a
 * session of their own for the room. */
export async function openedWith(
  signed: SignedIn,
  title: string,
  supervisors: readonly string[],
  accounts: readonly string[],
  units: readonly { id: number; people: readonly string[] }[],
  ownSessions: readonly string[] = []
): Promise<RoomAdded> {
  const room = await openRecordRoom(title, supervisors, String(signed.id), ownSessions);

  roomReachChanged({ account: signed.id, room: room.id, left: false });

  const missed = await letChosenIn(signed, room.id, accounts, units);

  return { chatId: room.id, title: room.title ?? title, ...(missed.length > 0 ? { missed } : {}) };
}
