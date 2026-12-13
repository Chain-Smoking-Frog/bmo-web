import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { Invite } from "../../../packages/server-client/src/index";

// An invitation given a fresh link from the invitations tab (docs/web.md, the invitations tab; docs/accounts.md, 「Invitations and a
// person's machine」): asked in the signed-in reader's name, answered with the renewed invitation as the service holds
// it, and each refusal said in the pack's words.

const RENEWED: Invite = {
  token: "token-fresh",
  unit: { id: 2, name: "unit-a" },
  company: { id: 1, name: "company-a" },
  head: false,
  fullName: "person-a",
  expiresAt: 1,
  state: "waiting"
};

const service = standIn(
  "WEB_SERVER",
  (call) => {
    if (call.method === "POST" && call.path === "/invites/token-a/renewal") return answer(RENEWED);
    if (call.path === "/invites/token-proven/renewal") return answer({ code: "account-active", error: "proven" }, 409);
    if (call.path === "/invites/token-closed/renewal") return answer({ code: "invite-closed", error: "closed" }, 409);
    if (call.path === "/invites/token-theirs/renewal") return answer({ code: "forbidden", error: "not theirs" }, 403);

    return answer({ code: "not-found", error: "no invitation has this token" }, 404);
  },
  { headers: true }
);

process.env.WEB_SERVER_TOKEN = "the token";

afterAll(() => {
  delete process.env.WEB_SERVER_TOKEN;
});

const renewal = await routeOf<Invite>(import("../../../apps/web/server/api/invites/[token]/renewal.post"));

describe("an invitation given a fresh link", () => {
  test("is asked in the reader's name and answered as the service renewed it", async () => {
    service.asked.length = 0;

    expect((await asked(renewal, { params: { token: "token-a" } })).answer).toEqual(RENEWED);
    expect(service.asked.map((call) => [call.method, call.path, call.headers?.["owner-key"] !== undefined])).toEqual([["POST", "/invites/token-a/renewal", true]]);
  });

  test("says an account already connected, a closed invitation, another's and none in the pack's words", async () => {
    expect(await asked(renewal, { params: { token: "token-proven" } })).toMatchObject({ status: 409, message: wording("join.error.account_active") });
    expect(await asked(renewal, { params: { token: "token-closed" } })).toMatchObject({ status: 409, message: wording("invites.error.closed") });
    expect(await asked(renewal, { params: { token: "token-theirs" } })).toMatchObject({ status: 403, message: wording("invites.error.forbidden") });
    expect(await asked(renewal, { params: { token: "token-none" } })).toMatchObject({ status: 404, message: wording("invites.error.not_found") });
  });
});
