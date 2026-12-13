import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { globalsRestoredAfter } from "../../support/globals";
import { scratchDir } from "../../support/scratch";
import { answer, standIn } from "../../support/units";

import { modelState } from "../../../apps/web/server/utils/account-service";
import { KEYED_UNITS, consoleKey, consoleKeyFile, forgetConsoleKeys } from "../../../apps/web/server/utils/console-key";
import { fail } from "../../../apps/web/server/utils/fail";
import { noSignInLines, noSignInRoutes, relayNoSignIn } from "../../../apps/web/server/utils/opened-routes";
import { unitAt, unitFetch, unitHeaders } from "../../../apps/web/server/utils/units";

// What Nitro would import into the module by itself.
const globals = globalThis as Record<string, unknown>;

globalsRestoredAfter(["createError", "fail"]);
globals.createError = (options: { statusCode: number; message: string }) => Object.assign(new Error(options.message), options);
globals.fail = fail;

// The console's own key stands in a file under the data root a test names; the key every call to a unit that judges
// callers by it carries as its bearer.
const root = scratchDir("bmo-console-key-");
const environment = { BMO_DATA_DIR: root };
const KEY = "console-key-value";
const FILE = consoleKeyFile(environment);

function keep(text: string): void {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, text);
}

const heldDataRoot = process.env.BMO_DATA_DIR;

process.env.BMO_DATA_DIR = root;

afterAll(() => {
  if (heldDataRoot === undefined) delete process.env.BMO_DATA_DIR;
  else process.env.BMO_DATA_DIR = heldDataRoot;
  forgetConsoleKeys();
});

beforeEach(() => {
  forgetConsoleKeys();
  keep(`${KEY}\n`);
});

describe("the console's key", () => {
  test("it stands in the identity file of the data root and is read without its line end", () => {
    expect(FILE).toBe(join(root, "env/identity/web.token"));
    expect(consoleKey(environment)).toBe(KEY);
  });

  test("it is read once per process: a key found stays while the file changes", () => {
    expect(consoleKey(environment)).toBe(KEY);

    keep("another-key\n");

    expect(consoleKey(environment)).toBe(KEY);
  });

  test("a file that stands nowhere or holds nothing is no key", () => {
    keep("  \n");

    expect(consoleKey(environment)).toBeNull();
    expect(consoleKey({ BMO_DATA_DIR: join(root, "nowhere") })).toBeNull();
  });
});

describe("the bearer a unit is called with", () => {
  test("a unit that judges callers by key gets the console's key, whatever token its setting names", () => {
    for (const name of KEYED_UNITS) {
      expect(unitAt(name, { ...environment, [`${name}_ADDRESS`]: "http://[::1]:1", [`${name}_TOKEN`]: "old-token" })?.token).toBe(KEY);
    }
  });

  test("the face service judges the console by its key", () => {
    expect(unitAt("FACE", { ...environment, FACE_ADDRESS: "http://[::1]:1", FACE_TOKEN: "face-token" })?.token).toBe(KEY);
  });

  test("any other unit keeps the token its setting names", () => {
    expect(unitAt("UNLISTED", { ...environment, UNLISTED_ADDRESS: "http://[::1]:1", UNLISTED_TOKEN: "unlisted-token" })?.token).toBe("unlisted-token");
    expect(unitAt("UNLISTED", { ...environment, UNLISTED_ADDRESS: "http://[::1]:1" })?.token).toBeNull();
  });

  test("the unit's setting token is the bearer only where the key's file stands nowhere", () => {
    expect(unitAt("AGENCY", { BMO_DATA_DIR: join(root, "nowhere"), AGENCY_ADDRESS: "http://[::1]:1", AGENCY_TOKEN: "old-token" })?.token).toBe("old-token");
  });

  test("the account service is called with its own bearer and the key beside it", () => {
    const service = unitAt("WEB_SERVER", { ...environment, WEB_SERVER_ADDRESS: "http://[::1]:1", WEB_SERVER_TOKEN: "server-token" });

    expect(service).not.toBeNull();
    expect(unitHeaders(service!)).toEqual({ Authorization: "Bearer server-token", "Caller-Key": KEY });
  });

  test("a unit that is not the account service carries no Caller-Key", () => {
    expect(unitHeaders(unitAt("AGENCY", { ...environment, AGENCY_ADDRESS: "http://[::1]:1" })!)).toEqual({ Authorization: `Bearer ${KEY}` });
  });
});

describe("what goes over the wire", () => {
  const agency = standIn("AGENCY", () => answer({ ok: true }), { headers: true });
  const unlisted = standIn("UNLISTED", () => answer({ ok: true }), { headers: true });
  const refusing = standIn("JOB", () => answer({ error: `no, ${KEY}` }, 403), { headers: true });
  const accounts = standIn("WEB_SERVER", () => answer({ inForce: true }), { headers: true });

  test("a call to a keyed unit carries the key as its bearer", async () => {
    await unitFetch("AGENCY", "/agents");

    expect(agency.asked.at(-1)?.headers?.authorization).toBe(`Bearer ${KEY}`);
  });

  test("a call to an unkeyed unit carries its own token and never the key", async () => {
    await unitFetch("UNLISTED", "/servers");

    expect(unlisted.asked.at(-1)?.headers?.authorization).toBe("Bearer stand-in-unlisted");
    expect(JSON.stringify(unlisted.asked.at(-1)?.headers)).not.toContain(KEY);
  });

  test("a call to the account service carries Caller-Key beside its bearer", async () => {
    expect(await modelState()).not.toBeNull();

    const headers = accounts.asked.at(-1)?.headers;

    expect(headers?.["caller-key"]).toBe(KEY);
    expect(headers?.authorization).toBe(`Bearer ${process.env.WEB_SERVER_TOKEN}`);
  });

  test("a unit's refusal reaches the caller without the key", async () => {
    const error = await unitFetch("JOB", "/items").catch((thrown: Error) => thrown);

    expect(refusing.asked[0]?.headers?.authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.stringify({ message: (error as Error).message, data: (error as { data?: unknown }).data })).not.toContain(KEY);
  });
});

describe("the calls the console takes with no sign-in", () => {
  const OWN_OBJECT = /^web\/[a-z0-9_-]+:[A-Za-z0-9_:*-]+$/;

  test("each stands by public:anyone or a link, on an object of the console's own namespace", () => {
    for (const route of [...noSignInRoutes, ...Object.values(relayNoSignIn)]) {
      expect(["public:anyone", "link"]).toContain(route.subject);
      expect(route.object).toMatch(OWN_OBJECT);
    }
  });

  test("only the public:anyone lines are declared, each a viewer: a link is made at run time", () => {
    const lines = noSignInLines();

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((line) => line.subject === "public:anyone" && line.relation === "viewer")).toBe(true);
  });

  // The repository's root relations.toml declares the console's lines; where it stands, every line the code declares for
  // a call with no sign-in stands in it, subject, relation and object alike.
  const declared = join(import.meta.dir, "../../../../relations.toml");

  test.skipIf(!existsSync(declared))("every public:anyone line the code declares for a call with no sign-in stands in relations.toml", () => {
    const parsed = Bun.TOML.parse(readFileSync(declared, "utf8")) as { relation?: { subject: string; relation: string; object: string }[] };
    const written = new Set((parsed.relation ?? []).map((line) => `${line.subject} ${line.relation} ${line.object}`));

    for (const line of noSignInLines()) expect({ line, written: written.has(`${line.subject} ${line.relation} ${line.object}`) }).toEqual({ line, written: true });
  });
});
