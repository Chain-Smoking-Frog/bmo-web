import { expect, test } from "bun:test";

import { putDecision, serviceRequests } from "../../../apps/web/server/utils/service-requests";

import { answer, standIn } from "../../support/units";

// The administrator's list of what services asked of one another, and a decision on one (docs/web.md, 「System and
// organisation」, the apps tab).

const request = (state: string, firstAt: number) => ({ open: true, state, approval: true, firstAt, added: false, named: false });
const line = (object: string, asked: ReturnType<typeof request> | null) => ({ subject: "service:helper", relation: "editor", object, why: "why", actsForPeople: false, request: asked });

const service = standIn(
  "WEB_SERVER",
  (asked) =>
    asked.method === "PUT"
      ? new Response(null, { status: 204 })
      : answer({ services: [{ service: "helper", relations: [line("helper/own:root", null), line("target/given:root", request("given", 2)), line("target/waiting:root", request("waiting", 1))] }] }),
  { headers: true }
);

test("only requests are listed, those waiting first", async () => {
  expect((await serviceRequests()).map((one) => [one.object, one.state])).toEqual([
    ["target/waiting:root", "waiting"],
    ["target/given:root", "given"]
  ]);
});

test("a decision is put for the administrator who made it", async () => {
  const decision = { service: "helper", relation: "editor", object: "target/waiting:root", allowed: true };

  await putDecision({ name: "tester", id: 7, administrator: true }, decision);

  const put = service.asked.find((one) => one.method === "PUT")!;

  expect([put.path, put.headers?.["owner-key"], put.body]).toEqual(["/relations/designed/decisions", "7", decision]);
});
