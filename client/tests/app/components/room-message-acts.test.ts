import { describe, expect, test } from "bun:test";

import { mineReaction, REACTION_EMOJIS } from "../../../apps/web/app/domain/message-acts";

// The reader's own acts on a room's messages.

describe("the reader's reaction", () => {
  test("is found by the emoji one of their own senders put on the message", () => {
    const reactions = [
      { emoji: "👍", count: 1, mine: false, who: ["person-b"], faces: [] },
      { emoji: "🎉", count: 2, mine: true, who: ["person-a", "agent-a"], faces: [] }
    ];

    expect(mineReaction({ reactions })).toBe("🎉");
    expect(mineReaction({ reactions: reactions.slice(0, 1) })).toBeNull();
    expect(mineReaction({})).toBeNull();
    expect(REACTION_EMOJIS).toContain("🎉");
  });
});
