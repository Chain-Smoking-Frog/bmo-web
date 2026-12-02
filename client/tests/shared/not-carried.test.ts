import { describe, expect, test } from "bun:test";

import { carryReason, undeliveredTitle } from "../../apps/web/shared/not-carried";
import { wording } from "../../apps/web/shared/wording";

// Why a chat service did not take a message or an act on one, in the pack's words (docs/web.md, the room screen's section on
// a message being sent).
describe("why a chat service did not take it", () => {
  test("is read off the way it did not go, then off the refusal's code, and any other refusal is one sentence", () => {
    const why = (reason: string, code: string | null = null) => carryReason(wording, { provider: "telegram", reason, code });

    expect(why("no-voice")).toBe(wording("room.error.carry_no_account"));
    expect(why("refused", "unchangeable")).toBe(wording("room.error.carry_unchangeable"));
    expect(why("refused", "platform")).toBe(wording("room.error.carry_refused"));
    expect(why("refused", "constructor")).toBe(wording("room.error.carry_refused"));
  });

  test("stands under the service's name, or under none where no service carries the room", () => {
    expect(undeliveredTitle(wording, { provider: "kakao", reason: "refused" })).toBe(wording("room.status.undelivered", { name: wording("room.label.road_kakao") }));
    expect(undeliveredTitle(wording, { provider: "", reason: "no-road" })).toBe(wording("room.status.undelivered_any"));
  });
});
