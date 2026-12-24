import { describe, expect, test } from "bun:test";

import { SCREENS } from "../../../apps/web/app/domain/screens";

// The document viewer's place in the console.

describe("the page", () => {
  test("is reached from the sidebar under the administrator services", () => {
    const viewer = SCREENS.find((screen) => screen.to === "/documents")!;

    expect(viewer.label).toBe("screens.label.documents");
    expect(viewer.section).toBe("administration");
  });
});
