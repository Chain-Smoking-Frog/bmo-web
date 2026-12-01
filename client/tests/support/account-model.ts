// What a console stood for checking needs of its account service before anything reads it (docs/checks.md,
// 「The account model on a scratch console」): the service's binary, the checkout's own build unless one is named,
// the console's own accounts cleared off the scratch database it stands on, and the account model brought into
// force, so no organisation read answers `not-in-force`.

import { copyFileSync } from "node:fs";
import { join } from "node:path";

import { SQL } from "bun";

import { modelState, runMove, type ServiceOptions } from "../../apps/web/server/utils/account-service";
import { connectionOf } from "../../apps/web/server/utils/db";
import type { ScratchDatabase } from "./web-database";

const REPOSITORY = new URL("../../..", import.meta.url).pathname;

// The binary's name, as the server crate names it.
const SERVER = "bmo-web-server";

// One line of Cargo's JSON messages, as far as the built binary is read off it.
interface CargoMessage {
  reason?: string;
  target?: { name?: string };
  executable?: string | null;
}

/**
 * The account service's binary a console stands on: the one `BMO_WEB_SERVER_BIN` names, else the checkout's own
 * server, built through the testbed's Cargo verb and copied into `folder`, so a later build of the checkout leaves
 * the running one alone.
 */
export async function serverBinary(folder: string): Promise<string> {
  const named = process.env.BMO_WEB_SERVER_BIN?.trim() ?? "";

  if (named !== "") return named;

  const build = Bun.spawn(
    ["bmo-testbed", "cargo", "build", "-p", SERVER, "--bin", SERVER, "--message-format=json-render-diagnostics"],
    { cwd: REPOSITORY, stdout: "pipe", stderr: "inherit" }
  );
  const said = await new Response(build.stdout).text();

  if ((await build.exited) !== 0) throw new Error(`the checkout's ${SERVER} did not build (exit ${build.exitCode})`);

  const built = said
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line) as CargoMessage)
    .find((message) => message.reason === "compiler-artifact" && message.target?.name === SERVER && message.executable);

  if (built?.executable == null) throw new Error(`the build named no ${SERVER} binary`);

  const kept = join(folder, SERVER);

  copyFileSync(built.executable, kept);

  return kept;
}

// Empties the console's own account table of a scratch database, so the move finds the one account the script makes
// next (docs/checks.md, 「The account model on a scratch console」). A database that outlives a run keeps a row here
// for every login an earlier run made, and the move carries one account. Only that table is touched: the accounts
// the service itself keeps, and what a screen keys by a login, stand as they were. Every login removed is named on
// the error stream.
async function clearConsoleAccounts(database: ScratchDatabase): Promise<void> {
  const sql = new SQL(connectionOf(database.url) as SQL.Options);

  try {
    const held = (await sql.unsafe("SELECT name FROM web_users ORDER BY name")) as { name: string }[];

    if (held.length === 0) return;

    await sql.unsafe("DELETE FROM web_users");
    console.error(`the scratch console's own accounts were cleared: ${held.map((row) => row.name).join(", ")}`);
  } finally {
    await sql.close();
  }
}

/**
 * Brings the account model into force on a service whose data move has not been written, on the scratch database
 * the calling harness stands its console on: the console's own accounts are cleared there, `firstAccount` makes the
 * console's one account, which the move makes the platform administrator, and the move links `ownerSenders` to it.
 * A service already in force is left as it stands: `firstAccount` is not called, nothing is cleared and no move
 * runs. Answers whether this call wrote the move; a service that does not answer, refuses the move, or is still not
 * in force after it is a failure.
 */
export async function bringModelIntoForce(
  database: ScratchDatabase,
  firstAccount: () => Promise<void>,
  ownerSenders: number[],
  options: ServiceOptions
): Promise<boolean> {
  const before = await modelState(options);

  if (before === null) throw new Error(`the account service does not answer at ${options.address}`);
  if (before.inForce) return false;

  await clearConsoleAccounts(database);
  await firstAccount();

  const moved = await runMove({ ownerSenders }, options);
  const after = await modelState(options);

  if (after?.inForce !== true) {
    throw new Error(`the account model is not in force after the data move: ${after?.reason ?? "no answer"}`);
  }

  return moved.written;
}
