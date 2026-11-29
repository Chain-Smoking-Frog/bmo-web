// What a console stood for checking needs of its account service before anything reads it (docs/checks.md,
// 「The account model on a scratch console」): the service's binary, the checkout's own build unless one is named,
// and the account model brought into force, so no organisation read answers `not-in-force`.

import { copyFileSync } from "node:fs";
import { join } from "node:path";

import { modelState, runMove, type ServiceOptions } from "../../apps/web/server/utils/account-service";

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

/**
 * Brings the account model into force on a service whose data move has not been written: `firstAccount` makes the
 * console's one account, which the move makes the platform administrator, and the move links `ownerSenders` to it.
 * A service already in force is left as it stands and `firstAccount` is not called. Answers whether this call wrote
 * the move; a service that does not answer, refuses the move, or is still not in force after it is a failure.
 */
export async function bringModelIntoForce(
  firstAccount: () => Promise<void>,
  ownerSenders: number[],
  options: ServiceOptions
): Promise<boolean> {
  const before = await modelState(options);

  if (before === null) throw new Error(`the account service does not answer at ${options.address}`);
  if (before.inForce) return false;

  await firstAccount();

  const moved = await runMove({ ownerSenders }, options);
  const after = await modelState(options);

  if (after?.inForce !== true) {
    throw new Error(`the account model is not in force after the data move: ${after?.reason ?? "no answer"}`);
  }

  return moved.written;
}
