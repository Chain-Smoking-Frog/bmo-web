import { describe, expect, test } from "bun:test";

import { reservedOf } from "../../../apps/web/app/domain/agent-state";

// How the roles tab reads the slots a reservation keeps of each role.

describe("a role's reservations", () => {
  test("are the slots its reservation keeps, none where it keeps none", () => {
    expect(reservedOf([{ role: "worker", reserved: 2 }], "worker")).toBe(2);
    expect(reservedOf([{ role: "worker", reserved: 2 }], "search")).toBe(0);
  });
});
