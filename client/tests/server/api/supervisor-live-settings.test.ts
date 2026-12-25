import { describe, expect, test } from "bun:test";

import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn, standInSlot } from "../../support/units";

import type { SupervisorSettingsView } from "../../../apps/web/shared/axes";

// A supervisor's live talk settings saved from the console (docs/web.md, 「Live talk」): whether it is on and who answers it travel to the agency, and the settings it then holds come back.

testerAdministers();

const agency = standIn("AGENCY", (one) => {
  if (one.path.split("?")[0] === "/supervisors") {
    return answer({ items: [{ name: "u1", label: "Agent A", ownerAccount: 1 }, { name: "u2", label: "Agent B", ownerAccount: 5 }], more: false });
  }

  if ((one.body?.liveRoad as { provider?: string } | null | undefined)?.provider === "refused") return answer({ error: "That road cannot be used.", field: "liveRoad" }, 400);

  return answer({
    agent: "u1",
    settings: {
      liveOn: one.body?.liveOn === true,
      liveAnswer: one.body?.liveAnswer ?? null,
      liveRoad: one.body?.liveRoad ?? null,
      liveExchange: one.body?.liveExchange ?? null
    },
    registrations: [{ name: "model-a", label: "Model A" }]
  });
});

// The registration 3 is the one its asker may use.
const voice = standInSlot("receiver/speech", () => answer({ items: [{ id: 3 }], more: false }), { headers: true });

const route = await routeOf<SupervisorSettingsView>(import("../../../apps/web/server/api/supervisors/[name]/settings.patch"));

describe("a supervisor's live talk settings", () => {
  test("are carried to the agency, on or off, and answered as it holds them", async () => {
    for (const change of [{ liveOn: true }, { liveOn: false }]) {
      agency.asked.length = 0;

      const saved = await asked(route, { params: { name: "u1" }, body: change });

      expect(agency.asked.find((one) => one.method === "PATCH")!.body).toEqual({ by: "tester", ...change });
      expect(saved.answer).toMatchObject({ ...change, registrations: [{ name: "model-a", label: "Model A" }] });
    }
  });

  test("carry who answers it, its road and the exchange, null and absent read as the defaults", async () => {
    const unset = { liveAnswer: "separate", liveRoad: null, liveExchange: true };
    const chosen = { liveAnswer: "working", liveRoad: { provider: "provider-a", model: "model-a" }, liveExchange: false };

    for (const [change, held] of [[chosen, chosen], [{ liveAnswer: null, liveRoad: null, liveExchange: null }, unset], [{}, unset]] as const) {
      agency.asked.length = 0;

      const saved = await asked(route, { params: { name: "u1" }, body: change });

      expect(agency.asked.find((one) => one.method === "PATCH")!.body).toEqual({ by: "tester", ...change });
      expect(saved.answer).toMatchObject(held);
    }

    const refused = await asked(route, { params: { name: "u1" }, body: { liveRoad: { provider: "refused", model: "model-a" } } });

    expect(refused.status).toBe(400);
    expect(refused.data).toMatchObject({ field: "liveRoad" });
  });

  test("name speech services the supervisor's owner may use, and waits, each cleared by null", async () => {
    agency.asked.length = 0;

    const change = { liveHearing: 3, liveVoice: null, liveSilenceMs: 500, livePatienceMs: null };

    await asked(route, { params: { name: "u2" }, body: change });

    expect(voice.asked.map((one) => [one.path, one.headers?.["owner-key"]])).toEqual([["/speech-services?kind=hearing", "5"]]);
    expect(agency.asked.find((one) => one.method === "PATCH")!.body).toEqual({ by: "tester", ...change });

    agency.asked.length = 0;

    const refused = await asked(route, { params: { name: "u2" }, body: { liveVoice: 8 } });

    expect(refused.status).toBe(409);
    expect(refused.data).toEqual({ field: "liveVoice", code: "service-not-allowed" });
    expect(agency.asked.filter((one) => one.method === "PATCH")).toEqual([]);
  });
});
