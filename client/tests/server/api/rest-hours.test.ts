import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { HeldRestWindow, OwnRestView, RestHoursView } from "../../../apps/web/shared/rest-hours";

// A reader's automatic rest hours as the console reads and writes them on the agency (the agency's docs/peak-hours.md).

const DEFAULT = { id: 3, days: [1], starts: "01:00", ends: "04:00", timezone: "UTC", startsAt: 1_800_000_000, endsAt: 1_800_010_800 };
const { id: _, ...SHOWN } = DEFAULT;
const ENTRY = { name: "provider-a", label: "Provider A", own: false, windows: [DEFAULT], defaults: [DEFAULT] };
const OWN = { ...DEFAULT, providers: ["provider-a"] };
const EVERY = { ...DEFAULT, id: 4, providers: null };
// Two of the own windows name no provider, neither of which is one for every provider.
const LIST = { windows: [OWN, { ...DEFAULT, id: 5 }, { ...DEFAULT, id: 6, providers: [] }], defaults: [EVERY], withoutDefaults: ["provider-a"], providers: [{ name: "provider-a", label: "Provider A" }] };
const BODY = { providers: ["provider-a"], days: [1], starts: "01:00", ends: "04:00", timezone: "UTC" };

const agency = standIn("AGENCY", (call) => {
  if (call.path.endsWith("/rest-hours/9")) return answer({ code: "not-found", error: "no rest window 9 stands here" }, 404);
  if (call.body?.timezone === "Nowhere") return answer({ code: "bad-request", error: "timezone: no such zone", field: "timezone" }, 400);
  if ((call.body?.withoutDefaults as string[] | undefined)?.[0] === "nobody") return answer({ code: "bad-request", error: "withoutDefaults: no such provider", field: "withoutDefaults" }, 400);
  if (call.method === "GET") return answer({ providers: [ENTRY] });
  if (call.method === "DELETE") return new Response(null, { status: 204 });
  if (call.method === "PUT" && call.path === "/own-agents/1/rest-hours") return answer(LIST);

  return answer({ ...DEFAULT, providers: call.body?.providers }, call.method === "POST" ? 201 : 200);
});

const read = await routeOf<RestHoursView[]>(import("../../../apps/web/server/api/account/rest-hours.get"));
const add = await routeOf<HeldRestWindow>(import("../../../apps/web/server/api/account/rest-hours.post"));
const without = await routeOf<OwnRestView>(import("../../../apps/web/server/api/account/rest-hours.put"));
const change = await routeOf<HeldRestWindow>(import("../../../apps/web/server/api/account/rest-hours/[id].put"));
const remove = await routeOf<null>(import("../../../apps/web/server/api/account/rest-hours/[id].delete"));

const made = () => agency.asked.map(({ method, path, body }) => ({ method, path, body }));

describe("a reader's automatic rest hours", () => {
  test("are read on the account's own route", async () => {
    expect((await asked(read, {})).answer).toEqual([{ name: "provider-a", label: "Provider A", own: false, windows: [SHOWN], defaults: [SHOWN] }]);
  });

  test("are added, changed and removed one by one, every provider kept apart from named ones", async () => {
    agency.asked.length = 0;

    expect((await asked(add, { body: BODY })).answer).toEqual(OWN);
    expect((await asked(change, { params: { id: "3" }, body: { ...BODY, providers: null } })).answer).toEqual({ ...DEFAULT, providers: null });
    expect((await asked(remove, { params: { id: "3" } })).status).toBe(200);
    expect(made()).toEqual([
      { method: "POST", path: "/own-agents/1/rest-hours", body: BODY },
      { method: "PUT", path: "/own-agents/1/rest-hours/3", body: { ...BODY, providers: null } },
      { method: "DELETE", path: "/own-agents/1/rest-hours/3", body: null }
    ]);
  });

  test("write the providers taken without the platform's, a window naming none never read as every provider", async () => {
    agency.asked.length = 0;

    expect((await asked(without, { body: { withoutDefaults: ["provider-a"] } })).answer).toEqual({ ...LIST, windows: [OWN] });
    expect(made()).toEqual([{ method: "PUT", path: "/own-agents/1/rest-hours", body: { withoutDefaults: ["provider-a"] } }]);
  });

  test("say a refused field and an unknown window, and send no body that is none", async () => {
    expect(await asked(add, { body: { ...BODY, timezone: "Nowhere" } })).toMatchObject({ status: 400, message: wording("agents.error.peak_timezone_refused"), data: { field: "timezone" } });
    expect(await asked(without, { body: { withoutDefaults: ["nobody"] } })).toMatchObject({ status: 400, message: wording("agents.error.peak_providers_refused"), data: { field: "withoutDefaults" } });
    expect((await asked(remove, { params: { id: "9" } })).status).toBe(404);

    agency.asked.length = 0;
    expect((await asked(add, { body: null })).status).toBe(400);
    expect((await asked(without, { body: {} })).status).toBe(400);
    expect(made()).toEqual([]);
  });
});
