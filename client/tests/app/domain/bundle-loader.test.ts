import { afterAll, beforeAll, expect, mock, spyOn, test } from "bun:test";
import { createMemoryHistory, createRouter } from "vue-router";

import type { ConsoleScreen } from "../../../apps/web/shared/console-bundles";

// Why a unit's screen did not load: its service not answering, or a bundle that was read and does not fit the
// console, which alone is reported (docs/web.md, 「Screens a unit brings」).

mock.module("#console-shared", () => ({ shared: { vue: async () => ({ ref: 1 }) } }));

const { openScreen, screenUnfit } = await import("../../../apps/web/app/domain/console-screens");

const globals = globalThis as unknown as Record<string, unknown>;
const held = { window: globals.window, $fetch: globals.$fetch };
const reported: unknown[] = [];
// What each bundle's module answers, by the screen's name; none is a connection that breaks.
const served: Record<string, Response> = {
  gone: new Response(null, { status: 404 }),
  lacking: new Response('import{GONE}from"vue";export default{routes:[],needs:GONE}'),
  unshared: new Response('import"elsewhere";export default{routes:[]}')
};
let fetching: { mockRestore: () => void };

beforeAll(() => {
  globals.window = { location: { href: "http://console.invalid/" } };
  globals.$fetch = async (_: string, asked: { body: unknown }) => void reported.push(asked.body);
  fetching = spyOn(globalThis, "fetch").mockImplementation((async (address: string) => {
    const answer = served[new URL(address).pathname.slice(1)];

    if (answer === undefined) throw new TypeError("connection refused");

    return answer.clone();
  }) as unknown as typeof fetch);
});

afterAll(() => {
  fetching.mockRestore();
  Object.assign(globals, held);
});

async function unfitAfterFailing(name: string): Promise<boolean> {
  const screen = { name, screenPath: `/${name}`, module: `/${name}`, stylesheet: null } as ConsoleScreen;
  const router = createRouter({ history: createMemoryHistory(), routes: [] });

  await expect(openScreen(router, screen, async () => null)).rejects.toThrow();

  return screenUnfit(screen);
}

test("a module answered 404, or not at all, is the service not answering, and nothing is reported", async () => {
  expect([await unfitAfterFailing("gone"), await unfitAfterFailing("refused")]).toEqual([false, false]);
  expect(reported).toEqual([]);
});

test("a name the console lacks, or a path it does not share, does not fit, and each is reported by its screen", async () => {
  expect([await unfitAfterFailing("lacking"), await unfitAfterFailing("unshared")]).toEqual([true, true]);
  expect(reported).toEqual([
    { kind: "screen-unfit", screen: "lacking" },
    { kind: "screen-unfit", screen: "unshared" }
  ]);
});
