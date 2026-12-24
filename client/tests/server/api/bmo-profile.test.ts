import { afterEach, describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import { wording } from "../../../apps/web/shared/wording";

import type { CompanyBmoView, OwnBmoView } from "../../../apps/web/shared/bmo-profile";

// The console's BMO profile routes (docs/web.md, 「System and organisation」, its BMO tab, and 「Settings」, its own-BMO section):
// each hands the signed-in login to the account service, which decides (docs/accounts.md, 「A person's BMO profile」),
// and says its refusal in the pack's words: a person who may not personalise their BMO is refused their own profile,
// and a member who heads no company its default.

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser"]);
globals.signedInUser = async () => ({ id: 12, name: "member-d", administrator: false });

const STANDING = {
  personalize: false,
  name: { from: "deployment" },
  callNames: { from: "deployment", callNames: [] },
  persona: { from: "deployment" },
  picture: { from: "deployment" },
  own: { name: "Kept", callNames: [], picture: false }
};

let personalizing = false;

const service = standIn(
  "WEB_SERVER",
  (call) => {
    if (call.method === "GET" && call.path === "/users/12/agent") return answer({ ...STANDING, personalize: personalizing });
    if (call.method === "PUT" && call.path === "/users/12/agent") return answer({ code: "personalize-withheld", error: "the user may not personalise their BMO" }, 403);
    if (call.method === "PUT" && call.path === "/companies/1/agent") return answer({ code: "forbidden", error: "only the administrator and the company's heads" }, 403);

    return answer({ code: "not-found", error: "no route" }, 404);
  },
  { headers: true }
);

const receiver = standIn("RECEIVER", (call) => {
  if (call.method === "DELETE" && call.path.startsWith("/supervisors/u12")) return new Response(null, { status: 204 });

  return answer({ code: "no-route", error: "no route" }, 404);
});

standIn("AGENCY", (call) => {
  if (call.method === "GET" && call.path.split("?")[0] === "/supervisors") return answer({ items: [{ name: "u12", label: "member-d", ownerAccount: 12, roads: [], roadInUse: 0 }], more: false });

  return answer({ code: "no-route", error: "no route" }, 404);
});

process.env.WEB_SERVER_TOKEN = "token";

const readOwn = await routeOf<OwnBmoView>(import("../../../apps/web/server/api/account/agent.get"));
const saveOwn = await routeOf<OwnBmoView>(import("../../../apps/web/server/api/account/agent.put"));
const saveDefault = await routeOf<CompanyBmoView>(import("../../../apps/web/server/api/organization/companies/[company]/agent.put"));
const addOwn = await routeOf<unknown>(import("../../../apps/web/server/api/account/own-bmo.post"));
const removeOwn = await routeOf<unknown>(import("../../../apps/web/server/api/account/own-bmo.delete"));

describe("a person who may not personalise their BMO", () => {
  test("reads the profile standing for them as not theirs to change, with their own parts as kept", async () => {
    const read = await asked(readOwn, {});

    expect(read.status).toBe(200);
    expect(read.answer).toMatchObject({ personalize: false, hasBmo: true, name: { value: null, from: "deployment" }, own: { name: "Kept" } });
  });

  test("is refused their own profile in the pack's words, the account service asked as their login", async () => {
    service.asked.length = 0;

    const saved = await asked(saveOwn, { body: { name: "Mine", callNames: ["mine"], persona: null } });
    const call = service.asked.find((one) => one.method === "PUT");

    expect(saved.status).toBe(403);
    expect(saved.message).toBe(wording("bmo_profile.error.withheld"));
    expect(call?.headers?.["owner-key"]).toBe("12");
    expect(call?.headers?.["owner-role"]).toBeUndefined();
  });
});

describe("a person's own BMO taken away or made again", () => {
  test("is refused in the pack's words where their organisation withholds personalising it", async () => {
    for (const route of [addOwn, removeOwn]) {
      const refused = await asked(route, {});

      expect(refused.status).toBe(403);
      expect(refused.message).toBe(wording("bmo_profile.error.withheld"));
    }
  });
});

describe("an administrator's own BMO taken away or made again", () => {
  const administrator = async () => ({ id: 12, name: "member-d", administrator: true });
  const member = globals.signedInUser;

  afterEach(() => {
    globals.signedInUser = member;
    personalizing = false;
  });

  test("is refused where the account service's answer withholds it, the administrator's pass being the rules' to give", async () => {
    globals.signedInUser = administrator;
    personalizing = false;

    for (const route of [addOwn, removeOwn]) {
      const refused = await asked(route, {});

      expect(refused.status).toBe(403);
      expect(refused.message).toBe(wording("bmo_profile.error.withheld"));
    }
  });

  test("is done where the account service's answer allows it", async () => {
    globals.signedInUser = administrator;
    personalizing = true;
    receiver.asked.length = 0;

    expect((await asked(addOwn, {})).status).toBe(200);
    expect((await asked(removeOwn, {})).status).toBe(200);
    expect(receiver.asked.some((call) => call.method === "DELETE" && call.path.startsWith("/supervisors/u12"))).toBe(true);
  });
});

describe("a member who heads no company", () => {
  test("is refused the company's default in the pack's words", async () => {
    const saved = await asked(saveDefault, { params: { company: "1" }, body: { name: "Dear", callNames: [] } });

    expect(saved.status).toBe(403);
    expect(saved.message).toBe(wording("bmo_profile.error.forbidden"));
  });
});
