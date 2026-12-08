import { describe, expect, test } from "bun:test";

import {
  NO_PLAN,
  accountKeyStatus,
  accountOwnerLine,
  applyChoices,
  loginStatus,
  ownerText,
  planChoice,
  planTermText,
  roadOwner,
  sourceRows,
  withExposure
} from "../../../apps/web/app/domain/supply";

import { globalsRestoredAfter } from "../../support/globals";

import type { ClaudeAccountView } from "../../../apps/web/shared/types";
import type { GatewayMember, SupplySourceState } from "../../../apps/web/shared/supply";

// Supply as the console's screens read it (docs/web.md, 「System and organisation」, the supply tab at the reader's own
// node and the plans tab, and the providers and credits groups): how the reader's sources stand, whose a road or an
// account is, and an organisation's plans.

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

    expect(ownerText(t, null, names)).toBe("supply.label.owner_shared");
    expect(ownerText(t, undefined, names)).toBe("supply.label.owner_shared");
    expect(ownerText(t, "7", names)).toBe('supply.label.owner_personal{"name":"Tester"}');
    // The agency writes an account's owner as a number.
    expect(ownerText(t, 7, names)).toBe('supply.label.owner_personal{"name":"Tester"}');
    expect(ownerText(t, "8", names)).toBe('supply.label.owner_personal{"name":"hardware.label.unknown_account{\\"id\\":\\"8\\"}"}');
  });

  test("says a platform account given to a unit by the unit's name, the bare word where none was read", () => {
    const names = new Map([["7", "Tester"]]);
    const unitName = (unit: number) => (unit === 12 ? "Company A › Team B" : null);

    expect(accountOwnerLine(t, { userId: null, unitId: 12 }, names, unitName)).toBe('supply.label.owner_unit_named{"name":"Company A › Team B"}');
    expect(accountOwnerLine(t, { userId: null, unitId: 13 }, names, unitName)).toBe("supply.label.owner_unit");
    expect(accountOwnerLine(t, { userId: null, unitId: null }, names, unitName)).toBe("supply.label.owner_shared");
    expect(accountOwnerLine(t, { userId: 7 }, names, unitName)).toBe('supply.label.owner_personal{"name":"Tester"}');
  });

  test("says a Claude account's key off, at a full window until it resets, else usable", () => {
    const key = { enabled: true, restUntil: null } as ClaudeAccountView;

    expect(accountKeyStatus(t, key, 100).label).toBe("supply.label.usable");
    expect(accountKeyStatus(t, { ...key, restUntil: 200 }, 100).label).toBe("supply.label.usage_exhausted");
    expect(accountKeyStatus(t, { ...key, restUntil: 50 }, 100).label).toBe("supply.label.usable");
    expect(accountKeyStatus(t, { ...key, enabled: false, restUntil: 200 }, 100).label).toBe("supply.label.login_off");
  });
});

describe("an organisation's plans", () => {
  test("choose the plan applied in the dialog, none where none is", () => {
    expect(planChoice({ plan: 3 })).toBe("3");
    expect(planChoice(null)).toBe(NO_PLAN);
  });

  test("list the plan applied among the dialog's choices, read off the answer, where it is shown no longer", () => {
    const shown = { id: 2, name: "shown", price: 10, scope: "organisation" as const, period: "month", includedCredits: 5, creditsUsable: true };
    const applied = { plan: 7, since: 0, periodEnd: 1, name: "retired", price: 20, scope: "organisation", period: "year", includedCredits: null, creditsUsable: false };

    expect(applyChoices({ exposed: [shown], applied }).map((one) => [one.id, one.name, one.period])).toEqual([
      [7, "retired", "year"],
      [2, "shown", "month"]
    ]);
    expect(applyChoices({ exposed: [shown], applied: { ...applied, plan: 2, name: "shown" } }).map((one) => one.id)).toEqual([2]);
    expect(applyChoices({ exposed: [shown], applied: null }).map((one) => one.id)).toEqual([2]);
  });

  test("write the plans shown with one switch thrown and the rest as they stand", () => {
    const catalogue = [
      { id: 1, exposed: true },
      { id: 2, exposed: false },
      { id: 3, exposed: true }
    ];

    expect(withExposure(catalogue, 2, true)).toEqual([1, 2, 3]);
    expect(withExposure(catalogue, 3, false)).toEqual([1]);
  });

  test("say how long the plan applied runs, day to day", () => {
    const since = Date.UTC(2026, 10, 1, 12);
    const end = Date.UTC(2026, 11, 1, 12);

    expect(planTermText(t, { since, periodEnd: end })).toBe('supply.label.plan_term_line{"since":"2026-11-01","end":"2026-12-01"}');
  });
});

describe("what one's own Claude login can do now", () => {
  const login = (over: Partial<ClaudeAccountView>): ClaudeAccountView => ({
    id: "mine",
    name: "mine",
    place: 1,
    enabled: true,
    credentialKind: "directory",
    credentialPath: "/home/user/.claude",
    login: "standing",
    loginEndsAt: null,
    roads: 0,
    restUntil: null,
    ...over
  });

  test("a login never signed in on the agency's machine says it is not signed in", () => {
    expect(loginStatus(t, login({ login: "none" }), 0)).toMatchObject({ label: "supply.label.login_none", tone: "text-error" });
  });

  test("a standing login goes out", () => {
    expect(loginStatus(t, login({}), 0).label).toBe("supply.label.usable");
  });
});
