import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../support/globals";
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";

import { mayRead, mayWrite } from "../../apps/web/shared/sections";
import { wording } from "../../apps/web/shared/wording";
import { attachBundles } from "../../apps/web/server/utils/console-manifests";
import { noSignInRoute, noSignInRoutes, openedRoute, openedRoutes } from "../../apps/web/server/utils/opened-routes";
import { carriesSession } from "../../apps/web/server/utils/session-cookie";
import { forgetSectionAccess } from "../../apps/web/server/utils/section-access";
import { standInAccountService } from "../support/account-service";
import { manifestOf } from "../support/console-manifest";
import { standInHandler } from "../support/route-handler";

import type { SectionAccessMap } from "../../apps/web/shared/sections";

// Every route of the console, as a user other than the platform administrator meets it (docs/web.md,
// 「Access」): a route not opened to them answers as if nothing stood there, an opened one passes on under its
// scope once the person's section permission opens it, and the administrator passes everywhere. The routes are
// read off the files Nitro serves them from, so a route added later is held to this too, beside the ones the
// session module serves itself.

interface Route {
  file: string;
  method: string;
  path: string;
}

const apiRoot = join(import.meta.dir, "..", "..", "apps", "web", "server", "api");

// The sections a member has today: their rooms, which they read, and their own account, which they keep.
const DEFAULT_ACCESS: SectionAccessMap = {
  rooms: { read: true, write: false },
  account: { read: true, write: true }
};

// The administrator and the members the stand-in knows, and the service it answers from: the administrator's standing
// is its word, held once read, so each route he meets asks it nothing again.
const service = standInAccountService({ users: [{ id: 1, name: "boss", administrator: true }, { id: 2, name: "member" }, { id: 3, name: "agent-reader" }, { id: 4, name: "no-account" }, { id: 5, name: "room-writer" }] });

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

// The guard keeps a user's sections a moment by their id, and another file of the same process may have just read
// these ids off a stand-in of its own.
beforeAll(() => {
  for (let user = 1; user <= 5; user += 1) forgetSectionAccess(String(user));
});

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
  delete process.env.WEB_SERVER_TOKEN;
});

// A route file's method and a path it answers, by Nitro's naming: `name.<method>.ts`, `index` for its
// directory, a bracketed segment for a parameter and a spread one for the rest of the path.
function routeOf(file: string): Route {
  const parts = relative(apiRoot, file).replace(/\.ts$/, "").split("/");
  const last = parts.pop()!.split(".");
  const method = ["get", "post", "put", "patch", "delete", "head"].includes(last.at(-1)!) ? last.pop()!.toUpperCase() : "GET";
  const name = last.join(".");
  const segments = [...parts, ...(name === "index" ? [] : [name])].map((segment) => segment.startsWith("[...") ? "a/b" : segment.startsWith("[") ? "1" : segment);

  return { file: relative(apiRoot, file), method, path: `/api/${segments.join("/")}` };
}

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) return routeFiles(path);

    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [path] : [];
  });
}

// What nuxt-auth-utils and the icon module serve of their own, which no route file of the console names.
const moduleRoutes: Route[] = [
  ...["GET", "DELETE"].map((method) => ({ file: "nuxt-auth-utils session", method, path: "/api/_auth/session" })),
  { file: "nuxt icon collection", method: "GET", path: "/api/_nuxt_icon/material-symbols.json" }
];

// The one tab-state screen opened by name, which the screen parameter's file answers.
const namedScreens: Route[] = ["GET", "PUT"].map((method) => ({ file: `tab-states/[screen].${method.toLowerCase()}`, method, path: "/api/tab-states/pipeline-layouts" }));

const routes = [...routeFiles(apiRoot).map(routeOf), ...moduleRoutes, ...namedScreens];

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};
let cookie: string | undefined = "sealed";

globalsRestoredAfter(["carriesSession", "createError", "defineEventHandler", "getCookie", "getRequestHeader", "getUserSession", "useRuntimeConfig"]);
globals.defineEventHandler = (handler: unknown) => handler;
globals.getCookie = () => cookie;
globals.getRequestHeader = () => undefined;
globals.useRuntimeConfig = () => ({ session: { name: "nuxt-session" }, app: { baseURL: "/bmo/" } });
globals.getUserSession = async () => session;
globals.createError = (error: { statusCode: number; statusMessage?: string; message?: string }) => Object.assign(new Error(error.statusMessage ?? error.message), error);
globals.carriesSession = carriesSession;

const scope = standInHandler((await import("../../apps/web/server/middleware/route-scope")).default);

async function answer(route: Route): Promise<number> {
  try {
    // Asked under the console's base, as the server hands a middleware its path.
    await scope({ path: `/bmo${route.path}?asked=1`, method: route.method, context: {} });

    return 200;
  } catch (error) {
    return (error as { statusCode?: number }).statusCode ?? 500;
  }
}

// Whether the member's sections open a route, read as the middleware reads them.
function opens(route: Route): boolean {
  // The supervisors' list is every login's, narrowed by the route to their own, whatever sections they hold
  // (docs/web.md, the agents tab at the reader's own node).
  if (route.method === "GET" && route.path === "/api/supervisors") return true;
  // The TODO board of the member's own items is every login's, narrowed by its routes (docs/web.md, the TODO panel's
  // section); an item's own read answers as absent where it is not theirs.
  if (route.method === "GET" && /^\/api\/todos(?:\/(?:rows|items|testbed|model-plan|standing-notes|checks|held))?$/.test(route.path)) return true;
  // Marking their own items' checks done at once is every login's too, narrowed by its route.
  if (route.method === "POST" && route.path === "/api/todos/checks") return true;
  // A job's questions are every login's, narrowed by their routes to the ones put to the login's own account (docs/web.md,
  // 「A question naming the account that answers it is that account's alone」).
  if (["GET", "POST"].includes(route.method) && /^\/api\/(questions|question-pause)$/.test(route.path)) return true;

  const opened = openedRoute(route.method, route.path);

  if (opened === null || opened.administrator === true) return false;
  if (opened.sections === undefined || opened.sections.length === 0) return true;

  const asked = opened.access ?? "read";

  return opened.sections.some((section) => (asked === "write" ? mayWrite(DEFAULT_ACCESS, section) : mayRead(DEFAULT_ACCESS, section)));
}

describe("a console route as another user meets it", () => {
  test("every route the member's sections open passes, and every other answers as absent", async () => {
    session = { user: { name: "member", id: 2 }, sid: "bmo.sid=member", administrator: false };

    expect(routes.length).toBeGreaterThan(10);

    for (const route of routes) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: opens(route) ? 200 : 404 });
    }
  });

  // docs/accounts.md, 「A person's BMO profile」: the account service decides who may change a BMO profile, so the
  // console's scope lets every member with the account section reach their own and every member reach a company's.
  test("a member reaches their own BMO profile and asks of a company's, the account service deciding", async () => {
    session = { user: { name: "member", id: 2 }, sid: "bmo.sid=member", administrator: false };

    for (const route of [
      { file: "account/agent.get", method: "GET", path: "/api/account/agent" },
      { file: "account/agent.put", method: "PUT", path: "/api/account/agent" },
      { file: "account/agent.delete", method: "DELETE", path: "/api/account/agent" },
      { file: "account/agent/picture.put", method: "PUT", path: "/api/account/agent/picture" },
      { file: "account/picture.put", method: "PUT", path: "/api/account/picture" },
      { file: "account/picture.delete", method: "DELETE", path: "/api/account/picture" },
      { file: "organization/companies/[company]/agent.put", method: "PUT", path: "/api/organization/companies/1/agent" },
      { file: "organization/units/[unit]/agent-permissions.get", method: "GET", path: "/api/organization/units/1/agent-permissions" },
      { file: "organization/users/[user]/agent-permission.put", method: "PUT", path: "/api/organization/users/2/agent-permission" }
    ]) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: 200 });
    }
  });

  // docs/web.md, 「Profile photos」: every list that shows or chooses units draws a unit's picture for whoever reads it,
  // while setting and deleting it stay the administrator's.
  test("a member reads a unit's picture and neither sets nor deletes it", async () => {
    session = { user: { name: "member", id: 2 }, sid: "bmo.sid=member", administrator: false };

    for (const [route, status] of [
      [{ file: "organization/units/[unit]/picture.get", method: "GET", path: "/api/organization/units/1/picture" }, 200],
      [{ file: "organization/units/[unit]/picture.put", method: "PUT", path: "/api/organization/units/1/picture" }, 404],
      [{ file: "organization/units/[unit]/picture.delete", method: "DELETE", path: "/api/organization/units/1/picture" }, 404]
    ] as const) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status });
    }
  });

  // What a person shares of themselves with their organisation, and their own repositories, are theirs to read and
  // change whatever sections they hold (docs/web.md, 「Settings」).
  test("a member reaches what they share of themselves and their own repositories", async () => {
    session = { user: { name: "member", id: 2 }, sid: "bmo.sid=member", administrator: false };

    for (const route of [
      { file: "organization/memory/own.get", method: "GET", path: "/api/organization/memory/own" },
      { file: "organization/memory/own.post", method: "POST", path: "/api/organization/memory/own" },
      { file: "organization/memory/own/[memory].delete", method: "DELETE", path: "/api/organization/memory/own/7" },
      { file: "account/own-repositories.get", method: "GET", path: "/api/account/own-repositories" },
      { file: "account/own-repositories.post", method: "POST", path: "/api/account/own-repositories" }
    ]) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: 200 });
    }
  });

  // docs/accounts.md, 「Who changes a link」: the account service decides who writes which link of the delegation chain,
  // so the console's scope lets every member ask for a unit's apps and their own, and their company's catalogue of shared
  // apps, whatever sections they hold.
  test("a member asks for a unit's apps and their own, the account service deciding", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    for (const route of [
      { file: "organization/units/[unit]/apps.get", method: "GET", path: "/api/organization/units/1/apps" },
      { file: "organization/units/[unit]/apps/[app].put", method: "PUT", path: "/api/organization/units/1/apps/app-a" },
      { file: "account/apps.get", method: "GET", path: "/api/account/apps" },
      { file: "account/platform-items.get", method: "GET", path: "/api/account/platform-items" },
      { file: "organization/units/[unit]/platform-items.get", method: "GET", path: "/api/organization/units/1/platform-items" },
      { file: "account/apps/[app].put", method: "PUT", path: "/api/account/apps/app-a" },
      { file: "account/personal-apps.get", method: "GET", path: "/api/account/personal-apps" },
      { file: "account/personal-apps/[name]/back.post", method: "POST", path: "/api/account/personal-apps/weekly/back" },
      { file: "account/personal-apps/[name].delete", method: "DELETE", path: "/api/account/personal-apps/weekly" },
      { file: "account/app-catalogue.get", method: "GET", path: "/api/account/app-catalogue" },
      { file: "account/app-catalogue.post", method: "POST", path: "/api/account/app-catalogue" },
      { file: "account/app-catalogue/seen.post", method: "POST", path: "/api/account/app-catalogue/seen" },
      { file: "account/app-catalogue/[id]/source.get", method: "GET", path: "/api/account/app-catalogue/17-weekly/source" },
      { file: "account/app-catalogue/[id]/install.post", method: "POST", path: "/api/account/app-catalogue/17-weekly/install" },
      { file: "account/app-catalogue/[id]/install.delete", method: "DELETE", path: "/api/account/app-catalogue/17-weekly/install" },
      { file: "account/app-catalogue/[id]/translate.post", method: "POST", path: "/api/account/app-catalogue/17-weekly/translate" },
      { file: "account/personal-skills.get", method: "GET", path: "/api/account/personal-skills" },
      { file: "account/personal-skills/[name].get", method: "GET", path: "/api/account/personal-skills/notes" },
      { file: "account/personal-skills/[name].put", method: "PUT", path: "/api/account/personal-skills/notes" },
      { file: "account/personal-skills/[name].delete", method: "DELETE", path: "/api/account/personal-skills/notes" },
      { file: "account/messengers.get", method: "GET", path: "/api/account/messengers" },
      { file: "account/messengers/keeping.get", method: "GET", path: "/api/account/messengers/keeping" },
      { file: "account/messengers/[service].put", method: "PUT", path: "/api/account/messengers/teams" },
      { file: "account/messengers/[service].delete", method: "DELETE", path: "/api/account/messengers/teams" },
      { file: "account/messengers/[service]/keeping.put", method: "PUT", path: "/api/account/messengers/teams/keeping" },
      { file: "account/messengers/[service]/rooms.get", method: "GET", path: "/api/account/messengers/teams/rooms" },
      { file: "account/messengers/[service]/rooms/[roomId]/keeping.put", method: "PUT", path: "/api/account/messengers/teams/rooms/-5/keeping" },
      { file: "account/attachments.get", method: "GET", path: "/api/account/attachments" },
      { file: "account/attachments/[kind]/[name].put", method: "PUT", path: "/api/account/attachments/agent/agent-a" },
      { file: "organization/units/[unit]/apps/[app]/recall.post", method: "POST", path: "/api/organization/units/1/apps/app-a/recall" }
    ]) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: 200 });
    }
  });

  // A unit's secrets and the kinds its form is offered, its people's sections, the layers its people read and its
  // repositories' dialog are every member's to ask, the account service and the agency deciding who heads the unit
  // (docs/web.md, 「System and organisation」).
  test("a member asks for a unit's secrets, kinds, people, sections, read layers and repository, the units deciding", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    for (const route of [
      { file: "organization/units/[unit]/secrets.get", method: "GET", path: "/api/organization/units/1/secrets" },
      { file: "organization/units/[unit]/secret-kinds.get", method: "GET", path: "/api/organization/units/1/secret-kinds" },
      { file: "organization/units/[unit]/secrets.post", method: "POST", path: "/api/organization/units/1/secrets" },
      { file: "organization/units/[unit]/secrets/[name].delete", method: "DELETE", path: "/api/organization/units/1/secrets/KEY_A" },
      { file: "organization/units/[unit]/people.get", method: "GET", path: "/api/organization/units/1/people" },
      { file: "organization/units/[unit]/brain-layers.get", method: "GET", path: "/api/organization/units/1/brain-layers" },
      { file: "organization/units/[unit]/brain-layers.put", method: "PUT", path: "/api/organization/units/1/brain-layers" },
      { file: "users/[user]/sections.get", method: "GET", path: "/api/users/2/sections" },
      { file: "users/[user]/sections.put", method: "PUT", path: "/api/users/2/sections" },
      { file: "organization/units/[unit]/repositories/[name].get", method: "GET", path: "/api/organization/units/1/repositories/repo-a" },
      { file: "organization/units/[unit]/repositories/[name].patch", method: "PATCH", path: "/api/organization/units/1/repositories/repo-a" },
      { file: "organization/units/[unit]/repositories/[name]/models/[provider].get", method: "GET", path: "/api/organization/units/1/repositories/repo-a/models/provider-a" }
    ]) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: 200 });
    }
  });

  // The base and the platform's read layers are the administrator's alone.
  test("a member meets nothing at the platform's memory and read layers", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    for (const route of [
      { file: "organization/platform/memory.get", method: "GET", path: "/api/organization/platform/memory" },
      { file: "organization/platform/memory.post", method: "POST", path: "/api/organization/platform/memory" },
      { file: "organization/platform/memory/candidates/[memory].post", method: "POST", path: "/api/organization/platform/memory/candidates/1" },
      { file: "organization/platform/memory/[memory]/fixed.put", method: "PUT", path: "/api/organization/platform/memory/1/fixed" },
      { file: "organization/platform/memory/[memory]/fixed.delete", method: "DELETE", path: "/api/organization/platform/memory/1/fixed" },
      { file: "organization/platform/brain-layers.put", method: "PUT", path: "/api/organization/platform/brain-layers" }
    ]) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: 404 });
    }
  });

  // docs/accounts.md, 「A person who leaves」: the account service decides who may mark a person left, the administrator
  // or the person's heads, so the console's scope lets every member ask.
  test("a member asks to mark a person left, the account service deciding", async () => {
    session = { user: { name: "member", id: 2 }, sid: "bmo.sid=member", administrator: false };

    expect(await answer({ file: "organization/users/[user]/leave.post", method: "POST", path: "/api/organization/users/3/leave" })).toBe(200);
  });

  // docs/accounts.md, 「Concurrent posts」, 「Acting」 and 「Roles and unit kinds」: the account service decides who gives
  // a post, names an acting head and keeps a company's roles and unit kinds, so the console's scope lets every member
  // ask, whatever sections they hold.
  test("a member asks for a head's writes and a company's lists, the account service deciding", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    for (const route of [
      { file: "organization/units/[unit]/posts/[user].put", method: "PUT", path: "/api/organization/units/1/posts/3" },
      { file: "organization/units/[unit]/posts/[user].delete", method: "DELETE", path: "/api/organization/units/1/posts/3" },
      { file: "organization/units/[unit]/acting.put", method: "PUT", path: "/api/organization/units/1/acting" },
      { file: "organization/units/[unit]/acting.delete", method: "DELETE", path: "/api/organization/units/1/acting" },
      { file: "organization/companies/[company]/roles.get", method: "GET", path: "/api/organization/companies/1/roles" },
      { file: "organization/companies/[company]/roles.put", method: "PUT", path: "/api/organization/companies/1/roles" },
      { file: "organization/companies/[company]/unit-kinds.get", method: "GET", path: "/api/organization/companies/1/unit-kinds" },
      { file: "organization/companies/[company]/unit-kinds.put", method: "PUT", path: "/api/organization/companies/1/unit-kinds" }
    ]) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: 200 });
    }
  });

  test("a grant of one agent-management part opens that part's reads alone", async () => {
    service.sections.set(3, new Map([["supervisors", { read: true, write: false }]]));
    session = { user: { name: "agent-reader", id: 3 }, sid: "bmo.sid=agent-reader", administrator: false };

    expect(await answer({ file: "supervisors.get", method: "GET", path: "/api/supervisors" })).toBe(200);
    expect(await answer({ file: "agents.get", method: "GET", path: "/api/agents" })).toBe(200);
    // The permitted read does not open a change, and the other parts stay closed.
    expect(await answer({ file: "supervisors/[name].patch", method: "PATCH", path: "/api/supervisors/agent-a" })).toBe(404);
    expect(await answer({ file: "roles.get", method: "GET", path: "/api/roles" })).toBe(404);
    expect(await answer({ file: "models.post", method: "POST", path: "/api/models" })).toBe(404);
    expect(await answer({ file: "model-catalogue.get", method: "GET", path: "/api/model-catalogue" })).toBe(404);
    expect(await answer({ file: "rooms.get", method: "GET", path: "/api/rooms" })).toBe(404);
  });

  test("a write opens its part's reads and changes alone", async () => {
    forgetSectionAccess("3");
    service.sections.set(3, new Map([["roles", { read: true, write: true }]]));
    session = { user: { name: "agent-reader", id: 3 }, sid: "bmo.sid=agent-reader", administrator: false };

    expect(await answer({ file: "roles.get", method: "GET", path: "/api/roles" })).toBe(200);
    expect(await answer({ file: "roles.post", method: "POST", path: "/api/roles" })).toBe(200);
    expect(await answer({ file: "roles/[name].delete", method: "DELETE", path: "/api/roles/a-role" })).toBe(200);
    // The write does not open another part: a supervisor's change is not the roles', though the supervisors' list is
    // every login's.
    expect(await answer({ file: "supervisors/[name].patch", method: "PATCH", path: "/api/supervisors/agent-a" })).toBe(404);
    expect(await answer({ file: "repositories.get", method: "GET", path: "/api/repositories" })).toBe(404);
  });

  test("a reader whose account section is closed reaches neither the people search, the members list nor a person's page", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    expect(await answer({ file: "people/search.get", method: "GET", path: "/api/people/search" })).toBe(404);
    expect(await answer({ file: "people/[user].get", method: "GET", path: "/api/people/1" })).toBe(404);
    expect(await answer({ file: "people/members.get", method: "GET", path: "/api/people/members" })).toBe(404);
  });

  // docs/web.md, 「Lent editors」: the pipeline editor keeps each login's node places whatever its sections.
  test("a member with no account section keeps their pipeline layouts and no other screen's tabs", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    for (const method of ["GET", "PUT"]) {
      expect(await answer({ file: "tab-states", method, path: "/api/tab-states/pipeline-layouts" })).toBe(200);
      for (const screen of ["notice-reads", "pipeline-layouts-other"]) {
        expect(await answer({ file: "tab-states", method, path: `/api/tab-states/${screen}` })).toBe(404);
      }
    }
  });

  // docs/web.md, 「Presence and typing」: a tab's report is its account's presence, whatever the account may read.
  test("a reader with no section still says what its tab shows", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    expect(await answer({ file: "push/watching.post", method: "POST", path: "/api/push/watching" })).toBe(200);
  });

  // docs/web.md, 「Settings」, the machine section: every signed-in person reads their own machine and takes it away,
  // whatever they may read.
  test("a reader with no section still reads their own machine and takes it away", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    expect(await answer({ file: "me/machine/index.get", method: "GET", path: "/api/me/machine" })).toBe(200);
    expect(await answer({ file: "me/machine/index.delete", method: "DELETE", path: "/api/me/machine" })).toBe(200);
    expect(await answer({ file: "me/machine/facts.get", method: "GET", path: "/api/me/machine/facts" })).toBe(200);
    expect(await answer({ file: "me/machine/nodes/[node]/default.put", method: "PUT", path: "/api/me/machine/nodes/n2/default" })).toBe(200);
    expect(await answer({ file: "me/machine/nodes/[node]/label.put", method: "PUT", path: "/api/me/machine/nodes/n2/label" })).toBe(200);
    expect(await answer({ file: "me/machine/nodes/[node]/index.delete", method: "DELETE", path: "/api/me/machine/nodes/n2" })).toBe(200);
  });

  // docs/accounts.md, 「A node added by an install code」: every signed-in person adds a node to their own account
  // and polls it, and the script its line fetches is read signed in or not.
  test("a reader with no section still adds a node to their own account by an install line", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    expect(await answer({ file: "me/machine/installs/index.post", method: "POST", path: "/api/me/machine/installs" })).toBe(200);
    expect(await answer({ file: "me/machine/installs/[agent].get", method: "GET", path: "/api/me/machine/installs/u4-abc" })).toBe(200);
    expect(await answer({ file: "node-installs/[code]/[script].get", method: "GET", path: `/api/node-installs/${"ab".repeat(24)}/install.sh` })).toBe(200);
  });

  // docs/web.md, 「Usage in the title bar」: every signed-in person keeps their own usage items, whatever they may
  // read; the agency answers each reader theirs alone.
  test("a reader with no section still keeps their own usage items", async () => {
    service.sections.set(4, new Map());
    session = { user: { name: "no-account", id: 4 }, sid: "bmo.sid=no-account", administrator: false };

    expect(await answer({ file: "usage-sources/index.get", method: "GET", path: "/api/usage-sources" })).toBe(200);
    expect(await answer({ file: "usage-sources/index.post", method: "POST", path: "/api/usage-sources" })).toBe(200);
    expect(await answer({ file: "usage-sources/[id].patch", method: "PATCH", path: "/api/usage-sources/7" })).toBe(200);
    expect(await answer({ file: "usage-sources/[id].delete", method: "DELETE", path: "/api/usage-sources/7" })).toBe(200);
    // And the title bar's figures, which answer them their own logins alone.
    expect(await answer({ file: "usage.get", method: "GET", path: "/api/usage" })).toBe(200);
  });

  // docs/accounts.md, 「Desktop pairing」: a pairing's id is the account service's mark and 64 hex, or the bare 64 hex
  // of one issued before the mark, and the app reads it signed in or not.
  test("a member's desktop app reads its pairing by an id with the mark or bare", async () => {
    session = { user: { name: "member", id: 2 }, sid: "bmo.sid=member", administrator: false };

    const bare = "0123456789abcdef".repeat(4);

    for (const pairing of [bare, ["sk", "bmo", bare].join("-")]) {
      expect(await answer({ file: "desktop/pairings/[pairing].get", method: "GET", path: `/api/desktop/pairings/${pairing}` })).toBe(200);
    }
  });

  test("the administrator and a console login reach every route", async () => {
    for (const standing of [{ user: { name: "boss", id: 1 }, sid: "bmo.sid=boss", administrator: true }, { user: { name: "boss" } }]) {
      session = standing;

      for (const route of routes) expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: 200 });
    }
  });

  test("every route opened under the room scope reads through the rooms the user may read", async () => {
    for (const route of routes.filter((one) => openedRoute(one.method, one.path)?.scope === "room")) {
      const source = await Bun.file(join(apiRoot, route.file)).text();

      expect({ route: route.file, scoped: /\b(requireReadableRoom|requireWritableRoom|readableRooms|listedRooms|messageToActOn|actInSharedRoom)\(/.test(source) }).toEqual({ route: route.file, scoped: true });
    }
  });

  test("a member whose rooms section writes opens a room, lets people in and out, leaves, speaks and reads their rooms", async () => {
    service.sections.set(5, new Map([["rooms", { read: true, write: true }]]));
    session = { user: { name: "room-writer", id: 5 }, sid: "bmo.sid=room-writer", administrator: false };

    const opened: Route[] = [
      { file: "rooms.post", method: "POST", path: "/api/rooms" },
      { file: "rooms/direct.post", method: "POST", path: "/api/rooms/direct" },
      { file: "rooms.get", method: "GET", path: "/api/rooms" },
      { file: "rooms/[chatId]/accounts/[user].put", method: "PUT", path: "/api/rooms/-7/accounts/6" },
      { file: "rooms/[chatId]/accounts/[user].delete", method: "DELETE", path: "/api/rooms/-7/accounts/6" },
      { file: "rooms/[chatId]/accounts/[user].delete", method: "DELETE", path: "/api/rooms/-7/accounts/5" },
      { file: "rooms/[chatId]/members.get", method: "GET", path: "/api/rooms/-7/members" },
      { file: "rooms/[chatId]/overlay.get", method: "GET", path: "/api/rooms/-7/overlay" },
      { file: "rooms/[chatId]/say.post", method: "POST", path: "/api/rooms/-7/say" },
      { file: "rooms/[chatId]/attach.post", method: "POST", path: "/api/rooms/-7/attach" },
      { file: "rooms/[chatId]/voice.post", method: "POST", path: "/api/rooms/-7/voice" },
      { file: "rooms/[chatId]/governance.get", method: "GET", path: "/api/rooms/-7/governance" },
      // Clearing a room's record, which the receiver takes from whoever governs the room, and what the menu reads first.
      { file: "rooms/[chatId]/clear.post", method: "POST", path: "/api/rooms/-7/clear" },
      { file: "rooms/[chatId]/session-agents.get", method: "GET", path: "/api/rooms/-7/session-agents" },
      // A room's picture, which the receiver takes from whoever governs the room.
      { file: "avatars/[kind]/[id].put", method: "PUT", path: "/api/avatars/room/-7" },
      { file: "avatars/[kind]/[id].delete", method: "DELETE", path: "/api/avatars/room/-7" },
      { file: "push/watching.post", method: "POST", path: "/api/push/watching" }
    ];

    for (const route of opened) expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: 200 });

    // What stays the administrator's beside them.
    for (const route of [
      { file: "rooms/[chatId]/pin.post", method: "POST", path: "/api/rooms/-7/pin" },
      { file: "rooms/[chatId]/messages/[messageId]/forward.post", method: "POST", path: "/api/rooms/-7/messages/21/forward" },
      { file: "rooms/[chatId]/remove.get", method: "GET", path: "/api/rooms/-7/remove" },
    ]) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: 404 });
    }
  });

  test("no opened route is shadowed whole by one before it", () => {
    // The first route of the list a request matches is the one it is read under, so a route every one of whose
    // requests an earlier route takes is never read at all.
    for (const [index, opened] of openedRoutes.entries()) {
      const answered = routes.filter((route) => route.method === opened.method && opened.path.test(route.path));
      const reached = answered.some((route) => openedRoutes.findIndex((one) => one.method === route.method && one.path.test(route.path)) === index);

      expect({ opened: `${opened.method} ${opened.path.source}`, reached }).toEqual({ opened: `${opened.method} ${opened.path.source}`, reached: true });
    }
  });

  test("every opened route names a route that stands", () => {
    for (const opened of openedRoutes) {
      expect({ opened: opened.path.source, stands: routes.some((route) => route.method === opened.method && opened.path.test(route.path)) })
        .toEqual({ opened: opened.path.source, stands: true });
    }
  });
});

// The door: a request nobody signed in (docs/web.md, 「Access」). No cookie, an empty one, a seal that opens as
// nothing and a seal that names no user all answer 401 in the pack's sentence before any route runs, excepting
// the one list of calls the docs take with no sign-in and the relay's share reads and bundle files, which the
// manifest names.

const UNSIGNED_STANDINGS: readonly [string, string | undefined, Record<string, unknown>][] = [
  ["no cookie at all", undefined, {}],
  ["an empty cookie", "", {}],
  ["a seal that opens as nothing", "sealed", {}],
  ["a seal with no user", "sealed", { sid: "bmo.sid=gone" }]
];

async function refusal(route: Route): Promise<{ statusCode?: number; message?: string }> {
  try {
    await scope({ path: `/bmo${route.path}?asked=1`, method: route.method, context: {} });

    return {};
  } catch (error) {
    return error as { statusCode?: number; message?: string };
  }
}

describe("a console route as nobody signed meets it", () => {
  for (const [name, held, sealed] of UNSIGNED_STANDINGS) {
    test(`every route but the calls the docs take with no sign-in answers 401 with ${name}`, async () => {
      cookie = held;
      session = sealed;

      for (const route of routes) {
        const opened = noSignInRoute(route.method, route.path) !== null;

        expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status: opened ? 200 : 401 });
      }
    });
  }

  test("the refusal says the pack's sentence", async () => {
    cookie = undefined;
    session = {};

    const error = await refusal({ file: "todos.get", method: "GET", path: "/api/todos" });

    expect({ status: error.statusCode, message: error.message }).toEqual({ status: 401, message: wording("app.error.sign_in_required") });
  });

  test("every call the docs take with no sign-in names a route that stands", () => {
    for (const asked of noSignInRoutes) {
      expect({ route: `${asked.method} ${asked.path.source}`, stands: routes.some((route) => route.method === asked.method && asked.path.test(route.path)) })
        .toEqual({ route: `${asked.method} ${asked.path.source}`, stands: true });
    }
  });

  // The relay's share reads and a bundle's module and stylesheet stay decided by the manifest (docs/web.md,
  // 「Screens a unit brings」): the door lets the named reads through for the relay to judge, and nothing else of
  // the service or of a service no manifest names.
  test("a share read and a bundle's files reach the relay with no sign-in, and nothing else does", async () => {
    attachBundles([{ manifest: manifestOf("unit-a", { shareReads: ["/documents/{token}"] }), unit: { address: "http://unit.invalid", token: null }, words: {} }]);
    cookie = undefined;
    session = {};

    for (const [route, status] of [
      [{ file: "a share read the manifest names", method: "GET", path: "/api/unit-a/documents/abc" }, 200],
      [{ file: "the bundle's module", method: "GET", path: "/api/unit-a/console/bundle.js" }, 200],
      [{ file: "a share read asked as a change", method: "POST", path: "/api/unit-a/documents/abc" }, 401],
      [{ file: "a path the manifest names no share read under", method: "GET", path: "/api/unit-a/settings" }, 401],
      [{ file: "another service's share-shaped read", method: "GET", path: "/api/unit-b/documents/abc" }, 401]
    ] as const) {
      expect({ route: route.file, status: await answer(route) }).toEqual({ route: route.file, status });
    }
  });

  afterAll(() => void attachBundles([]));
});
