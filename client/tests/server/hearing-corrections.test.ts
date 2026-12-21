import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../support/globals";
import { asked, routeOf } from "../support/nitro";
import { answer, standIn } from "../support/units";

import type { HearingCorrection } from "../../apps/web/shared/types";

// The hearing corrections' routes (docs/web.md, 「Settings」, the hearing section): the administrator's, listed, written
// and deleted on the voice engine.

const kept = new Map<string, string>([["cat", "hat"]]);
const row = ([heard, meant]: [string, string]) => ({ heard, meant, hitCount: 2, createdAt: 1, lastHitAt: null });

const voice = standIn("VOICE", (one) => {
  const url = new URL(one.path, "http://voice");

  if (one.method === "GET" && url.pathname === "/hearing-corrections") {
    const after = url.searchParams.get("after");
    const rest = [...kept].sort().filter(([heard]) => after === null || heard > after);

    // One row a page, so the console follows the pages to the end.
    return answer({ items: rest.slice(0, 1).map(row), more: rest.length > 1 });
  }

  const heard = decodeURIComponent(url.pathname.slice("/hearing-corrections/".length));

  if (one.method === "PUT") {
    const meant = String(one.body?.meant);

    if (meant === heard) return answer({ code: "bad-request", error: "heard and meant are the same words" }, 400);
    kept.set(heard, meant);

    return answer(row([heard, meant]));
  }

  return kept.delete(heard) ? new Response(null, { status: 204 }) : answer({ code: "not-found", error: "none" }, 404);
});

const globals: Record<string, unknown> = globalThis;
const administrator = globals.requireAdministrator;
let allowed = true;

globalsRestoredAfter(["requireAdministrator"]);
globals.requireAdministrator = async (...given: unknown[]) => {
  if (!allowed) throw Object.assign(new Error("refused"), { statusCode: 403 });

  return await (administrator as (...rest: unknown[]) => unknown)(...given);
};

const list = await routeOf<HearingCorrection[]>(import("../../apps/web/server/api/hearing-corrections.get"));
const write = await routeOf<HearingCorrection[]>(import("../../apps/web/server/api/hearing-corrections.put"));
const drop = await routeOf<HearingCorrection[]>(import("../../apps/web/server/api/hearing-corrections.delete"));

const shown = (heard: string, meant: string): HearingCorrection => ({ heard, meant, hitCount: 2 });

describe("the hearing correction routes", () => {
  test("write one, list every page of them and delete one, a row already gone being no failure", async () => {
    expect((await asked(write, { body: { heard: "red bin", meant: "red pin" } })).answer).toEqual([shown("cat", "hat"), shown("red bin", "red pin")]);
    expect(voice.asked.some((one) => one.method === "PUT" && one.path === "/hearing-corrections/red%20bin")).toBe(true);
    expect((await asked(list, {})).answer).toEqual([shown("cat", "hat"), shown("red bin", "red pin")]);
    expect((await asked(drop, { query: { heard: "cat" } })).answer).toEqual([shown("red bin", "red pin")]);
    expect((await asked(drop, { query: { heard: "cat" } })).answer).toEqual([shown("red bin", "red pin")]);
  });

  test("say the engine's refusal in the pack's sentence", async () => {
    const refused = await asked(write, { body: { heard: "dog", meant: "dog" } });

    expect(refused.status).toBe(400);
    expect(refused.message).not.toContain("same words");
  });

  test("refuse a request naming no words or a dot segment, asking the engine nothing", async () => {
    const before = voice.asked.length;

    for (const heard of [undefined, "", "  ", ".", ".."]) {
      expect((await asked(drop, { query: heard === undefined ? {} : { heard } })).status).toBe(400);
      expect((await asked(write, { body: { heard, meant: "hat" } })).status).toBe(400);
    }
    expect((await asked(write, { body: { heard: "cat" } })).status).toBe(400);
    expect(voice.asked.length).toBe(before);
  });

  test("are the administrator's alone", async () => {
    const before = voice.asked.length;

    allowed = false;
    expect((await asked(list, {})).status).toBe(403);
    expect((await asked(write, { body: { heard: "cat", meant: "hat" } })).status).toBe(403);
    expect((await asked(drop, { query: { heard: "cat" } })).status).toBe(403);
    expect(voice.asked.length).toBe(before);
    allowed = true;
  });
});
