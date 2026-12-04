import { describe, expect, test } from "bun:test";

import { confirmedName, sameName } from "../../apps/web/shared/removal";

// The name a permanent delete is confirmed by, as the dialog and the route both compare it (docs/web.md, the
// organisation screen's permanent delete).
describe("a permanent delete's typed name", () => {
  const composed = "Caf\u00e9 team";
  const decomposed = "Cafe\u0301 team";

  test("is the shown name whatever spaces stand around it and however its letters are composed", () => {
    expect(sameName(composed, composed)).toBe(true);
    expect(sameName(`  ${composed}\t`, composed)).toBe(true);
    expect(sameName(decomposed, composed)).toBe(true);
    expect(sameName(` ${composed} `, ` ${decomposed}`)).toBe(true);
  });

  test("is another name where a letter or a space inside it differs", () => {
    expect(sameName("Cafe team", composed)).toBe(false);
    expect(sameName("Caf\u00e9  team", composed)).toBe(false);
    expect(sameName("caf\u00e9 team", composed)).toBe(false);
  });

  test("counts spaces alone as nothing typed", () => {
    expect(confirmedName("   ")).toBe("");
  });
});
