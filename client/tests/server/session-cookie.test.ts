import { describe, expect, test } from "bun:test";

import { cookieSecure } from "../../apps/web/server/utils/session-life";

// The session cookie is marked secure by the console's own address (docs/web.md, 「A login stands for one of two
// spans」): a plain-http console keeps its login, an https one never sends it in the clear.
describe("the session cookie's secure mark", () => {
  test("is off for a console served over plain http and on otherwise", () => {
    expect(cookieSecure("http://127.0.0.1:3210/bmo/")).toBe(false);
    expect(cookieSecure(" HTTP://192.168.0.20:3210/ ")).toBe(false);
    expect(cookieSecure("https://bmo.example.org/")).toBe(true);
    expect(cookieSecure("")).toBe(true);
  });
});
