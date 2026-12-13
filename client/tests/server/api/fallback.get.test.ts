import { expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { FallbackView } from "../../../apps/web/shared/types";

// The fallback as the agency answers it (its docs/api.md, 「providers, models and model files」): the account runs on
// Claude Code go out on now and the Claude accounts, and nothing else — a field it still sends beside them is not
// carried, and an answer that names no account list is refused.

const ACTIVE = { provider: "claude-code", account: "account-a", accountName: "Account A", accounts: 2, session: null, week: null };
const ACCOUNT = { id: "account-a", name: "Account A", kind: "directory", path: "/srv/accounts/a", enabled: true };

let held: Record<string, unknown> = {};

standIn("AGENCY", () => answer(held));
const handler = await routeOf<FallbackView>(import("../../../apps/web/server/api/fallback.get"));

test("carries the accounts, and none of the other fields the agency answers", async () => {
  held = { active: ACTIVE, accounts: [ACCOUNT], codexPresent: true, keyPresent: true, services: [], order: [], profiles: [] };

  const { status, answer: view } = await asked(handler, {});

  expect(status).toBe(200);
  expect(view as unknown).toEqual({ accounts: [ACCOUNT] });
});

test("refuses an answer that names no account list, saying which field is missing", async () => {
  held = { active: ACTIVE };

  const { status, message } = await asked(handler, {});

  expect(status).toBe(500);
  expect(message).toBe("the agency's GET /fallback answered no `accounts`");
});
