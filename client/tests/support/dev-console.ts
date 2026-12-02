// A standing dev console for checking a checkout's screens by hand or by a browser (docs/checks.md, 「A standing dev
// console」): the account service on the checkout's own server build and the console's development server, both on
// the database and the folder its caller names, which outlive it, and the account model brought into force before
// the console opens, so a job only starts it and signs in. It stands until it is told to stop.
//
// Usage, from `client/`: `BMO_DEV_CONSOLE_DIR=<folder> WEB_DATABASE_URL=<database> BMO_DEV_CONSOLE_PORT=<port>
// BMO_DEV_CONSOLE_SERVER_PORT=<port> bun tests/support/dev-console.ts`; every other variable the caller sets reaches
// both processes as it stands.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";

import { SQL } from "bun";

import { connectionOf } from "../../apps/web/server/utils/db";
import { bringModelIntoForce, serverBinary } from "./account-model";
import { WatchedChildren } from "./children";
import { deploymentSettings } from "./data-root";
import { inMemoryScope } from "./dev-scope";
import { ScratchDatabase } from "./web-database";

const CLIENT = new URL("../..", import.meta.url).pathname;
const CONSOLE_DIR = join(CLIENT, "apps/web");
const SERVER_DIR = join(CLIENT, "../server");

// How long each process is given to answer once started; the development server bundles every library first.
const SERVER_ANSWERS_S = 30;
const CONSOLE_ANSWERS_S = 240;

// What this console needs in order to translate the way the deployed console does: the gate's address and the token
// it is called with, and the console's own settings naming the translator a screen asks (`docs/boundary.md`,
// 「Settings」). The values are the deployment's, read where it keeps them; none is written here.
const GATE_SETTINGS = ["GATE_ADDRESS", "GATE_TOKEN", "NUXT_PUBLIC_BMO_UI_TRANSLATOR_SERVICE", "NUXT_PUBLIC_BMO_UI_TRANSLATOR_PATH"];

function required(name: string): string {
  const value = process.env[name]?.trim() ?? "";

  if (value === "") throw new Error(`${name} is not set`);

  return value;
}

const folder = required("BMO_DEV_CONSOLE_DIR");
const databaseUrl = required("WEB_DATABASE_URL");
const consolePort = Number(required("BMO_DEV_CONSOLE_PORT"));
const serverPort = Number(required("BMO_DEV_CONSOLE_SERVER_PORT"));
const login = process.env.BMO_DEV_CONSOLE_LOGIN?.trim() || "tester";
const ownerSenders = (process.env.BMO_DEV_CONSOLE_OWNER_SENDERS ?? "")
  .split(",")
  .map((one) => one.trim())
  .filter((one) => one !== "")
  .map(Number);

// The database this script stands its console on, declared once here: what the account model step may clear is
// limited to it, and a database of another machine stops the script before it makes anything (docs/checks.md,
// 「The account model on a scratch console」).
const scratch = new ScratchDatabase(databaseUrl);

mkdirSync(folder, { recursive: true, mode: 0o700 });

// A key read from its file in the folder, made once where it is missing, so a restart keeps what it sealed.
function kept(name: string): string {
  const file = join(folder, name);

  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });

  return readFileSync(file, "utf8").trim();
}

const children = new WatchedChildren(({ name, code, signal }) => {
  console.error(`the ${name} process ended (${signal ?? `exit ${code}`}); its log is in ${join(folder, `${name}.log`)}`);
  void stop(1);
});

let stopping = false;

async function stop(code: number): Promise<void> {
  if (stopping) return;
  stopping = true;
  await children.stop();
  process.exit(code);
}

process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));

async function run(command: string, args: string[], env: Record<string, string>, cwd: string): Promise<void> {
  const ran = Bun.spawn([command, ...args], { cwd, env: { ...process.env, ...env }, stdout: "pipe", stderr: "pipe" });

  if ((await ran.exited) !== 0) {
    throw new Error(`${command} ${args.join(" ")} ended ${ran.exitCode}: ${await new Response(ran.stderr).text()}`);
  }
}

async function answering(what: string, address: string, seconds: number): Promise<void> {
  const end = Date.now() + seconds * 1000;

  while (Date.now() < end) {
    try {
      if ((await fetch(address)).ok) return;
    } catch {
      // Not listening yet.
    }

    await Bun.sleep(500);
  }

  throw new Error(`${what} did not answer at ${address} within ${seconds}s; its log is in ${folder}`);
}

// The database made where it does not stand yet, on the server the address names.
async function databaseStands(): Promise<void> {
  const address = new URL(databaseUrl);
  const name = decodeURIComponent(address.pathname.slice(1));

  address.pathname = "/postgres";

  const admin = new SQL(connectionOf(address.toString()) as SQL.Options);

  try {
    const found = await admin.unsafe("SELECT 1 FROM pg_database WHERE datname = $1", [name]);

    if (found.length === 0) await admin.unsafe(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
  } finally {
    await admin.close();
  }
}

try {
  await databaseStands();

  const binary = await serverBinary(folder);
  const token = kept("server.token");
  const serverAddress = `http://127.0.0.1:${serverPort}`;
  const serverEnv = {
    BMO_WEB_SERVER_SECRETS__DIR: join(folder, "secrets"),
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key.startsWith("BMO_WEB_SERVER_"))),
    BMO_WEB_SERVER_DATABASE__URL: databaseUrl,
    BMO_WEB_SERVER_SERVER__TOKEN: token,
    BMO_WEB_SERVER_SERVER__LISTEN: `127.0.0.1:${serverPort}`
  } as Record<string, string>;

  await run(binary, ["migrate"], serverEnv, SERVER_DIR);
  children.start({ command: binary, args: ["serve"], env: serverEnv, cwd: SERVER_DIR, name: "server", log: join(folder, "server.log") });
  await answering("the account service", `${serverAddress}/health`, SERVER_ANSWERS_S);

  // The console's own environment, with the server's beside it, since the account command the console and the user
  // script run reads the settings the service was started on. The gate comes from the deployment's own console
  // environment, so a screen asked of this console reaches the translator the live console reaches (`docs/checks.md`,
  // 「A standing dev console」); a gate the caller named with a value stands over the file's, and no value read there
  // is ever printed.
  const gate = deploymentSettings(GATE_SETTINGS);
  const consoleEnv = {
    ...gate,
    WEB_DATA_DIR: join(folder, "data"),
    NUXT_SESSION_PASSWORD: process.env.NUXT_SESSION_PASSWORD?.trim() || kept("session.key"),
    ...serverEnv,
    WEB_DATABASE_URL: databaseUrl,
    WEB_SERVER_ADDRESS: serverAddress,
    WEB_SERVER_TOKEN: token,
    BMO_WEB_SERVER_BIN: binary,
    BMO_WEB_SERVER_DIR: SERVER_DIR
  };

  if ((gate.GATE_ADDRESS ?? process.env.GATE_ADDRESS ?? "").trim() === "") {
    console.error("no gate reaches this dev console, so its screens ask no translation");
  }

  const password = kept("login.password");

  await bringModelIntoForce(
    scratch,
    () => run("bun", ["scripts/user.ts", "set", login, password, "--administrator"], consoleEnv, CONSOLE_DIR),
    ownerSenders,
    { address: serverAddress, token }
  );

  children.start({
    ...inMemoryScope("bun", ["--bun", "nuxi", "dev", "--host", "127.0.0.1", "--port", String(consolePort)]),
    env: consoleEnv,
    cwd: CONSOLE_DIR,
    name: "console",
    log: join(folder, "console.log")
  });

  const origin = `http://127.0.0.1:${consolePort}${(process.env.BMO_WEB_BASE_URL ?? "/").replace(/\/$/, "")}`;

  await answering("the console", `${origin}/login`, CONSOLE_ANSWERS_S);

  console.log(origin);
  // The login made with the move, and the file its password stands in.
  console.log(`BMO_DEV_CONSOLE_LOGIN=${login}`);
  console.log(`BMO_DEV_CONSOLE_PASSWORD_FILE=${join(folder, "login.password")}`);
} catch (error) {
  console.error(error);
  await stop(1);
}
