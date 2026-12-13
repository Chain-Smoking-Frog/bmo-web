import { afterAll, describe, expect, test } from "bun:test";
import { createApp, createError, eventHandler, toWebHandler } from "h3";

import { signIn } from "../../../apps/web/server/utils/account-service";
import { administratorStanding, browserAddress, forgetSession, notAdministrator, proxiedAddress, sealState, signedInOf } from "../../../apps/web/server/utils/accounts";
import { standInAccountService } from "../../support/account-service";
import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";

// What the console hands the account service of a browser, and whether a seal's login stands (docs/accounts.md,
// 「sumida's own routes」; docs/web.md, 「Access」). What they are held to: the address is the one the reverse proxy
// named in `X-Real-IP`, never one the browser wrote into `X-Forwarded-For`; a seal past its span is gone; a seal
// holding a sumida session stands while the service says so; and a seal holding none stands only while the model is
// not in force.

// The refusals are built with the helper Nitro imports by itself.
globalsRestoredAfter(["createError"]);
Object.assign(globalThis, { createError });

const service = standInAccountService({ users: [{ id: 2, name: "member-a", password: "a password" }] });

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
  delete process.env.WEB_SERVER_TOKEN;
});

// The address the console reads off a request with these headers.
async function addressOf(headers: Record<string, string>): Promise<string> {
  const app = createApp();

  app.use(eventHandler((event) => browserAddress(event)));

  return await (await toWebHandler(app)(new Request("http://localhost/", { headers }))).text();
}

describe("the browser's address", () => {
  test("is the one the proxy named in X-Real-IP", async () => {
    expect(await addressOf({ "x-real-ip": "203.0.113.7" })).toBe("203.0.113.7");
  });

  test("is never one the browser wrote into X-Forwarded-For", async () => {
    expect(await addressOf({ "x-forwarded-for": "198.51.100.1, 203.0.113.7", "x-real-ip": "203.0.113.7" })).toBe("203.0.113.7");
    expect(await addressOf({ "x-forwarded-for": "198.51.100.1" })).toBe("127.0.0.1");
  });

  test("is the loopback one where the proxy named none", () => {
    expect(proxiedAddress(undefined)).toBe("127.0.0.1");
    expect(proxiedAddress(null)).toBe("127.0.0.1");
    expect(proxiedAddress("  ")).toBe("127.0.0.1");
    expect(proxiedAddress(" 203.0.113.7 ")).toBe("203.0.113.7");
  });
});

describe("whether a seal's login stands", () => {
  // Each reading a window apart, so where the model stands is asked afresh every time.
  let now = Date.now();
  const later = (): number => (now += 20_000);
  const user = { name: "member-a" };

  test("a seal past its span is gone, whatever it holds", async () => {
    const at = later();

    expect(await sealState({ remember: false, loggedInAt: at - 13 * 60 * 60 * 1000 }, "127.0.0.1", at)).toBe("gone");
    expect(await sealState({ remember: false }, "127.0.0.1", at)).toBe("gone");
  });

  test("a seal holding a sumida session stands while the service says it does", async () => {
    const sid = (await signIn("member-a", "a password", "127.0.0.1"))!;
    const at = later();

    expect(await sealState({ sid, remember: false, loggedInAt: at }, "127.0.0.1", at)).toBe("stands");
    expect(await sealState({ sid: "bmo.sid=gone", remember: false, loggedInAt: at }, "127.0.0.1", at)).toBe("gone");
  });

  test("a seal holding no sumida session is gone once the model is in force", async () => {
    service.state.inForce = true;
    const at = later();

    expect(await sealState({ remember: false, loggedInAt: at }, "127.0.0.1", at)).toBe("gone");
  });

  test("a sumida login is the administrator while the account service names it a platform administrator, and no administrator where it cannot say", async () => {
    const sealed = { user: { name: "boss", id: 1 }, sid: "bmo.sid=boss" };
    const asked: [string, number][] = [];
    const naming = (named: boolean | null) => async (sid: string, user: number) => {
      asked.push([sid, user]);

      return named;
    };

    expect(await signedInOf(sealed, naming(true))).toEqual({ name: "boss", id: 1, administrator: true });
    expect(await signedInOf(sealed, naming(false))).toEqual({ name: "boss", id: 1, administrator: false });
    // A relation store that cannot say fails closed: no administrator's standing, marked as unanswered, whatever an
    // older seal recorded.
    expect(await signedInOf({ ...sealed, administrator: true } as typeof sealed, naming(null))).toEqual({ name: "boss", id: 1, administrator: false, unanswered: true });
    expect(await signedInOf(sealed, async () => Promise.reject(new Error("down")))).toEqual({ name: "boss", id: 1, administrator: false, unanswered: true });
    expect(asked).toEqual([["bmo.sid=boss", 1], ["bmo.sid=boss", 1], ["bmo.sid=boss", 1]]);
  });

  test("an administrator's route is refused as the service's silence where the relation check could not be asked, and as a member's reach otherwise", () => {
    expect(notAdministrator({ name: "boss", id: 1, administrator: false, unanswered: true })).toMatchObject({ statusCode: 503, message: wording("common.error.administrator_unanswered") });
    expect(notAdministrator({ name: "agent-b", id: 2, administrator: false })).toMatchObject({ statusCode: 403, message: wording("common.error.administrator_only") });
  });

  test("every user the relation check holds `admin` on `platform:root` for is one, held for a session's window and asked again after it", async () => {
    service.users.push({ id: 6, name: "second-administrator", administrator: true });
    const at = later();

    try {
      expect(await administratorStanding("bmo.sid=second", 6, at)).toBe(true);
      // A seal that recorded no administrator reads as one all the same.
      expect((await signedInOf({ user: { name: "second-administrator", id: 6 }, sid: "bmo.sid=second-sealed" })).administrator).toBe(true);

      // The standing taken away: the window's word holds, and the next read after it says so.
      service.users.find((user) => user.id === 6)!.administrator = false;

      expect(await administratorStanding("bmo.sid=second", 6, at + 1_000)).toBe(true);
      expect(await administratorStanding("bmo.sid=second", 6, at + 30_000)).toBe(false);

      // A member stays one, and a user the service holds none of holds no relation.
      expect(await administratorStanding("bmo.sid=member", 2, at)).toBe(false);
      expect(await administratorStanding("bmo.sid=nobody", 99, at)).toBe(false);
    } finally {
      service.users.splice(service.users.findIndex((user) => user.id === 6), 1);
      for (const sid of ["bmo.sid=second", "bmo.sid=second-sealed", "bmo.sid=member"]) forgetSession(sid);
    }
  });

  test("a service that does not answer names nobody an administrator, and its silence is held nowhere", async () => {
    const at = later();

    process.env.WEB_SERVER_ADDRESS = "";

    try {
      expect(await administratorStanding("bmo.sid=member-down", 2, at)).toBeNull();
    } finally {
      process.env.WEB_SERVER_ADDRESS = service.address;
    }

    expect(await administratorStanding("bmo.sid=member-down", 2, at)).toBe(false);
    forgetSession("bmo.sid=member-down");
  });

  test("a seal holding no sumida session stands before the model, a login naming no user and no administrator", async () => {
    service.state.inForce = false;
    const at = later();

    try {
      expect(await sealState({ remember: false, loggedInAt: at }, "127.0.0.1", at)).toBe("stands");
      expect(await signedInOf({ user })).toEqual({ name: "member-a", id: null, administrator: false });
    } finally {
      service.state.inForce = true;
    }
  });

  test("a seal holding no sumida session has no answer where the service does not say where the model stands", async () => {
    process.env.WEB_SERVER_ADDRESS = "";
    const at = later();

    try {
      expect(await sealState({ remember: false, loggedInAt: at }, "127.0.0.1", at)).toBe("unanswered");
    } finally {
      process.env.WEB_SERVER_ADDRESS = service.address;
      later();
    }
  });
});
