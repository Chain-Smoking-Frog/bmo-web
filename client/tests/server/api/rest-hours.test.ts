import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RestHoursView } from "../../../apps/web/shared/rest-hours";

// A reader's automatic rest hours as the console reads and writes them on the agency (the agency's docs/peak-hours.md).

const DEFAULT = { id: 3, days: [1], starts: "01:00", ends: "04:00", timezone: "UTC", startsAt: 1_800_000_000, endsAt: 1_800_010_800 };
const { id: _, ...SHOWN } = DEFAULT;
const ENTRY = { name: "provider-a", label: "Provider A", own: false, windows: [DEFAULT], defaults: [DEFAULT] };

const agency = standIn("AGENCY", (call) => {
  if (call.path.endsWith("/unknown")) return answer({ code: "not-found", error: "no such provider" }, 404);
  if ((call.body?.windows as { timezone?: string }[] | undefined)?.[0]?.timezone === "Nowhere") return answer({ code: "bad-request", error: "timezone: no such zone", field: "timezone" }, 400);
  if (call.method === "GET") return answer({ providers: [ENTRY] });

  return answer({ ...ENTRY, own: call.method === "PUT", windows: call.method === "PUT" ? [{ ...DEFAULT, id: null }] : [DEFAULT] });
});

const read = await routeOf<RestHoursView[]>(import("../../../apps/web/server/api/account/rest-hours.get"));
const set = await routeOf<RestHoursView>(import("../../../apps/web/server/api/account/rest-hours/[provider].put"));
const drop = await routeOf<RestHoursView>(import("../../../apps/web/server/api/account/rest-hours/[provider].delete"));

const made = () => agency.asked.map(({ method, path, body }) => ({ method, path, body }));

describe("a reader's automatic rest hours", () => {
  test("are read, written whole and put back on the account's own routes", async () => {
    agency.asked.length = 0;

    const windows = [{ days: [1], starts: "01:00", ends: "04:00", timezone: "UTC" }];

    expect((await asked(read, {})).answer).toEqual([{ name: "provider-a", label: "Provider A", own: false, windows: [SHOWN], defaults: [SHOWN] }]);
    expect((await asked(set, { params: { provider: "provider-a" }, body: { windows } })).answer).toMatchObject({ own: true, windows: [SHOWN] });
    expect((await asked(drop, { params: { provider: "provider-a" } })).answer).toMatchObject({ own: false });
    expect(made()).toEqual([
      { method: "GET", path: "/own-agents/1/rest-hours", body: null },
      { method: "PUT", path: "/own-agents/1/rest-hours/provider-a", body: { windows } },
      { method: "DELETE", path: "/own-agents/1/rest-hours/provider-a", body: null }
    ]);
  });

  test("say a refused field and an unknown provider, and send no body without a list", async () => {
    const refused = await asked(set, { params: { provider: "provider-a" }, body: { windows: [{ days: [1], starts: "01:00", ends: "04:00", timezone: "Nowhere" }] } });

    expect(refused).toMatchObject({ status: 400, message: wording("agents.error.peak_timezone_refused"), data: { field: "timezone" } });
    expect((await asked(drop, { params: { provider: "unknown" } })).status).toBe(404);

    agency.asked.length = 0;
    expect((await asked(set, { params: { provider: "provider-a" }, body: {} })).status).toBe(400);
    expect(made()).toEqual([]);
  });
});
