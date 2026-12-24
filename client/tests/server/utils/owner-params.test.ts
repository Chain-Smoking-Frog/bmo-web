import { describe, expect, test } from "bun:test";

import { ownerParamsOf } from "../../../apps/web/server/utils/axes";

// The owner parameters a route's query may name (the agency's `docs/api.md`, 「Who a caller acts for」), read for
// shape alone: what does not read as a whole number or the literal ask for the subtree answers as none named, so a
// stray query never narrows a list — and never widens one the reader's own reach already holds.

describe("the owner parameters of a route query", () => {
  test("name none where the query names neither an account nor a unit", () => {
    const cases: [Parameters<typeof ownerParamsOf>[0], ReturnType<typeof ownerParamsOf>][] = [
      [{}, undefined],
      [{ tab: "roles" }, undefined],
      [{ ownerAccount: "soon", unit: "0" }, undefined],
      [{ ownerAccount: "7" }, { ownerAccount: 7 }],
      [{ ownerAccount: "-5" }, undefined],
      [{ ownerAccount: "zero" }, undefined],
      [{ ownerAccount: "7.5" }, undefined],
      [{ ownerAccount: 7 }, undefined],
      [{ unit: "3" }, { unit: 3 }],
      [{ unit: "3", unitSubtree: "true" }, { unit: 3, unitSubtree: true }],
      [{ unit: "3", unitSubtree: true }, { unit: 3, unitSubtree: true }],
      [{ unit: "3", unitSubtree: "yes" }, { unit: 3 }],
      [{ unit: "3", unitSubtree: "true", ownerAccount: "7" }, { ownerAccount: 7, unit: 3, unitSubtree: true }],
      [{ platform: "true" }, { platform: true }],
      [{ platform: "yes" }, undefined],
      [{ platform: "true", ownerAccount: "7" }, { ownerAccount: 7 }],
      [{ platform: "true", unit: "3" }, { unit: 3 }],
      [{ ownerAccount: "7", unitSubtree: "true" }, { ownerAccount: 7 }]
    ];

    for (const [query, owner] of cases) expect(ownerParamsOf(query)).toEqual(owner);
  });
});
