import { describe, expect, test } from "bun:test";

import { machineText, systemMachineName } from "../../apps/web/shared/person-machine";
import { wording } from "../../apps/web/shared/wording";

// What a reader's machine is called (docs/web.md, 「Settings」, the machine section): the system names a person's PC by
// their account's mark, `u<account>`, and a later one with a mark of its own after it. That name is the system's code,
// so such a PC is My PC, numbered from the second, and a machine a person or an organisation named keeps its name.

describe("a reader's machine on a screen", () => {
  test("is My PC where the system named it, numbered from the second", () => {
    expect(machineText(wording, "u72", 1)).toBe(wording("machines.label.own_pc"));
    expect(machineText(wording, "u71-bcaa56eb", 2)).toBe(wording("machines.label.own_pc_numbered", { number: "2" }));
    expect(machineText(wording, " u9 ", 1)).toBe(wording("machines.label.own_pc"));
  });

  test("keeps a name a person or an organisation gave it", () => {
    expect(machineText(wording, "meeting-room-pc", 1)).toBe("meeting-room-pc");
    expect(machineText(wording, "office-u72", 1)).toBe("office-u72");
    expect(systemMachineName("u-72")).toBe(false);
    expect(systemMachineName("U72")).toBe(false);
    expect(systemMachineName("u72-bcaa56eb")).toBe(true);
  });
});
