import { describe, expect, test } from "bun:test";

import { nextTick, ref } from "vue";

import { useCarryHold } from "../../../apps/web/app/domain/carry-hold";

// What a sortable list draws from while one of its rows is carried (docs/web.md, 「Sidebar」).

describe("the rows under a carry", () => {
  test("stand as they were lifted whatever is read or removed, and as they are once the row is down", async () => {
    const rooms = ref([1, 2, 3]);
    const pins = ref([1]);
    const { value, hold } = useCarryHold(() => ({ rooms: rooms.value, pins: pins.value }));

    hold(true);
    rooms.value = [3, 2];
    pins.value = [];
    await nextTick();
    expect(value.value).toEqual({ rooms: [1, 2, 3], pins: [1] });

    hold(false);
    // The list answers its move here, right after it says the carry ended.
    expect(value.value).toEqual({ rooms: [1, 2, 3], pins: [1] });

    await nextTick();
    expect(value.value).toEqual({ rooms: [3, 2], pins: [] });
  });

  test("stand still for a row lifted before the last hold was let go", async () => {
    const rooms = ref([1, 2]);
    const { value, hold } = useCarryHold(() => rooms.value);

    hold(true);
    hold(false);
    hold(true);
    rooms.value = [2];
    await nextTick();
    expect(value.value).toEqual([1, 2]);

    hold(false);
    await nextTick();
    expect(value.value).toEqual([2]);
  });
});
