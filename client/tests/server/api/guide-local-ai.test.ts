import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

// A member's local AI added in the start guide (docs/web.md, 「The start guide」): tried from their PC first, and kept
// only once it answers.

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser"]);
globals.signedInUser = async () => ({ id: 7, name: "member", administrator: false });

let answers = true;
const agency = standIn("AGENCY", (call) => {
  if (call.path === "/supply-test") return answer({ ok: answers, reasonCode: answers ? null : "unreachable" });
  if (call.path === "/personal-models/model-x" && call.method === "PUT") return answer({ name: "model-x", model: "registered::model-x" });

  return answer({ code: "not-found", error: "no such route" }, 404);
});

const add = await routeOf<{ model: string }>(import("../../../apps/web/server/api/me/guide/local-ai.post"));
const BODY = { name: "model-x", url: "http://pc.example/v1", model: "engine-x" };
const calls = () => agency.asked.map((call) => `${call.method} ${call.path}`);

describe("a member's local AI", () => {
  test("that does not answer is refused and nothing is kept", async () => {
    answers = false;

    expect((await asked(add, { body: BODY })).status).toBe(422);
    expect(calls()).toEqual(["POST /supply-test"]);
  });

  test("that answers is kept after the try", async () => {
    answers = true;
    agency.asked.length = 0;

    expect((await asked(add, { body: BODY })).answer).toEqual({ model: "registered::model-x" });
    expect(calls()).toEqual(["POST /supply-test", "PUT /personal-models/model-x"]);
    expect(agency.asked.at(-1)?.body).toMatchObject({ modelName: "engine-x", keyName: null });
  });
});
