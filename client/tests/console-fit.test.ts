import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { manifestFields } from "./support/console-manifest";

// The fit program as a deployment runs it, bundled and run beside its offers: how it ends and what it says for
// each way a unit's screen stands (docs/web.md, 「Screens a unit brings」).

const scratch = mkdtempSync(join(tmpdir(), "console-fit-"));
const program = join(scratch, "fit.js");
const TOKEN = "stand-in-token";
const servers: { stop: (now: boolean) => unknown }[] = [];

beforeAll(async () => {
  const built = await Bun.build({ entrypoints: [new URL("../apps/web/scripts/console-fit.ts", import.meta.url).pathname], target: "bun" });

  expect(built.success).toBe(true);
  await Bun.write(program, built.outputs[0]!);
  writeFileSync(join(scratch, "offers.json"), JSON.stringify({ vue: ["ref"] }));
});

afterAll(() => {
  for (const server of servers) void server.stop(true);
  rmSync(scratch, { recursive: true, force: true });
});

// A unit whose screen's module is `source`, its manifest built on the console's own layer with `over` laid on it.
function unit(source: string | null, over: Record<string, unknown> = {}): string {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url);

      if (pathname === "/console-manifest") return Response.json(manifestFields("mail", over));
      if (pathname === "/console/words") return Response.json({});
      if (pathname === "/console/bundle.js" && source !== null && request.headers.get("owner-role") === "member") return new Response(source);

      return new Response(null, { status: 404 });
    }
  });

  servers.push(server);

  return `http://127.0.0.1:${server.port}`;
}

async function fit(args: string[], environment: Record<string, string> = {}, input = "", from = program) {
  const ran = Bun.spawn([process.execPath, from, ...args], {
    cwd: scratch,
    env: { PATH: process.env.PATH!, BMO_DATA_DIR: scratch, BMO_SOCKET_DIR: scratch, BMO_CONSOLE_FIT_WAIT_MS: "300", ...environment },
    stdin: new TextEncoder().encode(input),
    stdout: "pipe",
    stderr: "pipe"
  });
  const [out, err, code] = await Promise.all([new Response(ran.stdout).text(), new Response(ran.stderr).text(), ran.exited]);

  expect(out + err).not.toContain(TOKEN);

  return { code, lines: out.trim().split("\n").filter((line) => line !== "") };
}

const single = (address: string) => fit([], {}, JSON.stringify({ address, token: TOKEN, name: "mail" }));
// The account service as the program asks it, listing one attached unit at `address`.
function listing(address: string): string {
  const attachment = { service: "mail", address, icon: "", links: [], name: { en: "Mail" } };
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => Response.json({ attachments: [attachment] }) });

  servers.push(server);

  return `http://127.0.0.1:${server.port}`;
}

// The session bus's address stands beside the account service's in an environment and is no unit's.
const live = (address: string) => fit(["--live"], { WEB_SERVER_ADDRESS: listing(address), WEB_SERVER_TOKEN: TOKEN, DBUS_SESSION_BUS_ADDRESS: "unix:path=/nowhere" });

const FITTING = 'import{ref}from"vue";export default{routes:[]}';
const LACKING = 'import{ref,GONE}from"vue";export default{routes:[]}';

test("a screen taking only what the console offers fits, alone and among the live ones", async () => {
  const address = unit(FITTING);

  expect(await single(address)).toEqual({ code: 0, lines: [] });
  expect(await live(address)).toEqual({ code: 0, lines: ["1 screens fit this console"] });
});

test("a name the console lacks ends 1 and names the unit and the name", async () => {
  const address = unit(LACKING);

  expect(await single(address)).toEqual({ code: 1, lines: ["mail: vue offers no GONE"] });
  expect(await live(address)).toEqual({ code: 1, lines: ["mail: vue offers no GONE", "0 screens fit this console"] });
});

test("a manifest that does not read, or a screen the console would leave out, ends 1", async () => {
  for (const address of [unit(FITTING, { role: "nobody" }), unit(FITTING, { layer: "0.0.1" })]) {
    expect((await single(address)).code).toBe(1);
    expect((await live(address)).code).toBe(1);
  }
});

test("a unit that does not answer, or whose files cannot be read, is passed over live and ends 1 alone", async () => {
  const silent = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });

  servers.push(silent);

  for (const address of [`http://127.0.0.1:${silent.port}`, unit(null)]) {
    const passed = await live(address);

    expect(passed.code).toBe(0);
    expect(passed.lines[0]).toStartWith("not checked: mail: ");
    expect((await single(address)).code).toBe(1);
  }
});

test("a unit with no screens is nothing to say live", async () => {
  const bare = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response(null, { status: 404 }) });

  servers.push(bare);

  expect(await live(`http://127.0.0.1:${bare.port}`)).toEqual({ code: 0, lines: ["0 screens fit this console"] });
});

test("an environment naming no unit, or no offers beside the program, ends 2", async () => {
  expect((await fit(["--live"])).code).toBe(2);

  const lone = join(scratch, "lone");

  await Bun.write(join(lone, "fit.js"), Bun.file(program));
  expect((await fit(["--live"], { MAIL_ADDRESS: unit(FITTING) }, "", join(lone, "fit.js"))).code).toBe(2);
});
