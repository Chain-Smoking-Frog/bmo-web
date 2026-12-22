import { describe, expect, test } from "bun:test";

import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { SupervisorSettingsView } from "../../../apps/web/shared/axes";

// A supervisor's live talk settings saved from the console (docs/web.md, 「Live talk」): whether it is on, the model, a name or none,
// and the recent messages switch travel to the agency, and the settings it then holds come back.

testerAdministers();

const agency = standIn("AGENCY", (one) => {
  if (one.path.split("?")[0] === "/supervisors") {
    return answer({ items: [{ name: "u1", label: "Agent A", ownerAccount: 1 }, { name: "u2", label: "Agent B", ownerAccount: 5 }], more: false });
  }

  return answer({
    agent: "u1",
    settings: { liveOn: one.body?.liveOn === true, liveModel: one.body?.liveModel ?? null, liveRecentOn: one.body?.liveRecentOn === true },
    members: [{ name: "model-b", label: "Model B" }],
    registrations: [{ name: "model-a", label: "Model A" }]
  });
});

// The registration 3 is the one its asker may use.
const voice = standIn("VOICE", () => answer({ items: [{ id: 3 }], more: false }), { headers: true });

const route = await routeOf<SupervisorSettingsView>(import("../../../apps/web/server/api/supervisors/[name]/settings.patch"));

describe("a supervisor's live talk settings", () => {
  test("are carried to the agency, on with a model named or with none, and answered as it holds them", async () => {
    for (const change of [{ liveOn: true, liveModel: "model-a", liveRecentOn: true }, { liveOn: true, liveModel: null }]) {
      agency.asked.length = 0;

      const saved = await asked(route, { params: { name: "u1" }, body: change });

      expect(agency.asked.find((one) => one.method === "PATCH")!.body).toEqual({ by: "tester", ...change });
      expect(saved.answer).toMatchObject({ liveOn: true, liveModel: change.liveModel, members: [{ name: "model-b", label: "Model B" }], registrations: [{ name: "model-a", label: "Model A" }] });
    }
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
