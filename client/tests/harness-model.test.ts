import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { listUsers } from "../apps/web/server/utils/account-service";
import { useWebSql } from "../apps/web/server/utils/db";
import { bringModelIntoForce } from "./support/account-model";
import { standInAccountService, type StandIn } from "./support/account-service";
import { scratchDir } from "./support/scratch";
import { ScratchDatabase, scratchWebDatabase } from "./support/web-database";

// The account model on a console stood for checking (docs/checks.md, 「The account model on a scratch console」): a
// fresh account service has the console's own accounts cleared and its data move written as the console stands, so
// an organisation read answers rather than `not-in-force`; one already in force is left as it stands, its accounts
// with it; and the cleared database is the harness's own scratch database alone, the deployed console's own
// database kept out of a declaration by the name its settings give it.

// The database the harness of this file stands its console on, and the scratch database the clear may reach.
const scratch = new ScratchDatabase(await scratchWebDatabase());

const ADMINISTRATOR = { key: "1", role: "administrator" as const };
let service: StandIn | null = null;

afterEach(() => {
  service?.stop();
  service = null;
});

// Each test seeds the logins its own case names, so the table the test before it left is emptied first.
beforeEach(async () => {
  await useWebSql().run("DELETE FROM web_users");
});

// A login standing in the console's own account table, as the `user` script leaves one.
async function loginStands(name: string): Promise<void> {
  await useWebSql().run("INSERT INTO web_users (name, password_hash, created_at) VALUES ($1, $2, 1)", name, "an unused hash");
}

/** The logins the console's own account table holds, in the order it gives them. */
async function loginsHeld(): Promise<unknown[]> {
  return await useWebSql().all("SELECT name FROM web_users ORDER BY name");
}

/** A service that counts the console's own accounts as the service's move does, out of the scratch database. */
function fresh(inForce: boolean): { service: StandIn; options: { address: string; token: string } } {
  service = standInAccountService({
    inForce,
    consoleAccountsCount: async () => (await loginsHeld()).length,
    users: [{ id: 1, name: "agent-a", administrator: true }]
  });

  return { service, options: { address: service.address, token: service.token } };
}

/** What the `user` script does for the console's first account: the console's own account table takes its row. */
const firstAccount = (name: string) => async (): Promise<void> => {
  await loginStands(name);
};

describe("a scratch console's account model", () => {
  test("a fresh service has its first account made and the move written, so an organisation read answers", async () => {
    const { service, options } = fresh(false);

    await expect(listUsers(ADMINISTRATOR, options)).rejects.toMatchObject({ status: 503, code: "not-in-force" });

    expect(await bringModelIntoForce(scratch, firstAccount("agent-a"), [7], options)).toBe(true);

    expect(service.moves).toEqual([{ ownerSenders: [7] }]);
    expect((await listUsers(ADMINISTRATOR, options)).map((user) => user.name)).toEqual(["agent-a"]);
    expect(await loginsHeld()).toEqual([{ name: "agent-a" }]);
  });

  test("a service already in force makes no account, clears nothing and writes no move", async () => {
    await loginStands("agent-a");
    await loginStands("agent-b");

    const { service, options } = fresh(true);

    expect(await bringModelIntoForce(scratch, firstAccount("agent-c"), [], options)).toBe(false);

    expect(service.moves).toEqual([]);
    expect(await loginsHeld()).toEqual([{ name: "agent-a" }, { name: "agent-b" }]);
  });

  test("a scratch database holding a login an earlier run left is cleared to the one account the move carries", async () => {
    // The state a standing dev console's database is left in between runs: the login it was stood up with, and the
    // login a check of another part of the console signed its own way in under. The move carries one account and
    // refuses this console, which is how a standing console ended before its accounts were cleared.
    await loginStands("tester");
    await loginStands("agent-b");

    const { service, options } = fresh(false);

    expect(await bringModelIntoForce(scratch, firstAccount("tester"), [7], options)).toBe(true);

    expect(service.moves).toEqual([{ ownerSenders: [7] }]);
    expect(await loginsHeld()).toEqual([{ name: "tester" }]);
  });
});

describe("a scratch database's declaration", () => {
  test("this machine's own server is declared, and no other address", () => {
    expect(new ScratchDatabase("postgres:///bmo_web_console_1_0?host=/var/run/postgresql").url).toBe(
      "postgres:///bmo_web_console_1_0?host=/var/run/postgresql"
    );
    expect(new ScratchDatabase("postgres://localhost/bmo_workbench_worker?host=/var/run/postgresql").url).toBe(
      "postgres://localhost/bmo_workbench_worker?host=/var/run/postgresql"
    );
    expect(new ScratchDatabase("postgres://127.0.0.1:5432/bmo_web_console_1").url).toBe("postgres://127.0.0.1:5432/bmo_web_console_1");
    expect(new ScratchDatabase("postgres://[::1]/bmo_web_console_1").url).toBe("postgres://[::1]/bmo_web_console_1");
  });

  test("a server that is not this machine's, and an address naming no database, are refused", () => {
    expect(() => new ScratchDatabase("postgres://db.invalid:5432/console")).toThrow(/this machine/);
    expect(() => new ScratchDatabase("postgres:///console?host=db.invalid")).toThrow(/this machine/);
    expect(() => new ScratchDatabase("postgres://127.0.0.1")).toThrow(/names no database/);
    expect(() => new ScratchDatabase("no address at all")).toThrow(/database address/);
  });

  test("the database the deployed console holds is refused, read off the deployment's own settings", () => {
    // The live console's database stands on this machine's own server beside the scratch ones, so a declaration is
    // kept off it by its name, which is read off the deployment's settings rather than written here.
    withDeployedSettings(
      { "web-console.env": "WEB_SERVER_TOKEN=a token\nWEB_DATABASE_URL=postgres:///bmo_deployed_console?host=/var/run/postgresql\n" },
      () => {
        expect(() => new ScratchDatabase("postgres:///bmo_deployed_console?host=/var/run/postgresql")).toThrow(/deployed console's own database/);
        expect(() => new ScratchDatabase("postgres://127.0.0.1:5432/bmo_deployed_console")).toThrow(/deployed console's own database/);
        expect(() => new ScratchDatabase("postgres:///bmo_scratch_one?host=/var/run/postgresql&dbname=bmo_deployed_console")).toThrow(
          /deployed console's own database/
        );
        expect(new ScratchDatabase("postgres:///bmo_deployed_console_two?host=/var/run/postgresql").url).toBe(
          "postgres:///bmo_deployed_console_two?host=/var/run/postgresql"
        );
      }
    );

    // The server's settings name it too, and where a file holds a key twice its last line is the one read.
    withDeployedSettings(
      {
        "web-console.env": "WEB_DATABASE_URL=postgres:///bmo_console_earlier\nWEB_DATABASE_URL=postgres:///bmo_console_live\n",
        "web.toml": '[database]\nurl = "postgres:///bmo_server_live?host=/var/run/postgresql"\n'
      },
      () => {
        expect(() => new ScratchDatabase("postgres:///bmo_console_live?host=/var/run/postgresql")).toThrow(/deployed console's own database/);
        expect(() => new ScratchDatabase("postgres:///bmo_server_live?host=/var/run/postgresql")).toThrow(/deployed console's own database/);
        expect(new ScratchDatabase("postgres:///bmo_console_earlier?host=/var/run/postgresql").url).toBe(
          "postgres:///bmo_console_earlier?host=/var/run/postgresql"
        );
      }
    );
  });

  test("no database name is written into the declaration, since a name is refused only while a deployment names it", () => {
    withDeployedSettings({}, () => {
      expect(new ScratchDatabase("postgres:///bmo_held_console?host=/var/run/postgresql").url).toBe(
        "postgres:///bmo_held_console?host=/var/run/postgresql"
      );
    });

    withDeployedSettings({ "web-console.env": "WEB_DATABASE_URL=postgres:///bmo_held_console\n" }, () => {
      expect(() => new ScratchDatabase("postgres:///bmo_held_console?host=/var/run/postgresql")).toThrow(/deployed console's own database/);
    });
  });

  test("a deployment whose settings name no database declares nothing at all", () => {
    withDeployedSettings({ "web-console.env": "WEB_SERVER_TOKEN=a token\n" }, () => {
      expect(() => new ScratchDatabase("postgres:///bmo_web_console_9_0?host=/var/run/postgresql")).toThrow(
        /the console's environment names no database/
      );
    });

    withDeployedSettings({ "web.toml": "[database]\nurl = = \n" }, () => {
      expect(() => new ScratchDatabase("postgres:///bmo_web_console_9_1?host=/var/run/postgresql")).toThrow(/the server's settings cannot be read/);
    });
  });
});

/**
 * Runs the checks with a deployment's settings stood in a data root of their own, so the declaration reads what to
 * keep out of a file the test wrote and nothing of the machine's own. `BMO_DATA_DIR` is the only setting moved, and
 * is put back however it stood.
 */
function withDeployedSettings(files: Record<string, string>, checks: () => void): void {
  const root = scratchDir("bmo-web-deployed-settings");
  const stood = process.env.BMO_DATA_DIR;

  mkdirSync(join(root, "env"), { recursive: true });

  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, "env", name), text, { mode: 0o600 });

  process.env.BMO_DATA_DIR = root;

  try {
    checks();
  } finally {
    if (stood === undefined) delete process.env.BMO_DATA_DIR;
    else process.env.BMO_DATA_DIR = stood;
  }
}
