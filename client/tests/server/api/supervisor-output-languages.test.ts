import { describe, expect, test } from "bun:test";

import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { SupervisorSettingsView } from "../../../apps/web/shared/axes";

// A supervisor's output languages saved from the console (docs/web.md, 「Agent management screen」): each travels to the
// agency, a language or null, and what it then holds and offers comes back.

testerAdministers();

const offered = { messageLanguage: ["ko", "en", "ja", "zh-CN"], voiceLanguage: ["ko", "en"], briefingLanguage: ["ko", "en"] };

const agency = standIn("AGENCY", (one) => {
  if (one.path.split("?")[0] === "/supervisors") return answer({ items: [{ name: "u1", ownerAccount: 1 }], more: false });

  return answer({ agent: "u1", settings: { messageLanguage: one.body?.messageLanguage ?? null, voiceLanguage: one.body?.voiceLanguage ?? null }, outputLanguages: offered });
});

const route = await routeOf<SupervisorSettingsView>(import("../../../apps/web/server/api/supervisors/[name]/settings.patch"));

describe("a supervisor's output languages", () => {
  test("are saved as named, null to follow the other person, one left out not sent", async () => {
    for (const change of [{ messageLanguage: "en", voiceLanguage: "ko" }, { messageLanguage: null }]) {
      agency.asked.length = 0;

      const saved = await asked(route, { params: { name: "u1" }, body: change });

      expect(agency.asked.find((one) => one.method === "PATCH")!.body).toEqual({ by: "tester", ...change });
      expect(saved.answer).toMatchObject({ ...change, briefingLanguage: null, outputLanguages: offered });
    }
  });
});
