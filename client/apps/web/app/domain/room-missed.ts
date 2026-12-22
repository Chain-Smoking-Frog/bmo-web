import type { RoomAdded, RoomOpenMiss } from "#shared/types";
import type { Translate } from "bmo-ui/shared/wording";
import type { useIsland } from "bmo-ui/app/domain/island";

// The people a room could not let in, one line for each reason with everyone it kept out, so the few lines the notice
// shows name them all.
function missedLines(t: Translate, missed: readonly RoomOpenMiss[]): string {
  const byReason = Map.groupBy(missed, (one) => one.reason);

  return [...byReason].map(([reason, people]) => t("room.message.room_open_missed_one", { names: people.map((one) => one.name).join(", "), reason })).join("\n");
}

// A room that stands though not everyone could be let in names them with why, in a notice that stays until it is read
// (docs/web.md, the room screen's section on opening a room and letting people in).
export function sayMissed(island: ReturnType<typeof useIsland>, t: Translate, room: RoomAdded): void {
  if (room.missed === undefined || room.missed.length === 0) return;

  island.say({
    key: `room-open-missed:${room.chatId}`,
    tone: "warning",
    title: t("room.message.room_open_missed", { count: room.missed.length }),
    description: missedLines(t, room.missed),
    duration: null
  });
}
