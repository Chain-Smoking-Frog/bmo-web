import { signedInUser } from "../../../../utils/accounts";
import { letSeveralIntoRoom, letUnitIntoRoom, roomAccounts } from "../../../../utils/console-rooms";
import { fail } from "../../../../utils/fail";
import { requireConsoleRoom, requireEntry } from "../../../../utils/room-entry";
import { requireWritableRoom, roomReachSettled } from "../../../../utils/room-reach";
import { unitsPeople } from "../../../../utils/room-units";

import { wording } from "#shared/wording";

// People let into the room by the signed-in login at once (docs/web.md, the room screen's section on opening a room
// and letting people in): the accounts chosen, and the people of each organisation chosen, those already members
// passed over. The account service says who may let whom in, and one refused refuses the whole before the receiver is
// told anything; the receiver keeps the members and writes one line for each organisation and one for the people
// chosen beside them. Membership is each person's call right there (docs/accounts.md, 「A room's callers」), and each
// person's open tabs are told their rooms changed and hear the room from then on.
export default defineEventHandler(async (event): Promise<void> => {
  const signed = await signedInUser(event);
  const room = requireChatId(event);

  await requireWritableRoom(event, room);

  const body = await readBody<{ accounts?: unknown; units?: unknown } | null>(event);
  const accounts = listOf(body?.accounts, (one): one is string => typeof one === "string" && /^\d+$/.test(one));
  const units = listOf(body?.units, (one): one is number => typeof one === "number" && Number.isSafeInteger(one));

  if (accounts === null || units === null || accounts.length + units.length === 0) throw fail(400, wording("members.error.entry_failed"));

  const organisations = await unitsPeople(signed, [...new Set(units)]);

  if (organisations === null) throw fail(403, wording("members.error.entry_forbidden"));

  const standing = new Set((await roomAccounts(room)).map((member) => member.account));
  const fresh = (people: readonly string[]): string[] => [...new Set(people)].filter((account) => !standing.has(account));
  const throughUnits = new Set(organisations.flatMap((unit) => unit.people));
  const alone = fresh(accounts).filter((account) => !throughUnits.has(account));

  await requireConsoleRoom(room);
  await Promise.all(fresh([...alone, ...throughUnits]).map((account) => requireEntry(signed, room, account, "let-in")));

  const by = String(signed.id);
  const letIn: string[] = [];

  for (const unit of organisations) {
    if (fresh(unit.people).length > 0) letIn.push(...(await letUnitIntoRoom(room, unit.id, by)));
  }
  if (alone.length > 0) letIn.push(...(await letSeveralIntoRoom(room, alone, by)));

  for (const account of letIn) await roomReachSettled({ account: Number(account), room, left: false });
  setResponseStatus(event, 204);
});

// A list whose every member reads as the kind asked; none where it is not a list or holds anything else. An absent
// list is empty.
function listOf<T>(value: unknown, reads: (one: unknown) => one is T): T[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(reads)) return null;

  return value;
}
