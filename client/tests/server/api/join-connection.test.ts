import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { Accepted } from "../../../packages/server-client/src/index";

// The join page's roads to the invited account (docs/web.md, 「The join page」; docs/accounts.md, 「Invitations and a
// person's machine」): the connection of the account an invitation made, while it waits for its machine, handed on with
// no sign-in, and the service's refusals of it and of an acceptance said in the pack's words.

const CONNECTION = { user: "5", agent: "u5", credential: "u5.credential", hubUrl: "http://hub.invalid", install: { linux: "linux", windows: "windows" } };

const service = standIn("WEB_SERVER", (call) => {
  if (call.method === "POST" && call.path === "/invites/token-a/connection") return answer(CONNECTION);
  if (call.path === "/invites/token-active/connection") return answer({ code: "account-active", error: "active" }, 409);
  if (call.path === "/invites/token-left/connection") return answer({ code: "left", error: "left" }, 409);
  if (call.path === "/invites/token-a/accept") return answer({ code: "weak-password", error: "a password is 8 characters or more" }, 400);

  return answer({ code: "not-found", error: "no invitation has this token" }, 404);
});

process.env.WEB_SERVER_TOKEN = "the token";

afterAll(() => {
  delete process.env.WEB_SERVER_TOKEN;
});

const connection = await routeOf<Accepted>(import("../../../apps/web/server/api/join/[token]/connection.post"));
const accept = await routeOf<Accepted>(import("../../../apps/web/server/api/join/[token]/accept.post"));

describe("the join page's roads to the invited account", () => {
  test("hands back the waiting account's connection as the acceptance answered it", async () => {
    service.asked.length = 0;

    const resumed = await asked(connection, { params: { token: "token-a" } });

    expect(resumed.answer).toEqual(CONNECTION);
    expect(service.asked.map((call) => [call.method, call.path])).toEqual([["POST", "/invites/token-a/connection"]]);
  });

  test("says an enabled account, a left one and no invitation in the pack's words", async () => {
    const active = await asked(connection, { params: { token: "token-active" } });
    const left = await asked(connection, { params: { token: "token-left" } });
    const none = await asked(connection, { params: { token: "token-none" } });

    expect([active.status, left.status, none.status]).toEqual([409, 409, 404]);
    expect(active.message).toBe(wording("join.error.account_active"));
    // The code stands beside the words, which the join page reads to offer the login.
    expect(active.data).toEqual({ code: "account-active" });
    expect(left.message).toBe(wording("pairing.error.left"));
    expect(none.message).toBe(wording("invites.error.not_found"));
  });

  test("says a password the service finds too short in the password reset's words", async () => {
    const refused = await asked(accept, { params: { token: "token-a" }, body: { name: "person-a", password: "short7" } });

    expect(refused.status).toBe(400);
    expect(refused.message).toBe(wording("security.error.weak_password"));
  });
});
