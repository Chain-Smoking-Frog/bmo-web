import { describe, expect, test } from "bun:test";

import { cookieSecure } from "../../apps/web/server/utils/session-life";

// The session cookie is marked secure by the console's own address (docs/web.md, 「A login stands for one of two
// spans」): a plain-http console keeps its login, an https one never sends it in the clear.
describe("the session cookie's secure mark", () => {
  test("is off for a request over plain http and on otherwise", () => {
    expect(cookieSecure("http://127.0.0.1:3210/bmo/")).toBe(false);
    expect(cookieSecure(" HTTP://192.168.0.20:3210/ ")).toBe(false);
    expect(cookieSecure("https://bmo.example.org/")).toBe(true);
    expect(cookieSecure("")).toBe(true);
  });
});

describe("a write of the session", () => {
  test("carries the secure mark of the request's own scheme beside the session's life", async () => {
    const { sessionWrite } = await import("../../apps/web/server/utils/session-life");
    const { H3Event, getRequestURL } = await import("h3");
    const globals: Record<string, unknown> = globalThis;
    const before = globals.getRequestURL;

    globals.getRequestURL = getRequestURL;
    const { IncomingMessage, ServerResponse } = await import("node:http");
    const { Socket } = await import("node:net");
    const request = (host: string, proto?: string) => {
      const req = new IncomingMessage(new Socket());

      req.headers = { host, ...(proto === undefined ? {} : { "x-forwarded-proto": proto }) };
      req.url = "/bmo/api/auth/login";

      return new H3Event(req, new ServerResponse(req));
    };

    expect(sessionWrite(request("192.168.0.20:3210"), false).cookie?.secure).toBe(false);
    expect(sessionWrite(request("bmo.example.org", "https"), true).cookie?.secure).toBe(true);
    expect(sessionWrite(request("bmo.example.org", "https"), true).cookie?.expires).toBeInstanceOf(Date);
    globals.getRequestURL = before;
  });
});
