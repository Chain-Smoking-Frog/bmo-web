import { describe, expect, test } from "bun:test";

import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { SupervisorSettingsView } from "../../../apps/web/shared/axes";

// A supervisor's live talk settings saved from the console (docs/web.md, 「Live talk」): whether it is on, the model, a name or none,
// and the recent messages switch travel to the agency, and the settings it then holds come back.

testerAdministers();

const agency = standIn("AGENCY", (one) => {
  if (one.path.split("?")[0] === "/supervisors") return answer({ items: [{ name: "u1", label: "Agent A", ownerAccount: 1 }], more: false });

  return answer({
    agent: "u1",
    settings: { liveOn: one.body?.liveOn === true, liveModel: one.body?.liveModel ?? null, liveRecentOn: one.body?.liveRecentOn === true },
    members: [{ name: "model-b", label: "Model B" }],
    registrations: [{ name: "model-a", label: "Model A" }]
  });
});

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
});
