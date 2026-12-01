import { afterAll } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { SQL } from "bun";

import { closeWebSql, connectionOf } from "../../apps/web/server/utils/db";

// A database of the server's shape for a console test (docs/accounts.md, 「The tables」): a fresh PostgreSQL
// database on the test server, holding the console's own tables as the server's baseline migration makes them,
// named by `WEB_DATABASE_URL` for the file that asked for it and dropped when that file is done, the file failing
// if it cannot be (docs/checks.md, 「The scratch databases」). The statements are the fixture `web-tables.sql`,
// which a test holds to the server's baseline word for word.

const TABLES = readFileSync(new URL("../fixtures/web-tables.sql", import.meta.url), "utf8");

/** The test server, as the suite names it, and the machine's own socket where nothing does. */
export function testServer(): string {
  const named = process.env.BMO_TEST_POSTGRES?.trim() ?? "";

  return named === "" ? "postgres:///bmo_test?host=/var/run/postgresql" : named;
}

/** The test server's address with another database in place of its own. */
export function addressOf(database: string): string {
  const address = new URL(testServer());

  address.pathname = `/${database}`;

  return address.toString();
}

/**
 * The scratch database a harness stands its console on: the one it made or was handed as its own. A reset of what
 * a scratch database holds is handed one of these and nothing else, so it can never be pointed at a console the
 * harness does not stand (docs/checks.md, 「The account model on a scratch console」).
 *
 * The type is its own, since its marker field is private: an address read off the environment, or an object
 * carrying the same words, is not one of these. What it takes is an address naming a database of this machine's own
 * server that is no database the deployed console holds, so a harness of this machine resets no database standing on
 * another one and none holding a live console's accounts, and the declaring script stops where it stands rather than
 * reaching further.
 */
export class ScratchDatabase {
  // Read by nothing. The type is nominal through this field alone.
  readonly #declared = true;

  /** The address the console's processes, the account service and the user script are given. */
  readonly url: string;

  constructor(url: string) {
    const address = readAddress(url);

    if (address === null) throw new Error("a scratch database's address is a database address");

    const database = databaseOf(address);

    if (database === "") throw new Error("a scratch database's address names no database");
    if (!standsHere(address)) throw new Error(`a scratch database stands on this machine's own server, not ${address.host}`);

    // The live console's own database sits on this machine's server beside the scratch ones, so standing here is no
    // warrant: its name, read off the deployment's settings, is refused on its own.
    const held = deployedConsoleDatabases();
    const live = databasesIn(address).find((name) => held.includes(name));

    if (live !== undefined) throw new Error(`a scratch database is never the deployed console's own database ${live}`);

    this.url = url;
  }
}

/** The address the words make, or null where they make none. The words never come back in a refusal, since an
 * address may carry a password. */
function readAddress(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** The database an address names, empty where it names none. */
function databaseOf(address: URL): string {
  return decodeURIComponent(address.pathname.replace(/^\//, ""));
}

/**
 * Whether an address's server is this machine's own: a socket path, or a loopback host. The address of a
 * PostgreSQL server names its socket or host in a `host` parameter, which is what the console's own connection
 * reads in place of the address's host.
 */
function standsHere(address: URL): boolean {
  const server = (address.searchParams.get("host") ?? address.hostname).replace(/^\[|\]$/g, "");

  return server === "" || server.startsWith("/") || server === "localhost" || server === "::1" || server.startsWith("127.");
}

/** The data root a deployment's settings stand under: `BMO_DATA_DIR`, else the deployment's own under the home
 * folder, empty where the machine's home is unknown. The account service's verbs read the same variable. */
function dataRoot(): string {
  const named = process.env.BMO_DATA_DIR?.trim() ?? "";

  if (named !== "") return named;

  const home = homedir();

  return home === "" ? "" : join(home, ".local/share/bmo/data");
}

/** Every database an address reaches: the one its path names, and one a `dbname` parameter names over it, which a
 * connection handed the address as it stands may read in place of the path. */
function databasesIn(address: URL): string[] {
  const over = address.searchParams.get("dbname")?.trim() ?? "";

  return over === "" ? [databaseOf(address)] : [databaseOf(address), decodeURIComponent(over)];
}

/** Every database the words carry, none where they make no address. */
function databasesOfUrl(url: string): string[] {
  const read = readAddress(url);

  return read === null ? [] : databasesIn(read);
}

// The console's environment holds plain `KEY=value` lines (docs/web.md, 「Running as a service」). A value is taken
// verbatim after its first `=`, since a dotenv reader or a shell would reinterpret a `#`, a quote or a `$` in it, and
// where a key stands on several lines the last one is what the deployment reads. Only the file is read, never the
// process's own variable of the same name: a harness holds `WEB_DATABASE_URL` for the scratch database it stands.
function environmentDatabases(text: string): string[] {
  let value = "";

  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf("=");

    if (at <= 0 || line.trimStart().startsWith("#")) continue;
    if (line.slice(0, at).trim() === "WEB_DATABASE_URL") value = line.slice(at + 1).trim();
  }

  return databasesOfUrl(value);
}

/** The databases the server's settings' `[database] url` carries, read through the runtime's own TOML reader. */
function serverDatabases(text: string): string[] {
  const held = (value: unknown, key: string): unknown => (typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined);
  const url = held(held(Bun.TOML.parse(text), "database"), "url");

  return typeof url === "string" ? databasesOfUrl(url) : [];
}

/**
 * The databases one of the deployment's settings names, where the file stands. A setting that stands nowhere names
 * no deployed console, since none is installed on the machine. One that stands and cannot be read, or carries no
 * database, is a deployment nobody can tell the bounds of, so nothing is declared while it stands; the file's own
 * words never come into a refusal, since it holds tokens.
 */
function deployedDatabases(what: string, file: string, read: (text: string) => string[]): string[] {
  const root = dataRoot();

  if (root === "") return [];

  const path = join(root, file);

  if (!existsSync(path)) return [];

  let text: string;

  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error(`the scratch declaration cannot read ${what}, so no scratch database can be declared`);
  }

  let named: string[];

  try {
    named = read(text);
  } catch {
    throw new Error(`${what} cannot be read as its own shape, so no scratch database can be declared`);
  }

  if (named.length === 0) throw new Error(`${what} names no database, so no scratch database can be declared`);

  return named;
}

/** Every database the deployment's own web settings name for the console it runs, which a checking harness never
 * clears. */
function deployedConsoleDatabases(): string[] {
  return [
    ...deployedDatabases("the console's environment", "env/web-console.env", environmentDatabases),
    ...deployedDatabases("the server's settings", "env/web.toml", serverDatabases)
  ];
}

let made = 0;

/** What a test file's database is named by: this prefix, the process that made it and a count. */
const CONSOLE_PREFIX = "bmo_web_console_";

/** What the browser harness's database is named by: this prefix and the process that made it. */
export const BROWSER_CONSOLE_PREFIX = "bmo_web_browser_console_";

let consoleSwept: Promise<void> | undefined;

// How long the scratch database's drop may take, its checkpoint queued behind the test server's others.
const DROP_CEILING_MS = 60_000;

// PostgreSQL's code for a database other sessions still stand in.
const OBJECT_IN_USE = "55006";

// How many times a drop is asked while the database is still in use, each ask waiting up to five seconds.
const DROP_ASKS = 6;

/**
 * Drops a scratch database of the test server. Its own role's sessions are ended first, so a connection still
 * closing holds nothing. The drop is a plain one: dropping with FORCE also ends any autovacuum worker on the
 * database, which a role short of a superuser may not do, while a plain drop asks the worker to stop itself and
 * waits up to PostgreSQL's five seconds for it, so a drop answered that the database is still in use is asked
 * again.
 */
export async function dropScratchDatabase(name: string): Promise<void> {
  const dropping = new SQL(connectionOf(addressOf("postgres")) as SQL.Options);

  try {
    await dropping.unsafe(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND usename = current_user AND pid <> pg_backend_pid()",
      [name]
    );

    for (let asked = 1; ; asked++) {
      try {
        await dropping.unsafe(`DROP DATABASE IF EXISTS "${name}"`);

        return;
      } catch (error) {
        if ((error as { errno?: string }).errno !== OBJECT_IN_USE || asked === DROP_ASKS) throw error;
      }
    }
  } finally {
    await dropping.close();
  }
}

/** The process id a scratch database's name carries after `prefix`, alone or followed by a count. */
function processOf(name: string, prefix: string): number | undefined {
  if (!name.startsWith(prefix)) return undefined;

  const [process, count = "0", ...rest] = name.slice(prefix.length).split("_");

  if (rest.length > 0 || !/^\d+$/.test(process!) || !/^\d+$/.test(count)) return undefined;

  return Number(process);
}

/**
 * Whether process `id`, other than this one, is running on this machine. Where the process table cannot be read
 * every process counts as alive, so nothing is dropped on a guess.
 */
function lives(id: number): boolean {
  return id !== process.pid && (!existsSync("/proc/self") || existsSync(`/proc/${id}`));
}

/**
 * Drops every scratch database named by `prefix` that a dead process left. A database is left alone while its
 * process runs on this machine or a client's session is on it, so a run of another checkout's harness against
 * the same server keeps its own; this process has made none yet, so its own id counts as gone. A database the
 * sweep cannot drop is named on the error stream and left for the next run.
 */
export async function sweepScratchDatabases(prefix: string): Promise<void> {
  const listing = new SQL(connectionOf(addressOf("postgres")) as SQL.Options);
  let unattended: string[];

  try {
    const rows = (await listing.unsafe(
      "SELECT datname::text AS name FROM pg_database d WHERE NOT EXISTS (SELECT 1 FROM pg_stat_activity a WHERE a.datname = d.datname AND a.backend_type = 'client backend')"
    )) as { name: string }[];

    unattended = rows.map((row) => row.name);
  } catch (error) {
    console.error(`the scratch sweep lists no databases: ${error}`);

    return;
  } finally {
    await listing.close();
  }

  for (const name of unattended) {
    const owner = processOf(name, prefix);

    if (owner === undefined || lives(owner)) continue;

    try {
      await dropScratchDatabase(name);
    } catch (error) {
      console.error(`the scratch sweep leaves ${name}: ${error}`);
    }
  }
}

/** A database of its own for the test file that asks, made now and named by `WEB_DATABASE_URL`. */
export async function scratchWebDatabase(): Promise<string> {
  consoleSwept ??= sweepScratchDatabases(CONSOLE_PREFIX);
  await consoleSwept;

  const name = `${CONSOLE_PREFIX}${process.pid}_${made++}`;
  const admin = new SQL(connectionOf(addressOf("postgres")) as SQL.Options);

  await admin.unsafe(`CREATE DATABASE "${name}"`);
  await admin.close();

  const address = addressOf(name);
  const fresh = new SQL(connectionOf(address) as SQL.Options);

  await fresh.unsafe(TABLES).simple();
  await fresh.close();

  process.env.WEB_DATABASE_URL = address;

  // A drop waits on an immediate checkpoint of the whole test server, queued behind the creates and drops of every
  // suite running on it, and under that load one checkpoint alone outlasts a hook's default five seconds, so the
  // hook is given a ceiling of its own.
  afterAll(
    async () => {
      await closeWebSql();
      await dropScratchDatabase(name);
    },
    { timeout: DROP_CEILING_MS }
  );

  return address;
}
