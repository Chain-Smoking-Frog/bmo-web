import { afterAll, describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";

import type { RouteEvent } from "../../support/nitro";

// What another server of a shared room asks is handed to the receiver at the path its signature covers, its body and
// signature as they came and the console's token never with it, and the receiver's answer handed back.

const heard: { method: string; path: string; authorization: string | null; body: string }[] = [];

const receiver = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;

    heard.push({ method: request.method, path, authorization: request.headers.get("authorization"), body: await request.text() });

    return path === "/federation/v1/server"
      ? Response.json({ name: "server-a" })
      : Response.json({ code: "federation-rate" }, { status: 429, headers: { "retry-after": "60" } });
  }
});

process.env.RECEIVER_ADDRESS = `http://127.0.0.1:${receiver.port}`;
process.env.RECEIVER_TOKEN = "receiver-token-a";

afterAll(async () => {
  await receiver.stop(true);
  delete process.env.RECEIVER_ADDRESS;
  delete process.env.RECEIVER_TOKEN;
});

const put = await routeOf<Response>(import("../../../apps/web/server/api/federation/v1/[...path].put"));
const published = await routeOf<Response>(import("../../../apps/web/server/routes/.well-known/bmo-federation.get"));

const BODY = '{"events": [ ]}';

function request(path: string, headers: Record<string, string> = {}): RouteEvent {
  return { method: "PUT", headers, params: { path }, rawBody: Buffer.from(BODY) };
}

describe("another server's request", () => {
  test("is handed on with its own signature and body, and answered as the receiver answered", async () => {
    const answer = await put(request("events", { authorization: "BMO-Federation sig=a", "content-type": "application/json" }));

    expect({ status: answer.status, retry: answer.headers.get("retry-after") }).toEqual({ status: 429, retry: "60" });
    expect(heard.at(-1)).toEqual({ method: "PUT", path: "/federation/v1/events", authorization: "BMO-Federation sig=a", body: BODY });
  });

  test("unsigned, goes on with no token of the console's", async () => {
    await put(request("events"));

    expect(heard.at(-1)?.authorization).toBeNull();
  });

  test("walking out of the federation's paths is refused and handed to nobody", async () => {
    const before = heard.length;

    expect((await asked(put, request("../health"))).status).toBe(400);
    expect(heard.length).toBe(before);
  });

  test("past the receiver's bound is refused 413 and handed to nobody", async () => {
    const before = heard.length;

    expect((await asked(put, request("events", { "content-length": String(9 * 1024 * 1024) }))).status).toBe(413);
    expect(heard.length).toBe(before);
  });

  test("for the key document at the server's well-known address is answered by the receiver's", async () => {
    const answer = await published({ method: "GET", headers: {} });

    expect(await answer.json()).toEqual({ name: "server-a" });
    expect(heard.at(-1)?.path).toBe("/federation/v1/server");
  });
});
