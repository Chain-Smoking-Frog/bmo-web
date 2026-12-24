import { afterAll, expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { reportUnfit } from "../../../apps/web/server/utils/bundle-misfit";
import { attachBundles } from "../../../apps/web/server/utils/console-manifests";
import { manifestOf } from "../../support/console-manifest";

import type { MisfitHands } from "../../../apps/web/server/utils/bundle-misfit";
import type { PushPayload } from "../../../apps/web/shared/types";

// A browser's report that a unit's screen did not open, judged by the server from the bundle itself: the
// administrators alone are rung, once, and only where something is lacking (docs/web.md, 「Screens a unit brings」).

const scratch = mkdtempSync(join(tmpdir(), "bundle-misfit-"));
const offersFile = join(scratch, "console-offers.json");
const unit = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: (request) => new Response(new URL(request.url).pathname.startsWith("/lacking") ? 'import{ref,GONE}from"vue";' : 'import{ref}from"vue";')
});
const quiet = [spyOn(console, "warn").mockImplementation(() => {}), spyOn(console, "error").mockImplementation(() => {})];

writeFileSync(offersFile, JSON.stringify({ vue: ["ref"] }));
attachBundles(
  ["lacking", "fitting"].map((name) => ({ manifest: manifestOf(name, { bundle: `/${name}/bundle.js` }), unit: { address: `http://127.0.0.1:${unit.port}`, token: null }, words: {} }))
);

afterAll(() => {
  attachBundles([]);
  for (const spy of quiet) spy.mockRestore();
  void unit.stop(true);
  rmSync(scratch, { recursive: true, force: true });
});

const rung: { payload: PushPayload; heard: string[] }[] = [];
const hands: MisfitHands = {
  reader: "member",
  opens: async () => true,
  base: "/",
  offersFile,
  hearers: { hears: async (login, readers) => "role" in readers && readers.role === "administrator" && login === "boss" },
  ring: async (payload, _, hears) => {
    const heard: string[] = [];

    for (const login of ["boss", "member"]) if (await hears!(login)) heard.push(login);

    rung.push({ payload, heard });

    return { sent: heard.length, gone: 0 };
  }
};

test("a screen that fits, a name no screen bears and a screen the reader may not open ring nobody", async () => {
  await reportUnfit("fitting", hands);
  await reportUnfit("nothing", hands);
  await reportUnfit("lacking", { ...hands, opens: async () => false });

  expect(rung).toEqual([]);
});

test("a screen taking what the console lacks rings the administrators alone, once, naming the unit and the name", async () => {
  await reportUnfit("lacking", hands);
  await reportUnfit("lacking", hands);

  expect(rung.map(({ heard }) => heard)).toEqual([["boss"]]);
  expect(rung[0]!.payload.body).toContain("lacking");
  expect(rung[0]!.payload.body).toContain("vue#GONE");
});
