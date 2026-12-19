import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { WorkCheck, WorkCheckList } from "../../../apps/web/shared/agency";

// The work checks as the console relays them (the pipeline's docs/api.md, 「Work checks」): listed, added, rewritten and
// taken away through the agency's routes for a platform administrator alone, the agency's refusals said in the pack's
// words and a refused value under its field.

const CHECK: WorkCheck = {
  name: "lock-files",
  label: "Lock files",
  command: "true",
  words: "Fix {path}",
  repositories: [],
  once: false,
  enabled: true,
  timeoutSeconds: 60,
  updatedAt: 1
};
const { name: NAME, updatedAt: _written, ...CONTENT } = CHECK;

const agency = standIn("AGENCY", (call) => {
  if (call.path === "/work-checks" && call.method === "GET") return answer({ checks: [CHECK] } satisfies WorkCheckList);
  if (call.path === "/work-checks" && call.method === "POST") {
    if (call.body?.name === "taken") return answer({ code: "work-check-exists", error: "work check taken stands" }, 409);
    if (call.body?.timeoutSeconds === 0) return answer({ code: "bad-request", error: "timeoutSeconds is out of bounds", field: "timeoutSeconds" }, 400);

    return answer({ ...CHECK, name: call.body?.name }, 201);
  }
  if (call.path === "/work-checks/lock-files" && call.method === "PUT") return answer({ ...CHECK, ...call.body });
  if (call.path === "/work-checks/lock-files" && call.method === "DELETE") return new Response(null, { status: 204 });
  if (call.path === "/work-checks/gone") return answer({ code: "no-work-check", error: "no work check gone stands" }, 404);

  return answer({ code: "not-found", error: "nothing here" }, 404);
});
const calls = agency.asked;

const list = await routeOf<WorkCheckList>(import("../../../apps/web/server/api/work-checks.get"));
const create = await routeOf<WorkCheck>(import("../../../apps/web/server/api/work-checks.post"));
const put = await routeOf<WorkCheck>(import("../../../apps/web/server/api/work-checks/[name].put"));
const remove = await routeOf<null>(import("../../../apps/web/server/api/work-checks/[name].delete"));

describe("the work checks", () => {
  test("are listed, added, rewritten and taken away through the agency's routes", async () => {
    calls.length = 0;

    expect((await asked(list, {})).answer).toEqual({ checks: [CHECK] });
    expect((await asked(create, { body: { name: "fresh", ...CONTENT } })).answer).toMatchObject({ name: "fresh" });
    expect((await asked(put, { params: { name: NAME }, body: { ...CONTENT, enabled: false } })).answer).toMatchObject({ enabled: false });
    expect((await asked(remove, { params: { name: NAME } })).status).toBe(200);
    expect(calls.map((one) => [one.method, one.path, one.body])).toEqual([
      ["GET", "/work-checks", null],
      ["POST", "/work-checks", { name: "fresh", ...CONTENT }],
      ["PUT", "/work-checks/lock-files", { ...CONTENT, enabled: false }],
      ["DELETE", "/work-checks/lock-files", null]
    ]);
  });

  test("go no further with a body that is not a check", async () => {
    calls.length = 0;

    for (const body of [null, {}, { ...CONTENT, repositories: "a" }, { ...CONTENT, timeoutSeconds: "60" }, { ...CONTENT, enabled: "yes" }]) {
      expect(await asked(put, { params: { name: NAME }, body })).toMatchObject({ status: 400 });
    }
    expect(await asked(create, { body: CONTENT })).toMatchObject({ status: 400 });
    expect(calls).toEqual([]);
  });

  test("say the agency's refusals in the pack's words, a refused value under its field", async () => {
    expect(await asked(create, { body: { name: "taken", ...CONTENT } })).toMatchObject({ status: 409, message: wording("pipelines.error.check_exists") });
    expect(await asked(remove, { params: { name: "gone" } })).toMatchObject({ status: 404, message: wording("pipelines.error.check_missing") });
    expect(await asked(create, { body: { name: "fresh", ...CONTENT, timeoutSeconds: 0 } })).toMatchObject({
      status: 400,
      message: wording("pipelines.error.check_timeout"),
      data: { field: "timeoutSeconds" }
    });
  });
});

describe("the work checks of an account that is no administrator", () => {
  globalsRestoredAfter(["requireAdministrator"]);

  test("are read and written by none, the agency not asked", async () => {
    (globalThis as Record<string, unknown>).requireAdministrator = async () => {
      throw Object.assign(new Error(wording("common.error.administrator_only")), { statusCode: 403 });
    };
    calls.length = 0;

    expect(await asked(list, {})).toMatchObject({ status: 403 });
    expect(await asked(create, { body: { name: "fresh", ...CONTENT } })).toMatchObject({ status: 403 });
    expect(await asked(put, { params: { name: NAME }, body: CONTENT })).toMatchObject({ status: 403 });
    expect(await asked(remove, { params: { name: NAME } })).toMatchObject({ status: 403 });
    expect(calls).toEqual([]);
  });
});
