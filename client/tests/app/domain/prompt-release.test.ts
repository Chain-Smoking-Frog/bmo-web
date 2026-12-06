import { describe, expect, test } from "bun:test";

import { offersPutBack, providerStanding, releaseStanding, releaseStandingKey } from "../../../apps/web/app/domain/prompt-release";

// Where a prompt the release gives stands against it, as the role and base-prompt screens mark it (the agency's
// docs/agent-roles.md and docs/base-prompts.md, 「The text follows the release」).

describe("a prompt's standing against the release", () => {
  test("follows where its row follows, whatever its text; a person's own text differs or does not", () => {
    expect(releaseStanding(true, false)).toBe("follows");
    expect(releaseStanding(true, true)).toBe("follows");
    expect(releaseStanding(false, true)).toBe("own-differs");
    expect(releaseStanding(false, false)).toBe("own");
  });

  test("offers the put-back only for a person's own text that differs from the release's", () => {
    expect(["follows", "own", "own-differs"].filter((one) => offersPutBack(one as "follows"))).toEqual(["own-differs"]);
  });

  test("names each standing by its own words in the pack", () => {
    expect(new Set((["follows", "own", "own-differs"] as const).map(releaseStandingKey)).size).toBe(3);
  });

  test("reads a provider's prompt off the role's two provider lists", () => {
    const role = { providerPromptsFollowing: ["claude-code"], providerPromptsDiffering: ["codex"] };

    expect(providerStanding(role, "claude-code")).toBe("follows");
    expect(providerStanding(role, "codex")).toBe("own-differs");
    expect(providerStanding(role, "deepseek")).toBe("own");
  });
});
