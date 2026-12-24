import { afterAll, describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { globalsRestoredAfter } from "../../support/globals";
import { standInAccountService } from "../../support/account-service";
import { standInHandler } from "../../support/route-handler";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";

// A supervisor's memory sharing read and saved (docs/web.md, 「Access」): a member reaches their own supervisor's alone,
// and a save travels to the agency as the person signed in, so the agency judges their rights over each partner.

const MEMBER = 7;

const service = standInAccountService({ users: [{ id: MEMBER, name: "member" }] });

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
  delete process.env.WEB_SERVER_TOKEN;
});

const agency = standIn(
  "AGENCY",
  (one) => {
    if (one.path.split("?")[0] === "/supervisors") {
      return answer({ items: [{ name: "agent-a", ownerAccount: MEMBER }, { name: "agent-b", ownerAccount: 5 }], more: false });
    }

    return answer({ with: ["agent-c"], reads: [] });
  },
  { headers: true }
);

const globals: Record<string, unknown> = globalThis;
const session = { user: { name: "member", id: MEMBER }, sid: "bmo.sid=member", administrator: false };

globalsRestoredAfter(["carriesSession", "getCookie", "getUserSession", "requireUserSession", "signedInUser", "useRuntimeConfig"]);
globals.getCookie = () => "sealed";
globals.useRuntimeConfig = () => ({ session: { name: "nuxt-session" }, app: { baseURL: "/" } });
globals.getUserSession = async () => session;
globals.requireUserSession = async () => session;
globals.carriesSession = (await import("../../../apps/web/server/utils/session-cookie")).carriesSession;
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const scope = standInHandler((await import("../../../apps/web/server/middleware/route-scope")).default);
const read = await routeOf(import("../../../apps/web/server/api/supervisors/[name]/memory-shares.get"));
const save = await routeOf(import("../../../apps/web/server/api/supervisors/[name]/memory-shares.put"));

async function answered(method: "GET" | "PUT", handler: (event: RouteEvent) => Promise<unknown>, agent: string, body?: unknown): Promise<number> {
  service.sections.set(MEMBER, new Map([["supervisors", { read: true, write: true }]]));

  try {
    await scope({ path: `/api/supervisors/${agent}/memory-shares`, method, context: {} });
  } catch (error) {
    return (error as { statusCode?: number }).statusCode ?? 500;
  }

  return (await asked(handler, { params: { name: agent }, body })).status;
}

const shares = () => agency.asked.filter((one) => one.path.endsWith("/memory-shares"));

describe("a supervisor's memory sharing", () => {
  test("is saved to the agency as the signed-in person, with the whole list of partners", async () => {
    agency.asked.length = 0;

    expect(await answered("PUT", save, "agent-a", { with: ["agent-c"] })).toBe(200);
    expect(shares()).toHaveLength(1);
    expect(shares()[0]).toMatchObject({ method: "PUT", path: "/supervisors/agent-a/memory-shares", body: { by: "member", with: ["agent-c"] } });
    expect(shares()[0]!.headers).toMatchObject({ "owner-key": String(MEMBER) });
    expect(await answered("GET", read, "agent-a")).toBe(200);
  });

  test("of another account's supervisor is answered as absent, nothing of it asked", async () => {
    agency.asked.length = 0;

    expect(await answered("GET", read, "agent-b")).toBe(404);
    expect(await answered("PUT", save, "agent-b", { with: [] })).toBe(404);
    expect(shares()).toEqual([]);
  });
});
