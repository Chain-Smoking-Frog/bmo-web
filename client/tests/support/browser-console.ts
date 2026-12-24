// A console of its own for the browser tests that drive one (docs/checks.md, 「How the suite runs the tests」):
// the account service on a scratch database of the test server, a stand-in for every unit the console reads, the
// fixture account each of those tests signs in with, and the console's development server on top of them; with
// `BMO_CONSOLE_TEST_BUILT=1`, the console's production build and its server in the development server's place. It prints the console's address once the console answers,
// and stands until it is told to stop, then stops everything it started and drops the database.
//
// Usage, from `client/`: `bun tests/support/browser-console.ts`, on the checkout's own server build, or on the
// binary `BMO_WEB_SERVER_BIN` names. With `--run [file…]` it runs the browser tests (all of `tests/browser`, or the
// files named) against the console, prints what preparing and running took, stops everything and ends with the tests'
// exit code.

import { join } from "node:path";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { SQL } from "bun";

import { linkSender } from "../../apps/web/server/utils/account-service";
import { connectionOf } from "../../apps/web/server/utils/db";
import { bringModelIntoForce, serverBinary } from "./account-model";
import { ACCOUNTS, MEMBERS, SECURITY_MEMBERS } from "./browser-console/accounts";
import { agencyUnit } from "./browser-console/agency";
import { activity, adminUsers, ARCHIVE_PROVIDERS, OWN_ITEM_BASE, ownItem } from "./browser-console/agency-answers";
import { receiverUnit } from "./browser-console/receiver";
import { LINK_PICTURE, LINK_PREVIEWS, PICTURES_SENDER, SESSION_SENDER } from "./browser-console/rooms";
import { releasedUnit, screenUnit } from "./browser-console/screen-units";
import { BASE, notFound, silentStream, state, TOKEN } from "./browser-console/state";
import { WatchedChildren } from "./children";
import { inMemoryScope } from "./dev-scope";
import { HARNESS_NAMED_UNIT, HARNESS_SCREEN_UNITS, harnessNamedTitle } from "./harness-screens";
import { mailServersAnswer } from "./mail-servers";
import { capturedMachines, capturedReadings } from "./node-machines";
import { orgBrainAnswer } from "./org-brain";
import { removalAnswer } from "./removal-units";
import { addressOf, BROWSER_CONSOLE_PREFIX, dropScratchDatabase, ScratchDatabase, sweepScratchDatabases } from "./web-database";

const started = performance.now();
const CLIENT = new URL("../..", import.meta.url).pathname;
const CONSOLE_DIR = join(CLIENT, "apps/web");
const SERVER_DIR = join(CLIENT, "../server");

// Held low for the database server the accounts are written to, which other work shares.
const ACCOUNTS_AT_ONCE = 8;
const SCRATCH_PREFIX = "bmo-web-browser-console-";
// How long a scratch folder that names no console is left before a sweep takes it: past any console's run.
const UNNAMED_SCRATCH_MS = 24 * 3_600_000;

// Every other console's scratch folder whose console is gone taken away, however that console ended: one naming a
// process that no longer runs here, and one naming none that last changed past a day ago (docs/checks.md, 「Running
// the console-driven browser files」). A folder it cannot take is named on the error stream and left.
function sweepScratchFolders(own: string): void {
  for (const name of readdirSync(tmpdir())) {
    const folder = join(tmpdir(), name);

    if (!name.startsWith(SCRATCH_PREFIX) || folder === own) continue;

    try {
      const named = readFileSync(join(folder, "console.pid"), "utf8").trim();
      const gone = /^\d+$/.test(named)
        ? !existsSync(`/proc/${named}`)
        : Date.now() - statSync(folder).mtimeMs > UNNAMED_SCRATCH_MS;

      if (gone) rmSync(folder, { recursive: true, force: true });
    } catch (error) {
      const unnamed = (error as NodeJS.ErrnoException).code === "ENOENT";

      try {
        if (unnamed && Date.now() - statSync(folder).mtimeMs > UNNAMED_SCRATCH_MS) rmSync(folder, { recursive: true, force: true });
      } catch (left) {
        console.error(`the scratch sweep leaves ${folder}: ${left}`);
      }
    }
  }
}

const scratch = mkdtempSync(join(tmpdir(), SCRATCH_PREFIX));

// The process this console runs as, kept in its scratch folder, so a later console takes the folder once this one is
// gone, however it ended.
writeFileSync(join(scratch, "console.pid"), `${process.pid}\n`);
sweepScratchFolders(scratch);
const servers: { stop: (force?: boolean) => void }[] = [];
// The stand-in bmo-mail's address, once it stands.
let mailAddress = "";
const database = `${BROWSER_CONSOLE_PREFIX}${process.pid}`;
const databaseUrl = addressOf(database);
// The database this harness makes for its own console and drops again, declared here: what the account model step
// may clear is limited to it (docs/checks.md, 「The account model on a scratch console」).
const consoleDatabase = new ScratchDatabase(databaseUrl);

// A port nothing listens on now, taken by listening once and letting go.
function freePort(): number {
  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response(null) });
  const port = probe.port;

  probe.stop(true);

  if (port === undefined) {
    throw new Error("no port was given to listen on");
  }

  return port;
}

// A process that ends before the harness stops leaves the console unable to answer, so the harness stops
// everything with a failure naming it, keeping the scratch folder whose logs say why.
const children = new WatchedChildren(({ name, code, signal }) => {
  console.error(`the ${name} process ended (${signal ?? `exit ${code}`}); its log is in ${join(scratch, `${name}.log`)}`);
  void stop(true, 1);
});

function start(command: string, args: string[], env: Record<string, string>, cwd: string, name: string): void {
  children.start({ command, args, env, cwd, name, log: join(scratch, `${name}.log`) });
}

async function run(command: string, args: string[], env: Record<string, string>, cwd: string): Promise<void> {
  const ran = Bun.spawn([command, ...args], { cwd, env: { ...process.env, ...env }, stdout: "pipe", stderr: "pipe" });

  if ((await ran.exited) !== 0) {
    throw new Error(`${command} ${args.join(" ")} ended ${ran.exitCode}: ${await new Response(ran.stderr).text()}`);
  }
}

// Runs `one` over every item, no more than `atOnce` at a time; once one fails or the harness stops, none further starts.
async function eachAtOnce<T>(items: readonly T[], atOnce: number, one: (item: T) => Promise<void>): Promise<void> {
  const left = [...items];
  const worker = async (): Promise<void> => {
    for (let item = left.shift(); item !== undefined && !stopping; item = left.shift()) {
      try {
        await one(item);
      } catch (error) {
        left.length = 0;
        throw error;
      }
    }
  };

  await Promise.all(Array.from({ length: atOnce }, worker));
}

// A login's cookie as a browser would hold it, taken from the console's own sign-in.
async function signIn(name: string, password: string, at: string): Promise<string> {
  const reply = await fetch(`${at}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, password })
  });

  if (!reply.ok) throw new Error(`${name} could not sign in: ${reply.status}`);

  return reply.headers.get("set-cookie")!.split(";")[0]!;
}

async function answering(what: string, address: string, seconds: number): Promise<void> {
  const end = Date.now() + seconds * 1000;

  while (Date.now() < end) {
    try {
      if ((await fetch(address)).ok) {
        return;
      }
    } catch {
      // Not listening yet.
    }

    await Bun.sleep(500);
  }

  throw new Error(`${what} did not answer at ${address} within ${seconds}s; its log is in ${scratch}`);
}

// The storage places as bmo-artifact's stand-in answers them (its `docs/api.md`, 「Storage places」): the local place and
// a SharePoint library with the settings it takes, and a link's value judged — a SharePoint value naming its site, drive
// and a folder naming the document's number — and put on the account service's chain in the caller's name, naming
// bmo-artifact as the kind's declarer; any other value refused 400 `bad-request`.
async function storageAnswer(path: string, request: Request): Promise<Response | null> {
  if (path === "/storage-places" && request.method === "GET") {
    return Response.json({
      places: [
        { name: "local", description: "local", fields: [] },
        {
          name: "sharepoint",
          description: "sharepoint",
          fields: [
            { key: "site", shape: "text", required: true },
            { key: "drive", shape: "text", required: true },
            { key: "folder", shape: "text", required: true },
            { key: "account", shape: "number", required: false }
          ]
        }
      ]
    });
  }

  const link = /^\/storage\/([^/]+)$/.exec(path)?.[1];

  if (link === undefined || request.method !== "PUT") return null;

  const { value } = (await request.json()) as { value: Record<string, unknown> | null };
  const judged = value === null || value.place === "local" || (value.place === "sharepoint" && typeof value.site === "string" && typeof value.drive === "string" && String(value.folder ?? "").includes("{document}"));

  if (!judged) return Response.json({ code: "bad-request", error: "the storage value does not read" }, { status: 400 });

  return await fetch(`http://127.0.0.1:${state.accountServicePort}/chain/kinds/artifact.storage/links/${link}/value`, {
    method: "PUT",
    headers: { authorization: `Bearer ${TOKEN}`, "owner-key": request.headers.get("owner-key") ?? "", "declared-by": "artifact", "content-type": "application/json" },
    body: JSON.stringify({ value })
  });
}

// What each unit's stand-in answers, read from that unit's documented routes; anything else is the unit's own
// not-found. The tests serve the rest of what they measure through the page's routes themselves.
const UNITS: Record<string, (path: string, request: Request) => Response | null | Promise<Response | null>> = {
  AGENCY: agencyUnit,
  JOB: (path, request) => {
    if (path === "/events") return silentStream();
    // A member's own item, one for each account a board asks after by its `account` label, read whole by its number
    // too, so the TODO panel of a member stands on the items their own supervisors filed (docs/web.md, the TODO
    // panel's section).
    const label = path === "/items" ? new URL(request.url).searchParams.get("label") : null;
    const account = /^account=(\d+)$/.exec(label ?? "")?.[1];

    if (account !== undefined) return Response.json({ items: [ownItem(Number(account))], more: false });

    const ownNumber = /^\/items\/(\d+)$/.exec(path)?.[1];

    if (ownNumber !== undefined && Number(ownNumber) > OWN_ITEM_BASE) return Response.json(ownItem(Number(ownNumber) - OWN_ITEM_BASE));

    if (path === "/items" || path === "/questions" || path === "/queues") return Response.json({ items: [], more: false });
    if (path === "/queue/holds") return Response.json({ paused: false });

    return null;
  },
  RECEIVER: receiverUnit,
  BRAIN: () => null,
  // The brain again, for organisations' memories (tests/support/org-brain.ts).
  ORG_BRAIN: (path, request) => orgBrainAnswer(path, request),
  // The node service, its machines as a running one answers them (tests/support/node-machines.ts), stamped now: the
  // monitor's own reads are served from them, so a file driving the monitor through the console's server reads what
  // the service sends. It lists no node, so the monitor's tiles are the machines its answer names.
  NODE: (path, request) => {
    if (path === "/nodes") return Response.json({ items: [], more: false });
    if (path === "/machines") return Response.json(capturedMachines());

    const readings = /^\/machines\/([^/]+)\/readings$/.exec(path);

    if (readings !== null) {
      return Response.json(capturedReadings(decodeURIComponent(readings[1]!), Number(new URL(request.url).searchParams.get("after"))));
    }

    const one = /^\/machines\/([^/]+)$/.exec(path);
    const machine = one === null ? undefined : capturedMachines().items.find((item) => item.name === decodeURIComponent(one[1]!));

    return machine === undefined ? null : Response.json(machine);
  },
  // The first screen names the console's own members service under `calls`, and the second names nothing; the third
  // is released while the console runs.
  SCREEN_A: (path) => screenUnit(HARNESS_SCREEN_UNITS[0], path, ["people"]),
  SCREEN_B: (path) => screenUnit(HARNESS_SCREEN_UNITS[1], path),
  SCREEN_RELEASED: (path, request) => releasedUnit(HARNESS_SCREEN_UNITS[2], path, request),
  // A screen standing in a member's own menu and among the administrator services for the administrator, named by
  // another word for each.
  SCREEN_NAMED: (path) =>
    screenUnit(
      HARNESS_NAMED_UNIT,
      path,
      [],
      { sidebarSection: "account", sidebarSections: { administrator: "administration" }, sidebarTitles: { member: `${HARNESS_NAMED_UNIT}.member_title` } },
      { title: harnessNamedTitle("administrator"), member_title: harnessNamedTitle("member") }
    ),
  ARTIFACT: (path, request) => storageAnswer(decodeURIComponent(path), request),
  // bmo-mail, for the organisation screen's mail servers (tests/support/mail-servers.ts).
  MAIL: (path, request) => mailServersAnswer(path, request, `http://127.0.0.1:${state.accountServicePort}`, TOKEN),
  TELEGRAM: () => null,
  CACHE_SIREN: () => null,
  CACHE_WARMER: (path) => path === "/round" ? Response.json({ stopped: false }) : null
};

let stopping = false;
// The test run `--run` started, while it runs.
let tests: ReturnType<typeof Bun.spawn> | null = null;

// Stops everything it started; the scratch folder goes with it unless a failure named the logs kept there. It ends
// with `code`, or with a failure where the database cannot be dropped.
async function stop(keepScratch = false, code = 0): Promise<void> {
  if (stopping) {
    return;
  }

  stopping = true;

  tests?.kill();
  for (const server of servers) server.stop(true);
  await children.stop();

  try {
    await dropScratchDatabase(database);
  } catch (error) {
    console.error(`the scratch database ${database} is left: ${error}`);
    process.exit(1);
  }

  if (!keepScratch) rmSync(scratch, { recursive: true, force: true });
  process.exit(code);
}

const [mode, ...files] = process.argv.slice(2);

// A test run cut off is no pass, so `--run` ends a signal with the shell's code for it.
process.on("SIGINT", () => void stop(false, mode === "--run" ? 130 : 0));
process.on("SIGTERM", () => void stop(false, mode === "--run" ? 143 : 0));

try {
  const units: Record<string, string> = {};

  for (const [unit, answer] of Object.entries(UNITS)) {
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      idleTimeout: 0,
      fetch: async (request) => {
        const path = new URL(request.url).pathname;
        const answered = removalAnswer(unit, path, request) ?? (await answer(path, request));

        // A route the agency does not serve is named on the harness's own output, so a run shows every call the
        // console made past the agency's documented routes.
        if (answered === null && unit === "AGENCY") console.error(`agency stand-in: not served: ${request.method} ${path}`);

        return answered ?? notFound();
      }
    });

    servers.push(server);
    units[`${unit}_ADDRESS`] = `http://127.0.0.1:${server.port}`;
    units[`${unit}_TOKEN`] = TOKEN;
  }

  // The tool host's control socket, answering bmo-explorer's link preview and card picture for the console's tool
  // session, whose token stands in a file beside it (docs/boundary.md, 「The web beyond the units」).
  const toolSocket = join(scratch, "mcp-host.sock");
  const toolToken = join(scratch, "web-console.token");

  writeFileSync(toolToken, `${TOKEN}\n`);
  servers.push(Bun.serve({
    unix: toolSocket,
    fetch: async (request) => {
      if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) return Response.json({ code: "unauthorized", error: "no session" }, { status: 401 });

      const call = (await request.json()) as { namespace: string; name: string; input: { address: string } };
      const address = new URL(call.input.address);
      const answer = (result: Record<string, unknown>) => Response.json({ namespace: call.namespace, name: call.name, result, spentMs: 1 });
      const failed = answer({ content: [{ type: "text", text: "upstream-failed" }], isError: true });

      if (call.name === "link_preview") {
        const preview = LINK_PREVIEWS[address.pathname];

        return preview === undefined ? failed : answer({ content: [], structuredContent: { url: address.href, ...preview(address.origin) } });
      }

      if (call.name === "fetch_raster" && address.pathname === "/link-page/picture.png") {
        return answer({ content: [{ type: "image", data: LINK_PICTURE.toString("base64"), mimeType: "image/jpeg" }] });
      }

      return failed;
    }
  }));

  // A stand-in for bmo-mail, the road the platform's own mail goes through (docs/accounts.md, 「The platform's own
  // mail」): one outgoing server kept for the platform, and every system mail handed to it kept, read back at
  // `GET /sent` by the files that follow a mail's link.
  const sentMails: Record<string, unknown>[] = [];
  const mail = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => {
      const path = new URL(request.url).pathname;

      if (path === "/sent") return Response.json({ mails: sentMails });
      if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) return Response.json({ code: "unauthorized", error: "no token" }, { status: 401 });
      if (path === "/outgoing-servers") return Response.json({ items: [{ id: "relay-a", name: "Relay A", host: "relay.example.test" }], more: false });

      if (path === "/system-mails" && request.method === "POST") {
        sentMails.push((await request.json()) as Record<string, unknown>);

        return Response.json({ sent: true });
      }

      return Response.json({ code: "not-found", error: "no such route" }, { status: 404 });
    }
  });

  servers.push(mail);
  mailAddress = `http://127.0.0.1:${mail.port}`;

  // A stand-in for bmo-secret, the store the account service's secret routes front (docs/accounts.md, 「The secret
  // store」; bmo-secret's `docs/api.md`): each space's secrets kept in memory by name, written whole or laid line by
  // line over what the name holds, listed with the keys of a text value's lines where every line carries one, and
  // never answered back, so the screens list, add, replace and remove a secret as the live store lets them.
  const spaces = new Map<string, Map<string, { value: Buffer; changedAt: number }>>();
  const refusedBy = (status: number, code: string, error: string) => Response.json({ code, error }, { status });
  const lineKeys = (value: Buffer): string[] | undefined => {
    let text: string;

    try {
      text = value.length <= 16 * 1024 ? new TextDecoder("utf-8", { fatal: true }).decode(value) : "";
    } catch {
      return undefined;
    }

    const lines = text.split("\n").filter((line) => line !== "");

    return lines.length > 0 && lines.every((line) => line.includes("=")) ? lines.map((line) => line.slice(0, line.indexOf("="))) : undefined;
  };
  const secretStore = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => {
      if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) return refusedBy(401, "unauthorized", "no token");

      const parts = new URL(request.url).pathname.split("/").filter((part) => part !== "").map((part) => decodeURIComponent(part));
      const key = parts[1];

      if (parts[0] !== "spaces" || key === undefined) return refusedBy(404, "not-found", "no such route");

      const held = spaces.get(key) ?? new Map<string, { value: Buffer; changedAt: number }>();

      if (parts.length === 2) {
        if (request.method === "DELETE") spaces.delete(key);

        return Response.json({ key, files: held.size });
      }

      const name = parts[3];

      if (parts[2] !== "secrets" || parts.length > 4) return refusedBy(404, "not-found", "no such route");

      if (name === undefined) {
        const listed = [...held.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

        return Response.json({ secrets: listed.map(([one, kept]) => ({ name: one, bytes: kept.value.length, changedAt: kept.changedAt, keys: lineKeys(kept.value) })) });
      }

      if (request.method === "DELETE") {
        if (!held.delete(name)) return refusedBy(404, "not-found", "no secret stands under the name");

        return new Response(null, { status: 204 });
      }

      if (request.method !== "PUT") return refusedBy(404, "not-found", "no such route");

      const ask = (await request.json()) as { value?: string; replace?: boolean; encoding?: string; fields?: boolean };
      const standing = held.get(name);

      if (typeof ask.value !== "string" || ask.value === "") return refusedBy(400, "empty-value", "the value is empty");
      if (standing !== undefined && ask.replace !== true && ask.fields !== true) return refusedBy(409, "secret-exists", "the name stands");

      let value = ask.encoding === "base64" ? Buffer.from(ask.value, "base64") : Buffer.from(ask.value, "utf-8");

      if (ask.fields === true && standing !== undefined) {
        // Each line laid over the line of its key, a line of a new key added after the rest.
        const lines = standing.value.toString("utf-8").split("\n").filter((line) => line !== "");

        for (const line of value.toString("utf-8").split("\n").filter((one) => one !== "")) {
          const at = lines.findIndex((one) => one.slice(0, one.indexOf("=")) === line.slice(0, line.indexOf("=")));

          if (at === -1) lines.push(line);
          else lines[at] = line;
        }
        value = Buffer.from(`${lines.join("\n")}\n`, "utf-8");
      }

      const changedAt = Date.now();

      held.set(name, { value, changedAt });
      spaces.set(key, held);

      return Response.json({ name, bytes: value.length, changedAt }, { status: standing === undefined ? 201 : 200 });
    }
  });

  servers.push(secretStore);

  await sweepScratchDatabases(BROWSER_CONSOLE_PREFIX);

  const admin = new SQL(connectionOf(addressOf("postgres")) as SQL.Options);

  await admin.unsafe(`CREATE DATABASE "${database}"`);
  await admin.close();

  const serverPort = freePort();

  state.accountServicePort = serverPort;
  const serverEnv = {
    BMO_WEB_SERVER_DATABASE__URL: databaseUrl,
    BMO_WEB_SERVER_SERVER__TOKEN: TOKEN,
    BMO_WEB_SERVER_SERVER__LISTEN: `127.0.0.1:${serverPort}`,
    BMO_WEB_SERVER_NAMES__CHAT_AGENT: "agent-a",
    // The agency stand-in, so a fixed line naming a supervisor names it by the label the agency gives it.
    BMO_WEB_SERVER_AGENCY__BASE: units.AGENCY_ADDRESS!,
    BMO_WEB_SERVER_AGENCY__TOKEN: TOKEN,
    // The receiver stand-in, whose rooms' leaders and members the entry check reads.
    BMO_WEB_SERVER_RECEIVER__BASE: units.RECEIVER_ADDRESS!,
    BMO_WEB_SERVER_RECEIVER__TOKEN: TOKEN,
    // The bmo-secret stand-in, the store the account service's secret routes front.
    BMO_WEB_SERVER_SECRETS__BASE: `http://127.0.0.1:${secretStore.port}`,
    BMO_WEB_SERVER_SECRETS__TOKEN: TOKEN,
    BMO_WEB_SERVER_MAIL__BASE: mailAddress,
    BMO_WEB_SERVER_MAIL__TOKEN: TOKEN
  };

  const consolePort = freePort();
  const buildEnv = {
    ...units,
    // The public address a mailed link is written under, the console's own.
    NUXT_PUBLIC_CONSOLE_ADDRESS: `http://127.0.0.1:${consolePort}${BASE.replace(/\/$/, "")}`,
    NUXT_SESSION_PASSWORD: "browser-console-session-password-0123456789",
    WEB_DATABASE_URL: databaseUrl,
    WEB_SERVER_ADDRESS: `http://127.0.0.1:${serverPort}`,
    WEB_SERVER_TOKEN: TOKEN,
    WEB_DATA_DIR: join(scratch, "data"),
    // The features file stands nowhere, so every feature stands (docs/web.md, 「The console's features」).
    WEB_FEATURES_FILE: join(scratch, "console-features.toml"),
    NUXT_PUBLIC_CHAT_AGENT_NAME: "agent-a",
    NUXT_PUBLIC_CHAT_AGENT_LABEL: "Agent A",
    BMO_MCP_HOST_SOCKET: toolSocket,
    POCKET_SESSION_TOKEN_FILE: toolToken,
    // The translator the screens ask, the gate's translating route relayed; the tests that read a translation answer
    // it through the page's own routes.
    NUXT_PUBLIC_BMO_UI_TRANSLATOR_SERVICE: "gate",
    NUXT_PUBLIC_BMO_UI_TRANSLATOR_PATH: "/translations",
    KEEPALIVE_CONSUMER: "console",
    DEPLOY_ROOTS: scratch,
    // No testbed program stands there, so the console reads the testbed's queue as empty and never the machine's own;
    // the test that reads a row's testbed line answers it through the page's own route.
    TESTBED_BIN: join(scratch, "no-testbed"),
    // A build folder of its own inside the checkout, so a typecheck beside it leaves what it serves alone and its
    // generated modules still resolve the console's packages.
    BMO_WEB_BUILD_DIR: ".nuxt-browser-tests",
    BMO_WEB_BASE_URL: BASE,
    BMO_WEB_SERVER_DIR: SERVER_DIR
  };

  // The app's tsconfig.json refers to the project configs Nuxt generates into `.nuxt`, and the dev server's transform
  // reads them for every file it compiles: a tree holding none yet, as a new worktree does after its install, answers
  // every page with a 500 until one is prepared (docs/checks.md, 「The console's production build」).
  if (!existsSync(join(CONSOLE_DIR, ".nuxt", "tsconfig.app.json"))) {
    await run("bun", ["--bun", "nuxi", "prepare"], { ...buildEnv, BMO_WEB_BUILD_DIR: ".nuxt" }, CONSOLE_DIR);
  }

  // The production build runs beside the rest of the preparation and is waited for before the console starts. Its build
  // folders are its own, so the change check's build and a development console keep theirs.
  const output = ".check-build/browser/output";
  const built =
    process.env.BMO_CONSOLE_TEST_BUILT === "1"
      ? children.complete({
          command: "bmo-testbed",
          args: ["run", "--", "bun", "run", "build"],
          env: { ...buildEnv, BMO_WEB_BUILD_DIR: ".check-build/browser/nuxt", BMO_WEB_OUTPUT_DIR: output },
          cwd: CONSOLE_DIR,
          name: "build",
          log: join(scratch, "build.log")
        })
      : null;

  // Its failure is read where it is waited for, so one that fails early still ends through `stop`.
  built?.catch(() => null);

  const binaryAsked = performance.now();
  const binary = await serverBinary(scratch);
  const binaryMs = performance.now() - binaryAsked;

  await run(binary, ["migrate"], serverEnv, SERVER_DIR);
  start(binary, ["serve"], serverEnv, SERVER_DIR, "server");
  await answering("the account service", `http://127.0.0.1:${serverPort}/health`, 30);

  // The user script runs the account command once the model is in force, so it is told the service to run.
  const consoleEnv = { ...buildEnv, BMO_WEB_SERVER_BIN: binary };

  state.accountService = `http://127.0.0.1:${serverPort}`;

  // The user script's account command runs the service binary, which reads the settings the service was started
  // on, so it is given them too.
  const userEnv = { ...consoleEnv, ...serverEnv };

  // The account model is brought into force before the fixture's accounts are made, so each login is the
  // service's and a member's sections are read through sumida. The move takes the console's one account as the
  // platform administrator's, which is why it runs before any other account stands. The database was made for this
  // run, so the accounts the step clears there are none.
  const serviceOptions = { address: `http://127.0.0.1:${serverPort}`, token: TOKEN };
  const moveAdministrator = await bringModelIntoForce(
    consoleDatabase,
    () => run("bun", ["scripts/user.ts", "set", ACCOUNTS[0]![0], ACCOUNTS[0]![1], "--administrator"], userEnv, CONSOLE_DIR),
    serviceOptions
  );

  // The first account links the fixture's sender 1 as any person links their own, so the messages filed under it
  // stand as that account's.
  if (moveAdministrator !== null) await linkSender(moveAdministrator, 1, moveAdministrator, serviceOptions);

  const userSets = [
    ...ACCOUNTS.map(([name, password]) => [name, password, "--administrator"]),
    ...MEMBERS.map(({ name, password }) => [name, password])
  ];
  const origin = `http://127.0.0.1:${consolePort}${BASE.replace(/\/$/, "")}`;
  const standConsole = async (): Promise<void> => {
    if (built === null) {
      const scoped = inMemoryScope("bun", ["--bun", "nuxi", "dev", "--port", String(consolePort), "--host", "127.0.0.1"]);

      start(scoped.command, scoped.args, consoleEnv, CONSOLE_DIR, "console");
    } else {
      await built;
      start("bun", [`${output}/server/index.mjs`], { ...consoleEnv, PORT: String(consolePort), HOST: "127.0.0.1", BMO_SOCKET_DIR: join(scratch, "sockets") }, CONSOLE_DIR, "console");
    }

    await answering("the console", `${origin}/login`, 240);
  };

  // The accounts are made while the console starts, whose sign-in page needs none of them.
  await Promise.all([
    eachAtOnce(userSets, ACCOUNTS_AT_ONCE, (set) => run("bun", ["scripts/user.ts", "set", ...set], userEnv, CONSOLE_DIR)),
    standConsole()
  ]);

  // Each member's sections written whole as the administrator's screen writes them, so a test's login reads a
  // rooms section that writes or one that only reads.
  const administrator = await signIn(ACCOUNTS[0]![0], ACCOUNTS[0]![1], origin);
  const listed = await fetch(`${origin}/api/users`, { headers: { cookie: administrator } });

  if (!listed.ok) throw new Error(`the users list was refused: ${listed.status}`);

  const users = (await listed.json()) as { user: string; name: string }[];

  state.sessionAccount = Number(users.find((user) => user.name === "session-acts")?.user ?? Number.NaN);
  state.placesAccount = Number(users.find((user) => user.name === "pictures")?.user ?? Number.NaN);
  if (!Number.isSafeInteger(state.sessionAccount)) throw new Error("session-acts stands in no users list");

  for (const member of MEMBERS) {
    const one = users.find((user) => user.name === member.name);

    if (one === undefined) throw new Error(`${member.name} stands in no users list`);

    const written = await fetch(`${origin}/api/users/${one.user}/sections`, {
      method: "PUT",
      headers: { cookie: administrator, "content-type": "application/json" },
      body: JSON.stringify({ sections: member.sections })
    });

    if (!written.ok) throw new Error(`${member.name}'s sections were refused: ${written.status}`);
  }

  // The account service asked in the first account's name.
  const service = (path: string, init: RequestInit = {}): Promise<Response> =>
    fetch(`http://127.0.0.1:${serverPort}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${TOKEN}`,
        "owner-key": users.find((user) => user.name === ACCOUNTS[0]![0])!.user,
        "content-type": "application/json"
      }
    });
  // The second stand-in screen is an app (docs/accounts.md, 「An app's two settings」): its two kinds declared as the
  // unit publishing it would declare them — its `on` kind raising at a person's own link alone — offered and on
  // wherever nobody says otherwise, so every reader holds it as they always have until a test switches it on or off
  // for a company of its own.
  for (const [setting, mode, levels] of [["offered", "narrowing", ["platform", "unit"]], ["on", "nearest", ["platform", "unit", "person"]]] as const) {
    const key = `app.${HARNESS_SCREEN_UNITS[1]}.${setting}`;
    const declared = await service(`/chain/kinds/${key}`, {
      method: "PUT",
      body: JSON.stringify({
        key,
        declaredBy: HARNESS_SCREEN_UNITS[1],
        description: `Whether the ${HARNESS_SCREEN_UNITS[1]} app is ${setting}`,
        shape: "flag",
        choices: [],
        mode,
        default: true,
        rules: setting === "offered",
        levels,
        unitPermission: "manage",
        personWriter: "both",
        personRaises: setting === "on"
      })
    });

    if (!declared.ok) throw new Error(`the app kind ${key} was refused: ${declared.status} ${await declared.text()}`);
  }

  // The agency's own kinds on the delegation chain, declared as the agency declares them as it stands: repository
  // management, personal apps and a person's own local AI (the agency's
  // `policy/organisation.toml`), and the
  // organisation's instructions, the persona's choice and the person's own instructions (its `policy/prompt-layers.toml`),
  // and what a person may change of the agents supplied to them, and each provider's two kinds (its `src/chain.rs`).
  // Whether organisation supply stands open is the account
  // service's own kind, declared as it stands.
  const agencyKinds: readonly { key: string; shape: string; mode: string; levels: readonly string[]; fallback?: unknown; choices?: readonly string[]; rules: boolean; personWriter: string }[] = [
    { key: "personal-apps.make", shape: "flag", mode: "narrowing", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "personal-apps.network", shape: "flag", mode: "narrowing", levels: ["platform", "unit"], fallback: false, rules: true, personWriter: "heads" },
    { key: "personal-apps.secrets", shape: "flag", mode: "narrowing", levels: ["platform", "unit"], fallback: false, rules: true, personWriter: "heads" },
    { key: "personal-apps.share-scope", shape: "keys", mode: "narrowing", levels: ["platform", "unit"], fallback: ["team", "heads"], choices: ["team", "heads", "company"], rules: true, personWriter: "heads" },
    { key: "personal-apps.share-review", shape: "flag", mode: "nearest", levels: ["platform", "unit"], fallback: false, rules: true, personWriter: "heads" },
    { key: "personal-apps.install", shape: "flag", mode: "narrowing", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "supply.personal-local-ai", shape: "flag", mode: "narrowing", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "repositories.manage", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "agency.org-instructions", shape: "text", mode: "layered", levels: ["platform", "unit"], rules: false, personWriter: "heads" },
    { key: "agency.persona", shape: "keys", mode: "nearest", levels: ["platform", "unit", "person"], fallback: ["own"], choices: ["own", "none"], rules: true, personWriter: "both" },
    { key: "agency.own-agents", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "agency.road-choice", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "agency.personal-instructions", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "agency.agent-extensions", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    // Whether each provider may be gone out on under a link, and the models of it withheld there (its `src/chain.rs`).
    ...ARCHIVE_PROVIDERS.flatMap((code) => [
      { key: `provider.${code}.offered`, shape: "flag", mode: "narrowing", levels: ["platform", "unit"], fallback: true, rules: true, personWriter: "heads" },
      { key: `provider.${code}.withheld-models`, shape: "json", mode: "layered", levels: ["platform", "unit", "person"], rules: false, personWriter: "heads" }
    ])
  ];

  for (const { key, shape, mode, levels, fallback, choices = [], rules, personWriter } of agencyKinds) {
    const declared = await service(`/chain/kinds/${key}`, {
      method: "PUT",
      body: JSON.stringify({
        key,
        declaredBy: "agency",
        description: key,
        shape,
        choices,
        mode,
        ...(fallback === undefined ? {} : { default: fallback }),
        rules,
        levels,
        unitPermission: "manage",
        personWriter
      })
    });

    if (!declared.ok) throw new Error(`the agency's kind ${key} was refused: ${declared.status} ${await declared.text()}`);
  }

  // One model withheld at the platform's link, written as the console writes a list the agency judged, so a unit's
  // list stands it chosen and decided above.
  const platformWithheld = await fetch(`http://127.0.0.1:${serverPort}/chain/kinds/provider.deepseek.withheld-models/links/platform/value`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${TOKEN}`,
      "owner-key": users.find((user) => user.name === ACCOUNTS[0]![0])!.user,
      "declared-by": "agency",
      "content-type": "application/json"
    },
    body: JSON.stringify({ value: { withheld: ["deepseek-flash"] } })
  });

  if (!platformWithheld.ok) throw new Error(`the platform's withheld model was refused: ${platformWithheld.status} ${await platformWithheld.text()}`);

  // The brain's two layers a reading may leave out, declared as the brain declares them as it stands (its
  // `docs/design.md`, 「The layers a reading takes」): flags narrowing down the chain, read by default.
  for (const key of ["brain.global", "brain.organisation"]) {
    const declared = await service(`/chain/kinds/${key}`, {
      method: "PUT",
      body: JSON.stringify({ key, declaredBy: "brain", description: key, shape: "flag", choices: [], mode: "narrowing", default: true, rules: true, levels: ["platform", "unit"], unitPermission: "manage", personWriter: "heads" })
    });

    if (!declared.ok) throw new Error(`the brain's kind ${key} was refused: ${declared.status} ${await declared.text()}`);
  }

  // bmo-artifact's storage setting, declared as bmo-artifact declares it as it stands (its `docs/artifact.md`, 「The
  // setting」).
  const storage = await service("/chain/kinds/artifact.storage", {
    method: "PUT",
    body: JSON.stringify({
      key: "artifact.storage",
      declaredBy: "artifact",
      description: "artifact.storage",
      shape: "json",
      choices: [],
      mode: "nearest",
      rules: false,
      levels: ["platform", "unit"],
      unitPermission: "manage",
      personWriter: "heads"
    })
  });

  if (!storage.ok) throw new Error(`the artifact's storage kind was refused: ${storage.status} ${await storage.text()}`);

  // bmo-mail's servers a link offers, declared as bmo-mail declares it as it stands (its `docs/api.md`, 「Servers」).
  const mailServers = await service("/chain/kinds/mail.servers", {
    method: "PUT",
    body: JSON.stringify({
      key: "mail.servers",
      declaredBy: "mail",
      description: "mail.servers",
      shape: "json",
      choices: [],
      mode: "layered",
      rules: false,
      levels: ["platform", "unit"],
      unitPermission: "manage",
      personWriter: "heads"
    })
  });

  if (!mailServers.ok) throw new Error(`the mail servers kind was refused: ${mailServers.status} ${await mailServers.text()}`);

  const adminRow = users.find((user) => user.name === ACCOUNTS[0]![0]);

  if (adminRow === undefined) throw new Error("the first fixture account stands in no users list");
  state.adminUser = Number(adminRow.user);

  for (const [name] of ACCOUNTS) {
    const row = users.find((user) => user.name === name);

    if (row !== undefined) adminUsers.add(String(row.user));
  }

  const subjectRow = users.find((user) => user.name === "person-agents-subject");

  if (subjectRow === undefined) throw new Error("person-agents-subject stands in no users list");
  state.agentsSubject = Number(subjectRow.user);
  // The supply pages' account of a person's own stands under the same person.
  activity.account = state.agentsSubject;
  // The media room's reader and the session test's each have a sender of their own, linked as the administrator links
  // one, naming himself.
  for (const [name, sender] of [["pictures", PICTURES_SENDER], ["session-acts", SESSION_SENDER]] as const) {
    const reader = users.find((user) => user.name === name);

    if (reader === undefined) throw new Error(`${name} stands in no users list`);

    const linked = await service(`/users/${reader.user}/senders/${sender}`, { method: "PUT" });

    if (!linked.ok) throw new Error(`the ${name} sender link was refused: ${linked.status} ${await linked.text()}`);
  }

  // A node service a unit declares, read on a node alone and shown by its own name (docs/accounts.md, 「Node services」).
  const declared = await service("/node-services/desk-mail", { method: "PUT", body: JSON.stringify({ key: "desk-mail", label: "Desk Mail" }) });

  if (!declared.ok) throw new Error(`the node service desk-mail was refused: ${declared.status} ${await declared.text()}`);

  // The system mail set to the stand-in's server, and each account security member's email kept and verified through
  // the link it was mailed.
  const mailSet = await service("/mail", { method: "PUT", body: JSON.stringify({ server: "relay-a", from: "system@example.test", fromName: "BMO", secret: null }) });

  if (!mailSet.ok) throw new Error(`the system mail was refused: ${mailSet.status} ${await mailSet.text()}`);

  for (const [name] of SECURITY_MEMBERS) {
    const one = users.find((user) => user.name === name);

    if (one === undefined) throw new Error(`${name} stands in no users list`);

    const own = { authorization: `Bearer ${TOKEN}`, "owner-key": one.user, "content-type": "application/json" };
    const at = `http://127.0.0.1:${serverPort}/users/${one.user}`;
    const profiled = await fetch(`${at}/profile`, { method: "POST", headers: own, body: JSON.stringify({ fullName: name, jobTitle: "", landline: "", mobile: "", email: `${name}@example.test` }) });
    const asked = await fetch(`${at}/email/verification`, { method: "POST", headers: own, body: JSON.stringify({ linkBase: origin }) });
    const link = String((sentMails.at(-1) as { text?: string } | undefined)?.text ?? "");
    const token = /token=([^\s]+)/.exec(link)?.[1] ?? "";
    const verified = await fetch(`http://127.0.0.1:${serverPort}/email-verifications/${token}`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}` } });

    if (!profiled.ok || !asked.ok || !verified.ok) throw new Error(`${name}'s email was not verified: ${profiled.status} ${asked.status} ${verified.status}`);
  }

  const took = (ms: number) => Math.round(ms / 1000);

  console.error(`the console was prepared in ${took(performance.now() - started)}s, ${took(binaryMs)}s of it for the server binary`);

  if (mode !== "--run") {
    console.log(origin);
    // The stand-in bmo-mail, whose `GET /sent` the account security files read the mails from.
    console.log(`BMO_CONSOLE_TEST_MAIL=${mailAddress}`);
  } else {
    const ready = performance.now();

    tests = Bun.spawn(["bun", "test", ...(files.length > 0 ? files : ["tests/browser"])], {
      cwd: CLIENT,
      env: { ...process.env, BMO_CONSOLE_TEST_URL: origin, BMO_CONSOLE_TEST_MAIL: mailAddress },
      stdio: ["ignore", "inherit", "inherit"]
    });

    const code = await tests.exited;
    const seconds = (from: number, to: number) => Math.round((to - from) / 1000);
    const ended = performance.now();

    const waited = built === null ? undefined : readFileSync(join(scratch, "build.log"), "utf8").split("\n").findLast((line) => /^testbed: (ok|FAILED)/.test(line));

    if (waited !== undefined) console.log(`the build's run: ${waited}`);
    console.log(`browser tests: prepared in ${seconds(started, ready)}s, ran in ${seconds(ready, ended)}s, ${seconds(started, ended)}s in all`);
    await stop(code !== 0, code);
  }
} catch (error) {
  console.error(error);
  await stop(true, 1);
}
