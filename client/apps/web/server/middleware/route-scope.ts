import { withoutBase } from "ufo";

import { agency, agencyCall } from "../utils/agency";
import { job, jobCall } from "../utils/job";
import { itemOfAccount } from "../utils/todo-reach";
import { filedAccount } from "../utils/agent-ownership";
import { readSupervisors } from "../utils/axes";
import { notAdministrator, signedInOf } from "../utils/accounts";
import { attachedService, readerMay } from "../utils/console-manifests";
import { openedRoute } from "../utils/opened-routes";
import { sectionAccessOf } from "../utils/section-access";
import { mayRead, mayWrite } from "#shared/sections";

import type { H3Event } from "h3";
import type { Sealed } from "../utils/accounts";
import type { Reader } from "../utils/console-manifests";

// A user other than a platform administrator reaches only the routes opened to them, each read under its
// scope and its console section (docs/web.md, 「Access」); every other route answers them as if nothing stood
// there. The administrator, a console login and a request nobody signed pass on to the route itself, which
// refuses the last as it always has. Whether the login is the administrator is the account service's word, read
// as every route reads it, so a platform administrator the seal did not record passes and one the service no
// longer names does not. A route is named by its path under the console's base, as its file names it. The relay
// of a service a manifest names opens to every reader the manifest's role and owner key allow, since the service
// guards each of its own routes by the role it is handed (docs/web.md, 「Screens a unit brings」).
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event);
  const path = withoutBase(event.path.split("?")[0] ?? "", config.app.baseURL);

  if (!path.startsWith("/api/") || !carriesSession(event)) {
    return;
  }

  const session = await getUserSession(event);

  if (session.sid === undefined) return;

  const signed = session.user === undefined ? null : await signedInOf(session as Sealed);

  if (signed?.administrator === true) return;

  // The login this request acts for, as the seal holds it: its user, and the member role the administrator
  // check above did not answer.
  const id = session.user?.id;
  const key = id === undefined ? null : String(id);
  const reader: Reader = { role: "member", keyed: key !== null };

  const service = /^\/api\/([^/]+)\//.exec(path)?.[1];
  const attached = service === undefined ? null : attachedService(service);

  if (attached !== null && readerMay(reader, attached.manifest)) {
    event.context.routeScope = "user";

    return;
  }

  // A person reads their own BMO's log and turns, whatever sections they hold (docs/web.md, 「Access」).
  if (event.method === "GET" && id !== undefined && (await ownAgentRead(path, Number(id)))) {
    event.context.routeScope = "user";

    return;
  }

  // A person reads the supervisors their lists hold, which are their own account's alone, and reads and changes their
  // own, whatever sections they hold: the agents tab at their own node is that table (docs/web.md, 「System and
  // organisation」, the agents tab). The agency judges every change by the account it is filed under.
  if (id !== undefined && (await ownSupervisorRoute(event.method, path, Number(id)))) {
    event.context.routeScope = "user";

    return;
  }

  // A member who does not read the live section reads the TODO board of the items their own supervisors filed, and
  // each of those items, whatever sections they hold (docs/web.md, the TODO panel's section).
  if (key !== null && /^\/api\/todos(?:\/.*)?$/.test(path)) {
    const access = await sectionAccessOf(key, { key });

    if (!mayRead(access, "live")) {
      const own = event.method === "GET" ? await ownTodoRead(path, Number(key)) : await ownTodoWrite(event, path, Number(key));

      if (!own) throw createError({ statusCode: 404, statusMessage: "Not Found" });

      event.context.routeScope = "user";
      event.context.todoAccount = Number(key);

      return;
    }
  }

  // A member who does not hold the live section for the act reads, answers, talks over and pauses the questions put to
  // their own account, and no other (docs/web.md, 「Access」); the question routes narrow themselves by it.
  if (key !== null && QUESTION_ROUTES.test(path) && ["GET", "POST"].includes(event.method)) {
    const access = await sectionAccessOf(key, { key });

    if (!(event.method === "GET" ? mayRead(access, "live") : mayWrite(access, "live"))) {
      event.context.routeScope = "user";
      event.context.questionsOwnOnly = true;

      return;
    }
  }

  const opened = openedRoute(event.method, path);

  // An administrator's route asked while the relation check could not be asked is refused as the service's silence.
  if ((opened === null || opened.administrator === true) && signed?.unanswered === true) throw notAdministrator(signed);

  if (opened === null || opened.administrator === true) {
    throw createError({ statusCode: 404, statusMessage: "Not Found" });
  }

  if (opened.sections !== undefined && opened.sections.length > 0) {
    if (key === null) {
      throw createError({ statusCode: 404, statusMessage: "Not Found" });
    }

    const access = await sectionAccessOf(key, { key });
    const asked = opened.access ?? "read";

    if (!opened.sections.some((section) => (asked === "write" ? mayWrite(access, section) : mayRead(access, section)))) {
      throw createError({ statusCode: 404, statusMessage: "Not Found" });
    }
  }

  event.context.routeScope = opened.scope;
});

// The routes of a job's questions: the waiting list, an answer, a talk and a pause.
const QUESTION_ROUTES = /^\/api\/(questions|question-talk|question-pause)$/;

// Whether a member's TODO read stands on their own items: the board and its lines, narrowed by their routes, and an item
// whose `account` label names the reader, with what it holds.
async function ownTodoRead(path: string, reader: number): Promise<boolean> {
  if (/^\/api\/todos(?:\/(?:rows|items|testbed|model-plan|standing-notes|checks|held))?$/.test(path)) return true;

  return await itemOfReader(Number(/^\/api\/todos\/(\d+)(?:\/.*)?$/.exec(path)?.[1]), reader);
}

// The acts a member takes on an item of their own: its approval, its drop, the answer to its question, words added
// to it and taken back, its hold, its release, its stop and the check left to them marked done. The queue's order,
// its worker and its model stay the readers' of the live section.
const MEMBER_TODO_ACTIONS = new Set(["approve", "drop", "resolve", "append", "unappend", "hold", "release", "stop", "checked"]);

// Whether a member's TODO write stands on an item of their own: an act of those on it, or its talk.
async function ownTodoWrite(event: H3Event, path: string, reader: number): Promise<boolean> {
  if (event.method !== "POST") return false;

  if (path === "/api/todos") {
    const body =
      (await Promise.resolve()
        .then(async () => await readBody<{ action?: unknown; id?: unknown }>(event))
        .catch(() => null)) ?? {};

    return typeof body.action === "string" && MEMBER_TODO_ACTIONS.has(body.action) && (await itemOfReader(Number(body.id), reader));
  }

  const id = Number(/^\/api\/todos\/(\d+)\/talk$/.exec(path)?.[1]);

  return await itemOfReader(id, reader);
}

// Whether an item's `account` label names the reader.
async function itemOfReader(id: number, reader: number): Promise<boolean> {
  if (!Number.isSafeInteger(id) || id <= 0) return false;

  const item = await Promise.resolve()
    .then(async () => await jobCall(job().GET("/items/{itemId}", { params: { path: { itemId: id } } })))
    .catch(() => null);

  return item !== null && itemOfAccount(item.labels, reader);
}

// Whether a path reads the log or the turns of a supervisor whose owner account is the reader.
async function ownAgentRead(path: string, reader: number): Promise<boolean> {
  const name = /^\/api\/agents\/([^/]+)\/(?:log|turns)$/.exec(path)?.[1];

  if (name === undefined || !Number.isSafeInteger(reader)) return false;

  const agent = decodeURIComponent(name);
  const supervisors = await readSupervisors().catch(() => []);

  return supervisors.some((supervisor) => supervisor.name === agent && supervisor.ownerAccount === reader);
}

// Whether a route is the list of supervisors, narrowed by its route to the reader's own alone, or a read or a change
// of a supervisor filed under the reader's account: its row, its settings, its sleep, its stages and its roads.
async function ownSupervisorRoute(method: string, path: string, reader: number): Promise<boolean> {
  if (!Number.isSafeInteger(reader)) return false;
  if (method === "GET" && path === "/api/supervisors") return true;

  const name = /^\/api\/supervisors\/([^/]+)(?:\/(?:settings|sleep|instruction-stages|road|roads(?:\/.*)?))?$/.exec(path)?.[1];

  if (name === undefined || !["GET", "PATCH", "PUT", "POST"].includes(method.toUpperCase())) return false;

  const agent = decodeURIComponent(name);
  const held = await Promise.resolve()
    .then(async () => (await agencyCall(agency().GET("/supervisors"))).items)
    .catch(() => []);

  return held.some((supervisor) => supervisor.name === agent && filedAccount(supervisor) === reader);
}
