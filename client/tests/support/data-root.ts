import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Where a deployment keeps its own settings, and what they say: the data root's `env/`, beside every other unit's own
// settings, holds the console's environment as plain `KEY=value` lines, which each release links to and the console's
// unit reads (`docs/web.md`, 「Running as a service」). A harness that has to reach a unit the way the live console
// does reads that file, by path, at the moment it stands, rather than keeping a copy of what only the deployment
// knows. Nothing of it is copied into a checkout or into a file a check writes, and no value read here is ever printed.

/** Where the deployment's own console environment stands under the data root. */
export const CONSOLE_ENVIRONMENT_FILE = "env/web-console.env";

/** The data root a deployment's settings stand under: `BMO_DATA_DIR`, else the deployment's own under the home
 * folder, empty where the machine's home is unknown. The account service's verbs read the same variable. */
export function dataRoot(): string {
  const named = process.env.BMO_DATA_DIR?.trim() ?? "";

  if (named !== "") return named;

  const home = homedir();

  return home === "" ? "" : join(home, ".local/share/bmo/data");
}

/** The values one of the deployment's environment files holds: every key with the value of its last line, since the
 * last line is what the deployment reads. A value is taken verbatim after its first `=`, because a dotenv reader or
 * a shell would reinterpret a `#`, a quote or a `$` in it; a commented line and one with no `=` hold nothing. */
export function environmentValues(text: string): Record<string, string> {
  const values: Record<string, string> = {};

  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf("=");

    if (at <= 0 || line.trimStart().startsWith("#")) continue;

    values[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }

  return values;
}

/**
 * The keys and values of the deployment's own console environment, or null where the machine holds no such file,
 * since no console is deployed on it. A file that stands and cannot be read is a deployment nobody can tell the
 * bounds of, and the read is left to say so rather than passed over.
 */
export function deployedConsoleEnvironment(): Record<string, string> | null {
  const root = dataRoot();

  if (root === "") return null;

  const path = join(root, CONSOLE_ENVIRONMENT_FILE);

  return existsSync(path) ? environmentValues(readFileSync(path, "utf8")) : null;
}

/**
 * The values `keys` the deployment's console environment names, which is how a harness reaches a unit the way the live
 * console reaches it. A key the process names with a value is left to the process, so whoever starts the harness can
 * point it at another unit; a key the process leaves empty names nothing, so the deployment's own value still fills
 * it — a starter that means the harness to reach no unit moves `BMO_DATA_DIR` aside rather than blanking a key. A key
 * the file names empty is left out, as a setting that stands nowhere. Where the machine holds no console environment,
 * none of them comes.
 */
export function deploymentSettings(keys: readonly string[]): Record<string, string> {
  const held = deployedConsoleEnvironment();

  if (held === null) return {};

  return Object.fromEntries(
    keys.flatMap((key) => {
      const value = held[key];
      const named = process.env[key]?.trim() ?? "";

      if (value === undefined || value === "" || named !== "") return [];

      return [[key, value] as const];
    })
  );
}
