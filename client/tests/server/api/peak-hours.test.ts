import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { PeakHoursView, ProviderView } from "../../../apps/web/shared/axes";
import type { HeldRestWindow } from "../../../apps/web/shared/rest-hours";

testerAdministers();

// A provider's peak hours as the console reads and writes them on the agency (the agency's docs/peak-hours.md).

const WINDOW = { id: 3, days: [1, 5], starts: "09:00", ends: "11:00", timezone: "UTC", startsAt: 1_800_000_000, endsAt: 1_800_007_200 };
const PROVIDER = {
  name: "provider-a", code: "provider-a", label: "Provider A", enabled: true, registered: false, lines: [], ownersEngine: true,
  takesAdvisor: false, advisorWords: [], builtIn: false, road: "provider-a", peakHours: [WINDOW, { days: [1] }]
};

const agency = standIn("AGENCY", (call) => {
  if (call.path === "/providers") return answer({ items: [PROVIDER] });
  if (call.body?.timezone === "Nowhere") return answer({ code: "bad-request", error: "timezone: no such zone", field: "timezone" }, 400);
  if (call.method === "DELETE") return new Response(null, { status: 204 });
  if (call.body?.providers !== undefined) return answer({ ...WINDOW, providers: call.body.providers }, call.method === "POST" ? 201 : 200);

  return answer(WINDOW, call.method === "POST" ? 201 : 200);
});

const providers = await routeOf<ProviderView[]>(import("../../../apps/web/server/api/providers.get"));
const add = await routeOf<PeakHoursView>(import("../../../apps/web/server/api/providers/[name]/peak-hours.post"));
const change = await routeOf<PeakHoursView>(import("../../../apps/web/server/api/providers/[name]/peak-hours/[id].patch"));
const remove = await routeOf<null>(import("../../../apps/web/server/api/providers/[name]/peak-hours/[id].delete"));

const addPlatform = await routeOf<HeldRestWindow>(import("../../../apps/web/server/api/peak-hours.post"));
const writePlatform = await routeOf<HeldRestWindow>(import("../../../apps/web/server/api/peak-hours/[id].put"));
const removePlatform = await routeOf<null>(import("../../../apps/web/server/api/peak-hours/[id].delete"));

const made = () => agency.asked.filter((one) => one.path.includes("peak-hours")).map(({ method, path, body }) => ({ method, path, body }));

describe("a provider's peak hours", () => {
  test("are read with its provider, one that does not read dropped", async () => {
    const got = await asked(providers, {});

    expect(got.answer?.[0]?.peakHours).toEqual([WINDOW]);
  });

  test("are added, changed and removed on the agency's routes", async () => {
    agency.asked.length = 0;

    const body = { days: [1, 5], starts: "09:00", ends: "11:00", timezone: "UTC" };

    expect((await asked(add, { params: { name: "provider-a" }, body })).answer).toEqual(WINDOW);
    expect((await asked(change, { params: { name: "provider-a", id: "3" }, body: { ends: "12:00" } })).answer).toEqual(WINDOW);
    expect((await asked(remove, { params: { name: "provider-a", id: "3" } })).status).toBe(200);
    expect(made()).toEqual([
      { method: "POST", path: "/providers/provider-a/peak-hours", body },
      { method: "PATCH", path: "/providers/provider-a/peak-hours/3", body: { ends: "12:00" } },
      { method: "DELETE", path: "/providers/provider-a/peak-hours/3", body: null }
    ]);
  });

  test("say a refused field under it, and a body that is no object is not sent", async () => {
    const refused = await asked(add, { params: { name: "provider-a" }, body: { days: [1], starts: "09:00", ends: "11:00", timezone: "Nowhere" } });

    expect(refused).toMatchObject({ status: 400, message: wording("agents.error.peak_timezone_refused"), data: { field: "timezone" } });

    agency.asked.length = 0;
    expect((await asked(add, { params: { name: "provider-a" }, body: null })).status).toBe(400);
    expect(made()).toEqual([]);
  });
});

describe("the platform's peak hours", () => {
  const body = { providers: ["provider-a", "provider-b"], days: [1, 5], starts: "09:00", ends: "11:00", timezone: "UTC" };

  test("are added, written anew and removed with the providers each is for", async () => {
    agency.asked.length = 0;

    expect((await asked(addPlatform, { body })).answer).toEqual({ ...WINDOW, providers: body.providers });
    expect((await asked(writePlatform, { params: { id: "3" }, body: { ...body, providers: null } })).answer).toEqual({ ...WINDOW, providers: null });
    expect((await asked(removePlatform, { params: { id: "3" } })).status).toBe(200);
    expect(made()).toEqual([
      { method: "POST", path: "/peak-hours", body },
      { method: "PUT", path: "/peak-hours/3", body: { ...body, providers: null } },
      { method: "DELETE", path: "/peak-hours/3", body: null }
    ]);
  });

  test("are written by the administrator alone", async () => {
    const globals: Record<string, unknown> = globalThis;
    const administrator = globals.requireAdministrator;

    globals.requireAdministrator = async () => {
      throw Object.assign(new Error("forbidden"), { statusCode: 403 });
    };
    agency.asked.length = 0;

    try {
      expect((await asked(addPlatform, { body })).status).toBe(403);
      expect((await asked(writePlatform, { params: { id: "3" }, body })).status).toBe(403);
      expect((await asked(removePlatform, { params: { id: "3" } })).status).toBe(403);
      expect(made()).toEqual([]);
    } finally {
      globals.requireAdministrator = administrator;
    }
  });
});
