import { describe, expect, test } from "bun:test";

import { roadName } from "../../apps/web/shared/roads";
import { wordingIn } from "../../apps/web/shared/wording";

// What the console calls a chat road (docs/web.md, 「A chat road's name」): its own roads in the pack's words, a chat
// service's in the name it states, and a road nothing states by the pack's word for a messenger with its key.

describe("a chat road's name", () => {
  test("is the pack's for the record, the attached service's for its road, and else a messenger with its key", () => {
    const say = wordingIn("ko");

    expect(roadName(say, "record", { record: "other" })).toBe(say("room.label.road_record"));
    expect(roadName(say, "road-z", { "road-z": "Zed" })).toBe("Zed");
    expect(roadName(say, "toString")).toBe(say("room.label.road_other", { key: "toString" }));
  });
});
