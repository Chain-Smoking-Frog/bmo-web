import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import { wording } from "../../../apps/web/shared/wording";
import type { PlatformItems } from "../../../apps/web/shared/platform-items";

import type { RouteEvent } from "../../support/nitro";

// The apps, tools and skills of a node (docs/web.md, 「System and organisation」, the apps tab): what each reader is shown
// of what the agency lists, and whom each read is made for.

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser", "requireUserSession", "requireAdministrator"]);

const OURS = "shared-3-1-ours";
const THEIRS = "shared-5-2-theirs";
const APPS = ["app-on", "app-withheld", OURS, THEIRS];

const kind = (app: string, setting: string) => ({
  key: `app.${app}.${setting}`,
  declaredBy: "pocket",
  description: `A setting. ${app} name: What ${app} does.`,
  shape: "flag",
  choices: [],
  mode: "nearest",
  default: true,
  rules: true,
  levels: ["platform", "unit", "person"],
  unitPermission: "manage",
  personWriter: "both",
  personRaises: false
});

standIn("WEB_SERVER", (call) => {
  const path = call.path.split("?")[0]!;
  const unit = { id: 3, name: "company" };

  if (path === "/chain/kinds") return answer({ kinds: APPS.flatMap((app) => [kind(app, "offered"), kind(app, "on")]) });
  if (path === "/users/2/unit") return answer({ company: unit, unit });
  if (path === "/users/2/sections") return answer({ sections: [] });
  if (path === "/users/members") return answer({ members: [{ user: 7, name: "maker-a" }] });
  if (path === "/users") return answer({ users: [{ user: "7", name: "maker-a" }] });
  if (path === "/units/3") return answer({ id: 3, name: "company", company: unit });
  if (path === "/units/3/subtree") return answer({ code: "forbidden", error: "no head" }, 403);

  const resolved = /^\/chain\/kinds\/app\.(.+)\.(offered|on)\/resolve$/.exec(path);

  if (resolved !== null) return answer({ value: !(resolved[1] === "app-withheld" && resolved[2] === "offered"), from: null, link: null });

  const link = /^\/chain\/kinds\/([^/]+)\/links\/([^/]+)$/.exec(path);

  if (link !== null) return answer({ key: link[1], link: link[2], value: null, delegation: "inherit", rules: [], lockedBy: null, writable: true });
  if (path === "/relations/check") return answer({ allowed: false });

  return answer({ code: "not-found", error: "no such route" }, 404);
});

process.env.WEB_SERVER_TOKEN = "token";

const item = (name: string, app: string | null, source = "tool-host", maker = "unit-a") => ({
  kind: "tool",
  name,
  title: null,
  titles: {},
  description: null,
  descriptions: {},
  app,
  source,
  maker,
  plugin: null,
  holds: [],
  system: false,
  users: [{ kind: "role", name: "role-a", label: null }],
  supervisors: null
});

const builtIn = (name: string) => ({ ...item(name, name, "extension", "publisher-a"), kind: "app", title: name, plugin: `publisher-a-${name}`, holds: [{ kind: "mcp", name: "files" }], users: [] });

let unread = false;

// A shared plugin of the company's catalogue holding an app and a skill, installed by the reader.
const PLUGIN = {
  id: "plugin-1",
  key: OURS,
  kind: "plugin",
  name: "kit",
  title: "Kit",
  description: "A kit.",
  maker: "7",
  parts: [
    { kind: "app", name: "kit_app" },
    { kind: "skill", name: "kit-notes" }
  ],
  installed: { version: "1", how: "self" },
  may: { turnOn: [], recall: [] }
};
// A built-in as a company's catalogue lists it too, under its app's name, each of its tools an app part.
const BUILT_IN = {
  ...PLUGIN,
  id: "publisher-a-loose",
  key: "loose",
  name: "loose",
  title: "Loose",
  description: "As the catalogue tells it.",
  maker: "service-a",
  parts: [
    { kind: "app", name: "loose_run" },
    { kind: "skill", name: "loose-notes" }
  ],
  installed: null,
  builtIn: true
};
const personal = (name: string, kindOf = "app") => ({ name, kind: kindOf, version: "1", putAt: 1, entries: [{ name: `${name}_run`, title: null, description: "Runs." }], permissions: {}, kept: null });

const agency = standIn(
  "AGENCY",
  (call) => {
    if (call.path.startsWith("/catalogue/")) return answer({ company: "3", ceiling: [], apps: [PLUGIN, BUILT_IN], notices: [] });
    if (call.path.startsWith("/personal-apps/")) return answer({ items: [personal("weekly"), personal("kit_app"), personal("server", "mcp")], reached: false });
    if (unread) return answer({ code: "tool-host-unread", error: "unread" }, 503);

    return answer({
      items: [item("plain", null), item("on", "app-on"), item("withheld", "app-withheld"), item("ours", OURS), item("theirs", THEIRS), item("mine", null, "own", "2"), builtIn("loose"), builtIn("app-withheld")]
    });
  },
  { headers: true }
);

const member = { id: 2, name: "tester", administrator: false };

globals.signedInUser = async () => member;
globals.requireUserSession = async () => ({ user: { id: 2, name: "tester" }, sid: "bmo.sid=member" });

const own = await routeOf(import("../../../apps/web/server/api/account/platform-items.get"));
const unitRead = await routeOf(import("../../../apps/web/server/api/organization/units/[unit]/platform-items.get"));
const platform = await routeOf(import("../../../apps/web/server/api/organization/platform/platform-items.get"));

const names = (read: PlatformItems, kindOf: string) => read.items.filter((one) => one.kind === kindOf).map((one) => one.name);

describe("a node's apps, tools and skills", () => {
  test("at the reader's own node leave out another company's and an app not offered to them", async () => {
    agency.asked.length = 0;

    const read = (await own({ context: {} } as RouteEvent)) as PlatformItems;

    expect(agency.asked.map((call) => [call.path, call.headers?.["owner-key"]])).toContainEqual(["/platform-items?ownerAccount=2", "2"]);
    expect(names(read, "tool")).toEqual(["plain", "on", "ours", "mine"]);
    // A built-in app the node switches nothing of is listed, one withheld from the reader is not, and of their own
    // personal apps neither an MCP server nor the copy a shared plugin put.
    expect(names(read, "app").toSorted()).toEqual(["app-on", "loose", OURS, "weekly"].toSorted());
    expect(read.items.find((one) => one.name === "app-on")).toMatchObject({ description: "What app-on does.", maker: "unit-a" });
    expect(read.items.find((one) => one.name === "loose")).toMatchObject({ plugin: "publisher-a-loose", holds: [{ kind: "mcp", name: "files" }] });
    expect(read.items.find((one) => one.name === OURS)).toMatchObject({ kinds: ["app", "skill"], maker: "maker-a", plugin: "plugin-1", holds: [{ name: "kit_app" }, { name: "kit-notes" }] });
    expect(read.items.find((one) => one.name === "mine")?.maker).toBeNull();
  });

  test("say the same of a built-in app whether or not the company's catalogue is read", async () => {
    globals.signedInUser = async () => ({ ...member, administrator: true });

    const atUnit = (await unitRead({ params: { unit: "3" }, context: {} } as RouteEvent)) as PlatformItems;

    globals.signedInUser = async () => member;

    const atOwn = (await own({ context: {} } as RouteEvent)) as PlatformItems;

    for (const read of [atOwn, atUnit]) {
      const loose = read.items.find((one) => one.name === "loose")!;

      expect([loose.kinds, loose.holds, loose.maker, loose.plugin]).toEqual([["app"], [{ kind: "mcp", name: "files", titles: {} }], "publisher-a", "publisher-a-loose"]);
    }
  });

  test("tell a member that a role uses an item and no role's name", async () => {
    const read = (await own({ context: {} } as RouteEvent)) as PlatformItems;

    expect(JSON.stringify(read)).not.toContain("role-a");
    expect(read.items.find((one) => one.name === "plain")?.usedByRole).toBe(true);
    expect(read.items.find((one) => one.name === "app-on")?.usedByRole).toBe(true);
  });

  test("of a unit are refused to one who heads neither it nor a unit above, and nothing is asked of the agency", async () => {
    agency.asked.length = 0;

    const refused = await asked(unitRead, { params: { unit: "3" } });

    expect(refused.status).toBe(403);
    expect(agency.asked).toEqual([]);
  });

  test("at the platform hold every company's and are the administrator's alone", async () => {
    globals.signedInUser = async () => ({ ...member, administrator: true });
    globals.requireAdministrator = async () => ({ ...member, administrator: true });

    const read = (await asked(platform, {})).answer as PlatformItems | null;

    globals.signedInUser = async () => member;
    globals.requireAdministrator = async () => {
      throw Object.assign(new Error(wording("common.error.administrator_only")), { statusCode: 403 });
    };

    expect(read === null ? null : names(read, "tool")).toEqual(["plain", "on", "withheld", "ours", "theirs", "mine"]);
    expect(read?.items.find((one) => one.name === "plain")?.users).toEqual([{ kind: "role", name: "role-a", label: null }]);
    expect((await asked(platform, {})).status).toBe(403);
  });

  test("of a unit keep its company's apps, offered or not, and ask for the units under it", async () => {
    globals.signedInUser = async () => ({ ...member, administrator: true });
    agency.asked.length = 0;

    const read = (await unitRead({ params: { unit: "3" }, context: {} } as RouteEvent)) as PlatformItems;

    expect(agency.asked[0]!.path).toBe("/platform-items?unit=3&unitSubtree=true");
    expect(names(read, "tool")).toEqual(["plain", "on", "withheld", "ours", "mine"]);
  });

  test("are not answered short where the agency cannot read a source", async () => {
    unread = true;

    const refused = await asked(own, {});

    expect({ status: refused.status, message: refused.message }).toEqual({ status: 503, message: wording("apps.error.items_unread") });
  });
});
