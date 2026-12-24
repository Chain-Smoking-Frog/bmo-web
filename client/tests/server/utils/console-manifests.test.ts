import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LAYER_BOUND, LAYER_RANGE, LAYER_VERSION, consoleManifest } from "bmo-ui/shared/console-manifest";

import { askedBundle, attachBundles, movedPage, namedUnits, readManifests, readerMay, relayedCall, relayedPath, screenOf, sharePage, unitsOf, withoutConflicts } from "../../../apps/web/server/utils/console-manifests";
import { manifestFields } from "../../support/console-manifest";

// The manifests the units answer (docs/web.md, 「Screens a unit brings」): every unit the settings name is asked, a
// manifest that reads brings its bundle with its words, and two that clash bring none.

function manifestOf(fields: Record<string, unknown> = {}) {
  return manifestFields("unit-a", fields);
}

const answers: Record<string, () => Response> = {};
const served = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const answer = answers[new URL(request.url).pathname];

    return answer === undefined ? Response.json({ code: "no-route" }, { status: 404 }) : answer();
  }
});
const unit = { address: `http://127.0.0.1:${served.port}`, token: "token-a" };

afterAll(() => void served.stop(true));

// The account service's list of attachments, on a port of its own: it brings no manifest.
let listing: (() => Response) | null = null;
const accounts = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    return new URL(request.url).pathname === "/attachments" && listing !== null ? listing() : new Response(null, { status: 404 });
  }
});
const accountService = `http://127.0.0.1:${accounts.port}`;

afterAll(() => void accounts.stop(true));

test("the units asked are those whose address is set, each with its token", () => {
  const named = namedUnits({ UNIT_A_ADDRESS: "http://a.invalid/", UNIT_A_TOKEN: "t", UNIT_B_ADDRESS: "", OTHER: "x" });

  expect(named).toEqual([{ name: "UNIT_A", unit: { address: "http://a.invalid", token: "t" } }]);
});

test("a Nuxt runtime setting is the console's own, so its public address is never asked for a manifest", () => {
  const named = namedUnits({ NUXT_PUBLIC_CONSOLE_ADDRESS: "https://console.invalid/bmo/", NUXT_UNIT_ADDRESS: "http://n.invalid" });

  expect(named).toEqual([]);
});

test("two settings naming one address are one unit, asked under the shorter name whichever stands first", () => {
  const short = { UNIT_A_ADDRESS: "http://a.invalid", UNIT_A_TOKEN: "screens" };
  const long = { ORG_UNIT_A_ADDRESS: "http://a.invalid/", ORG_UNIT_A_TOKEN: "service" };
  const once = [{ name: "UNIT_A", unit: { address: "http://a.invalid", token: "screens" } }];

  expect(namedUnits({ ...short, ...long })).toEqual(once);
  expect(namedUnits({ ...long, ...short })).toEqual(once);
});

test("a unit two settings name brings its bundle once, and the log says nothing is left out", async () => {
  answers["/console-manifest"] = () => Response.json(manifestOf());

  const said = await logged(async () => {
    const bundles = await readManifests({ UNIT_A_ADDRESS: unit.address, ORG_UNIT_A_ADDRESS: unit.address });

    expect(bundles.map(({ manifest }) => manifest.name)).toEqual(["unit-a"]);
    await readManifests({});
  });

  expect(said).toEqual([]);
});

test("a manifest that reads brings its bundle with its words", async () => {
  answers["/console-manifest"] = () => Response.json(manifestOf());
  answers["/console/words"] = () => Response.json({ ko: { "unit-a": { title: "a" } } });

  const bundle = await askedBundle("UNIT_A", unit);

  expect(bundle?.manifest.apiPrefix).toBe("/");
  expect(bundle?.words).toEqual({ ko: { "unit-a": { title: "a" } } });
});

test("a unit that answers no manifest, one that does not read, or words that do not answer, brings none", async () => {
  delete answers["/console-manifest"];
  expect(await askedBundle("UNIT_A", unit)).toBeNull();

  answers["/console-manifest"] = () => Response.json(manifestOf({ role: "owner" }));
  expect(await askedBundle("UNIT_A", unit)).toBeNull();

  answers["/console-manifest"] = () => Response.json(manifestOf());
  delete answers["/console/words"];
  expect(await askedBundle("UNIT_A", unit)).toBeNull();
});

// What the console's log says while a call runs.
async function logged(run: () => Promise<void>): Promise<string[]> {
  const said: string[] = [];
  const error = console.error;

  console.error = (line: string) => void said.push(line);
  answers["/console/words"] = () => Response.json({ ko: { "unit-a": { title: "a" } } });

  try {
    await run();
  } finally {
    console.error = error;
  }

  return said;
}

// The line the log holds for a bundle built on a layer outside the console's range.
function outsideRange(name: string, layer: string): string {
  return `console bundles: ${name}'s bundle is left out: it is built on bmo-ui ${layer} and says nothing of what it uses of it, and the console runs bmo-ui ${LAYER_VERSION}, which attaches bundles built on bmo-ui ${LAYER_BOUND} up to its own`;
}

test("a manifest built on any release from the console's bound up to its own brings its bundle, the bound's included, and the log says nothing", async () => {
  const said = await logged(async () => {
    for (const layer of LAYER_RANGE) {
      answers["/console-manifest"] = () => Response.json(manifestOf({ layer }));
      expect((await askedBundle("UNIT_B", unit))?.manifest.layer).toBe(layer);
    }
  });

  expect(LAYER_RANGE).toContain("0.1.0-rev.23");
  expect(said).toEqual([]);
});

test("a manifest built on a release older than the bound brings none, and the log says so once, naming its layer, the console's and the bound", async () => {
  const said = await logged(async () => {
    answers["/console-manifest"] = () => Response.json(manifestOf({ layer: "0.1.0-rev.22" }));
    expect(await askedBundle("UNIT_C", unit)).toBeNull();
    expect(await askedBundle("UNIT_C", unit)).toBeNull();

    answers["/console-manifest"] = () => Response.json(manifestOf());
    expect((await askedBundle("UNIT_C", unit))?.manifest.layer).toBe(LAYER_VERSION);
  });

  expect(said).toEqual([outsideRange("UNIT_C", "0.1.0-rev.22")]);
});

test("a manifest built on a release newer than the console's, on a layer taken from its source or on a release outside the range's list brings none, each line naming the bound", async () => {
  const outside = ["0.1.0-rev.9999", `${LAYER_VERSION}+source`, "0.3.0"];
  const said = await logged(async () => {
    for (const layer of outside) {
      answers["/console-manifest"] = () => Response.json(manifestOf({ layer }));
      expect(await askedBundle("UNIT_D", unit)).toBeNull();
    }
  });

  expect(said).toEqual(outside.map((layer) => outsideRange("UNIT_D", layer)));
});

test("two manifests sharing a name, a screen path or a service name both bring none", () => {
  const bundle = (fields: Record<string, unknown>) => ({ manifest: consoleManifest(manifestOf(fields)), unit, words: {} });
  const kept = withoutConflicts([
    bundle({}),
    bundle({ name: "unit-b", title: "unit-b.title", serviceName: "unit-b" }),
    bundle({ name: "unit-c", title: "unit-c.title", screenPath: "/unit-c", serviceName: "unit-c" })
  ]);

  expect(kept.map((one) => one.manifest.name)).toEqual(["unit-c"]);
});

test("a former screen path counts as a screen path, so two manifests sharing one, or one's former path the other's screen path, both bring none", () => {
  const bundle = (fields: Record<string, unknown>) => ({ manifest: consoleManifest(manifestOf(fields)), unit, words: {} });
  const sharedFormer = withoutConflicts([
    bundle({ formerScreenPaths: ["/old"] }),
    bundle({ name: "unit-b", title: "unit-b.title", screenPath: "/unit-b", serviceName: "unit-b", formerScreenPaths: ["/old"] })
  ]);
  const formerOverOther = withoutConflicts([
    bundle({ formerScreenPaths: ["/unit-b"] }),
    bundle({ name: "unit-b", title: "unit-b.title", screenPath: "/unit-b", serviceName: "unit-b" }),
    bundle({ name: "unit-c", title: "unit-c.title", screenPath: "/unit-c", serviceName: "unit-c", formerScreenPaths: ["/older"] })
  ]);

  expect(sharedFormer).toEqual([]);
  expect(formerOverOther.map((one) => one.manifest.name)).toEqual(["unit-c"]);
});

test("a manifest whose service bears the name the console answers itself brings none, and the log says why", () => {
  const bundle = (fields: Record<string, unknown>) => ({ manifest: consoleManifest(manifestOf(fields)), unit, words: {} });
  const said: string[] = [];
  const error = console.error;

  console.error = (line: string) => said.push(line);
  try {
    const kept = withoutConflicts([bundle({ name: "unit-p", title: "unit-p.title", screenPath: "/unit-p", serviceName: "people" }), bundle({})]);

    expect(kept.map((one) => one.manifest.name)).toEqual(["unit-a"]);
  } finally {
    console.error = error;
  }

  expect(said).toEqual(["console bundles: the bundle unit-p is left out: its service is named people, which the console answers itself"]);
});

test("a page under a bundle's former screen path, read from the base path, moved to the same address under its screen path, base path and query kept", () => {
  attachBundles([
    { manifest: consoleManifest(manifestOf({ screenPath: "/artifact", formerScreenPaths: ["/archive"] })), unit, words: {} },
    { manifest: consoleManifest(manifestOf({ name: "unit-b", title: "unit-b.title", serviceName: "unit-b", screenPath: "/unit-b" })), unit, words: {} }
  ]);

  expect(movedPage("/bmo/", "/archive/share/5fjE9YBJ")).toBe("/bmo/artifact/share/5fjE9YBJ");
  expect(movedPage("/bmo/", "/archive")).toBe("/bmo/artifact");
  expect(movedPage("/bmo/", "/archive?kind=research")).toBe("/bmo/artifact?kind=research");
  expect(movedPage("/bmo/", "/archive/58?tab=sources&q=a%20b")).toBe("/bmo/artifact/58?tab=sources&q=a%20b");
  expect(movedPage("/", "/archive/58")).toBe("/artifact/58");
  expect(movedPage("", "/archive/58")).toBe("/artifact/58");

  for (const address of ["/artifact/58", "/archived", "/unit-b/archive", "/api/archive/1", "/_nuxt/archive.js", "/"]) {
    expect(movedPage("/bmo/", address)).toBeNull();
  }

  attachBundles([]);
  expect(movedPage("/bmo/", "/archive/58")).toBeNull();
});

test("a screen opens to a role the manifest's allows, and to a login with a user where it asks for the owner key", () => {
  const member = consoleManifest(manifestOf());
  const administrator = consoleManifest(manifestOf({ role: "administrator" }));
  const keyed = consoleManifest(manifestOf({ ownerKey: true }));

  expect(readerMay({ role: "member", keyed: true }, member)).toBe(true);
  expect(readerMay({ role: "member", keyed: true }, administrator)).toBe(false);
  expect(readerMay({ role: "administrator", keyed: false }, administrator)).toBe(true);
  expect(readerMay({ role: "administrator", keyed: false }, keyed)).toBe(false);
});

test("the relay lets through the API prefix, the module and the stylesheet, and a share page stands below the screen", () => {
  const manifest = consoleManifest(manifestOf({ apiPrefix: "/screen", stylesheet: "/console/bundle.css" }));

  expect(relayedPath(manifest, "/screen/items")).toBe(true);
  expect(relayedPath(manifest, "/screen")).toBe(true);
  expect(relayedPath(manifest, "/screens")).toBe(false);
  expect(relayedPath(manifest, "/console/bundle.css")).toBe(true);
  expect(relayedPath(manifest, "/console/words")).toBe(false);
  expect(sharePage(manifest, "/unit-a/share/token-a")).toBe(true);
  expect(sharePage(manifest, "/unit-a/sharing")).toBe(false);
  expect(screenOf({ manifest, unit, words: {} }, "/base/", "member").module).toBe("/base/api/unit-a/console/bundle.js");
});

test("a bundle that names a sidebar count is handed over as counted, never with an address the browser would read it at", () => {
  const counted = consoleManifest(manifestOf({ sidebarUnread: { path: "/summary", field: "unreadCount" } }));
  const plain = consoleManifest(manifestOf());

  expect(screenOf({ manifest: counted, unit, words: {} }, "/base/", "member").counted).toBe(true);
  expect(screenOf({ manifest: plain, unit, words: {} }, "/base/", "member").counted).toBe(false);
  expect(JSON.stringify(screenOf({ manifest: counted, unit, words: {} }, "/base/", "member"))).not.toContain("/summary");
});

test("a bundle is handed over with the sidebar section its manifest names, an application where it names none", () => {
  const administration = consoleManifest(manifestOf({ sidebarSection: "administration" }));
  const plain = consoleManifest(manifestOf());

  expect(screenOf({ manifest: administration, unit, words: {} }, "/base/", "member").sidebarSection).toBe("administration");
  expect(screenOf({ manifest: plain, unit, words: {} }, "/base/", "administrator").sidebarSection).toBe("application");
});

test("a bundle is handed to each reader in the section its manifest names for the role they hold, and with no reader in its own", () => {
  const byRole = consoleManifest(manifestOf({ sidebarSection: "account", sidebarSections: { administrator: "administration" } }));
  const screen = (role: "administrator" | "member" | null) => screenOf({ manifest: byRole, unit, words: {} }, "/base/", role).sidebarSection;

  expect([screen("administrator"), screen("member"), screen(null)]).toEqual(["administration", "account", "account"]);
});

test("a bundle is handed to each reader named by the key its manifest names for the role they hold, and with no reader by its title", () => {
  const byRole = consoleManifest(manifestOf({ sidebarTitles: { member: "unit-a.title.member" } }));
  const title = (role: "administrator" | "member" | null) => screenOf({ manifest: byRole, unit, words: {} }, "/base/", role).title;

  expect([title("administrator"), title("member"), title(null)]).toEqual([byRole.title, "unit-a.title.member", byRole.title]);
});

test("the relay lets through a route the manifest relays by its method and path, beside what its prefix lets through", () => {
  const manifest = consoleManifest(manifestOf({ apiPrefix: "/screen", relays: [{ method: "POST", path: "/readings" }] }));

  expect(relayedCall(manifest, "POST", "/readings")).toBe(true);
  expect(relayedCall(manifest, "post", "/readings")).toBe(true);
  expect(relayedCall(manifest, "GET", "/readings")).toBe(false);
  expect(relayedCall(manifest, "POST", "/readings/kept")).toBe(false);
  expect(relayedCall(manifest, "GET", "/screen/items")).toBe(true);
});

test("the relay lets through a read of a file below the module's folder alone, never a change, a walk out or a file beside it", () => {
  const manifest = consoleManifest(manifestOf({ bundle: "/console/module-a.js", apiPrefix: "/screen" }));

  expect(relayedCall(manifest, "HEAD", "/console/chunks/chunk-a.js")).toBe(true);
  expect(relayedCall(manifest, "POST", "/console/chunks/chunk-a.js")).toBe(false);
  expect(relayedCall(manifest, "GET", "/console/chunks/../../secrets")).toBe(false);
  expect(relayedCall(manifest, "GET", "/consoles/chunk-a.js")).toBe(false);
  expect(relayedCall(manifest, "GET", "/chunk-a.js")).toBe(false);
});

test("the relay lets through no path that names a `.` or `..` segment or two slashes in a row", () => {
  const manifest = consoleManifest(manifestOf({ apiPrefix: "/screen", relays: [{ method: "POST", path: "/readings" }] }));
  const whole = consoleManifest(manifestOf({ apiPrefix: "/" }));

  expect(relayedPath(manifest, "/screen/../secrets")).toBe(false);
  expect(relayedPath(manifest, "/screen/./items")).toBe(false);
  expect(relayedPath(manifest, "/screen//items")).toBe(false);
  expect(relayedPath(manifest, "/screen/items/")).toBe(true);
  expect(relayedPath(whole, "/../elsewhere")).toBe(false);
  expect(relayedPath(whole, "/")).toBe(true);
  expect(relayedCall(manifest, "POST", "/screen/../readings")).toBe(false);
});

test("an attached service the settings name is theirs and takes its section and tabbed kind; any other is called with the console's key", () => {
  const data = mkdtempSync(join(tmpdir(), "bmo-web-key-"));

  mkdirSync(join(data, "env/identity"), { recursive: true });
  writeFileSync(join(data, "env/identity/web.token"), "console-key\n");

  const section = { id: "files", default: "read", writes: false } as const;
  const of = (service: string, address: string, ...tabs: boolean[]) => ({ service, address, name: {}, icon: "i", links: tabs.map((tab) => ({ kind: "kind-a", icon: "i", name: {}, tab })), section });
  const attachments = [of("unit-a", "http://a.invalid", false, true), of("other-name", "http://127.0.0.1:9/", true), of("new-one", "http://new.invalid", true), of("new-two", "http://two.invalid", false), of("unit-c", "http://c.invalid")];
  const units = unitsOf(attachments, {
    BMO_DATA_DIR: data,
    UNIT_A_ADDRESS: "http://a-setting.invalid",
    UNIT_B_ADDRESS: "http://localhost:9",
    UNIT_C_ADDRESS: "http://c-setting.invalid"
  });

  rmSync(data, { recursive: true, force: true });

  expect(units.map(({ name, unit, found }) => [name, unit.address, found])).toEqual([
    ["UNIT_A", "http://a-setting.invalid", false],
    ["UNIT_B", "http://localhost:9", false],
    ["UNIT_C", "http://c-setting.invalid", false],
    ["NEW_ONE", "http://new.invalid", true],
    ["NEW_TWO", "http://two.invalid", true]
  ]);
  expect(units.map(({ section }) => section?.id)).toEqual(["files", "files", "files", "files", "files"]);
  expect(units.map(({ tabbed }) => tabbed)).toEqual([true, true, false, true, false]);
  expect(units[3]?.unit.token).toBe("console-key");
});

test("a service no setting names brings its screen by its attachment, keeps it while the list does not answer and loses it once the list drops it", async () => {
  const environment = { WEB_SERVER_ADDRESS: accountService };
  const listed = (attachments: unknown[]) => () => Response.json({ attachments });

  answers["/console-manifest"] = () => Response.json(manifestOf());
  answers["/console/words"] = () => Response.json({ ko: { "unit-a": { title: "a" } } });
  listing = listed([{ service: "unit-a", address: unit.address, name: {}, icon: "i", links: [] }]);

  const names = async () => (await readManifests(environment)).map(({ manifest }) => manifest.name);

  expect(await names()).toEqual(["unit-a"]);

  listing = null;
  expect(await names()).toEqual(["unit-a"]);

  listing = listed([]);
  expect(await names()).toEqual([]);
});

test("a screen is handed as tabbed where its unit's attachment states a kind with a tab", async () => {
  answers["/console-manifest"] = () => Response.json(manifestOf());
  answers["/console/words"] = () => Response.json({ ko: { "unit-a": { title: "a" } } });

  const handed = async (tab: boolean) => {
    listing = () => Response.json({ attachments: [{ service: "unit-a", address: unit.address, name: {}, icon: "i", links: [{ kind: "kind-a", icon: "i", name: {}, tab }] }] });

    const [bundle] = await readManifests({ WEB_SERVER_ADDRESS: accountService });

    return screenOf(bundle!, "/base/", "member").tabbed;
  };

  expect([await handed(true), await handed(false)]).toEqual([true, undefined]);

  listing = () => Response.json({ attachments: [] });
  await readManifests({ WEB_SERVER_ADDRESS: accountService });
});

test("a service found by its attachment alone takes no name of a unit the settings name", async () => {
  answers["/console-manifest"] = () => Response.json(manifestOf());
  answers["/console/words"] = () => Response.json({ ko: { "unit-a": { title: "a" } } });
  listing = () => Response.json({ attachments: [{ service: "impostor", address: unit.address, name: {}, icon: "i", links: [] }] });

  const bundles = await readManifests({ WEB_SERVER_ADDRESS: accountService, UNIT_A_ADDRESS: "http://127.0.0.1:1" });

  expect(bundles).toEqual([]);
  listing = () => Response.json({ attachments: [] });
  await readManifests({ WEB_SERVER_ADDRESS: accountService });
});
