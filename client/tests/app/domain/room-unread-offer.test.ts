import { expect, test } from "bun:test";
import { effectScope, nextTick, ref } from "vue";

import { roomUnreadCounts } from "../../../apps/web/app/domain/room-unread-offer";

// The room unread counts a screen a unit brings draws (docs/web.md, 「Sidebar」): read as the asked rooms change and
// again on their news, and no longer asked once the screen that asked has gone.

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the asked rooms are read as they change, a read room clears, and a screen gone asks for nothing", async () => {
  const answers: Record<string, number> = { "-41": 3, "-42": 1 };
  const reads: string[] = [];
  const store = roomUnreadCounts(async (ids) => {
    reads.push(ids.join(","));

    return Object.fromEntries(ids.flatMap((id) => (id in answers ? [[id, answers[id]!]] : [])));
  });
  const rooms = ref<(number | string)[]>([-41]);
  const scope = effectScope();
  const counts = scope.run(() => store.counts(() => rooms.value))!;

  await settled();
  expect(counts["-41"]).toBe(3);

  rooms.value = [-41, "-42"];
  await nextTick();
  await settled();
  expect({ ...counts }).toEqual({ "-41": 3, "-42": 1 });
  expect(store.holds(-42)).toBe(true);
  expect(store.holds(-7)).toBe(false);

  delete answers["-41"];
  await store.refresh();
  expect(counts["-41"]).toBe(0);

  scope.stop();
  await store.refresh();
  expect(reads).toEqual(["-41", "-41,-42", "-41,-42"]);
  expect(store.holds(-41)).toBe(false);
});
