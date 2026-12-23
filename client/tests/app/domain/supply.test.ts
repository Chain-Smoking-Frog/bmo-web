import { describe, expect, test } from "bun:test";

import { ownerText, roadOwner, sourceRows } from "../../../apps/web/app/domain/supply";

import { globalsRestoredAfter } from "../../support/globals";

import type { GatewayMember, SupplySourceState } from "../../../apps/web/shared/supply";

// Supply as the console's screens read it (docs/web.md, 「System and organisation」, the supply tab at the reader's own
// node, and the providers and credits groups): how the reader's sources stand, and whose a road or an account is.

// The host's zone a plan's days are read in, as the app's settings carry it.
globalsRestoredAfter(["useAppConfig"]);
Object.assign(globalThis, { useAppConfig: () => ({ bmoUi: { zone: "Asia/Seoul", locale: "ko-KR", dateLocale: "ko" } }) });

const t = (key: string, values?: Record<string, unknown>) => `${key}${values ? JSON.stringify(values) : ""}`;

function source(name: SupplySourceState["source"], standing: Partial<SupplySourceState> = {}): SupplySourceState {
  return { source: name, allowed: true, ...standing };
}

describe("the reader's sources", () => {
  test("stand the open ones in the order a run walks them, then the ones a layer closed with its reason", () => {
    const me = {
      order: ["personal", "stop"] as SupplySourceState["source"][],
      sources: [source("personal"), source("organisation", { allowed: false, reason: "blocked-by-organisation" }), source("stop")]
    };

    expect(sourceRows(me)).toEqual([
      { source: "personal", open: true, reason: null },
      { source: "organisation", open: false, reason: "blocked-by-organisation" }
    ]);
  });

  test("leave out the organisation's supply where the platform offers it to the reader's company nowhere", () => {
    const me = {
      order: ["personal", "stop"] as SupplySourceState["source"][],
      sources: [source("personal"), source("organisation", { allowed: false, reason: "blocked-by-administrator" }), source("stop")]
    };

    expect(sourceRows(me).map((row) => row.source)).toEqual(["personal"]);
  });

  test("stand the organisation's supply after the reader's own where both are open, and theirs closed below it", () => {
    const me = {
      order: ["organisation", "stop"] as SupplySourceState["source"][],
      sources: [source("personal", { allowed: false, reason: "blocked-by-administrator" }), source("organisation"), source("stop")]
    };

    expect(sourceRows(me)).toEqual([
      { source: "organisation", open: true, reason: null },
      { source: "personal", open: false, reason: "blocked-by-administrator" }
    ]);
  });
});

describe("whose supply is", () => {
  const member = (name: string, road: string | null, account: string | null, unit: string | null = null): GatewayMember =>
    ({ name, road, label: name, provider: "openai", account, unit, unitLabel: null });

  test("names the one owner every member of a road belongs to, and nobody for a road of the platform's, mixed or empty", () => {
    const members = [member("a", "deepseek", "7"), member("b", "deepseek", "7"), member("c", "openrouter", "7"), member("d", "openrouter", null), member("e", "codex", "7"), member("f", "codex", "8"), member("g", null, "7"), member("h", "company", null, "4"), member("i", "company", null, "4")];

    expect(roadOwner(members, "deepseek")).toEqual({ kind: "account", id: "7", name: null });
    expect(roadOwner(members, "company")).toEqual({ kind: "unit", id: "4", name: null });
    expect(roadOwner(members, "openrouter")).toBeNull();
    expect(roadOwner(members, "codex")).toBeNull();
    expect(roadOwner(members, "claude")).toBeNull();
  });

  test("says the platform's as shared, and a person's by the name their account goes by", () => {
    const names = new Map([["7", "Tester"]]);

    expect(ownerText(t, null, names)).toBe("supply.label.owner_none");
    expect(ownerText(t, undefined, names)).toBe("supply.label.owner_none");
    expect(ownerText(t, "7", names)).toBe('supply.label.owner_personal{"name":"Tester"}');
    // The agency writes an account's owner as a number.
    expect(ownerText(t, 7, names)).toBe('supply.label.owner_personal{"name":"Tester"}');
    expect(ownerText(t, "8", names)).toBe('supply.label.owner_personal{"name":"hardware.label.unknown_account{\\"id\\":\\"8\\"}"}');
  });
});
