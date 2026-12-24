import { describe, expect, test } from "bun:test";

import { droppedRooms, holds, KEPT_ROOMS } from "../../../apps/web/app/domain/room-kept";

import type { KeptStamp } from "../../../apps/web/app/domain/room-kept";

const stamp = (key: string, over: Partial<KeptStamp> = {}): KeptStamp => ({ key, login: "user:1", build: "build-b", savedAt: 1, ...over });

describe("the rooms' saved copies", () => {
  test("shows no copy of another login or another build, and lets both go", () => {
    const stamps = [stamp("mine"), stamp("theirs", { login: "user:2" }), stamp("old", { build: "build-a" })];

    expect(stamps.filter((one) => holds(one, "user:1", "build-b")).map((one) => one.key)).toEqual(["mine"]);
    expect(droppedRooms(stamps, "user:1", "build-b")).toEqual(["theirs", "old"]);
  });

  test("keeps nothing with nobody signed in", () => {
    expect(droppedRooms([stamp("mine"), stamp("theirs", { login: "user:2" })], null, "build-b")).toEqual(["mine", "theirs"]);
  });

  test("lets the rooms saved longest ago go past the number kept", () => {
    const stamps = Array.from({ length: KEPT_ROOMS + 2 }, (_, at) => stamp(`room-${at}`, { savedAt: at }));

    expect(droppedRooms(stamps, "user:1", "build-b")).toEqual(["room-0", "room-1"]);
  });
});
