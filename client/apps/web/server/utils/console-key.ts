import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// The console's own key (docs/accounts.md, 「Relations」): the console is the principal `service:web`, and the file
// `env/identity/web.token` under the data root holds the key that says so. It is read once per process, as a call
// first needs it, and it is the bearer of every call to a unit that judges callers by their key. It is never logged
// and never reaches the browser: only the console's own server reads this module.

/** The namespace the console calls under: its key's file is named after it, and its relations are `service:web`. */
export const CONSOLE_NAMESPACE = "web";

/** The folder under the data root the units' keys stand in, one `<namespace>.token` file each. */
export const IDENTITY_FOLDER = "env/identity";

// The units that judge a caller by its key, by the setting prefix their address stands under (`<NAME>_ADDRESS`):
// the console sends them its key as the bearer. A unit the list does not name is called with the token its own
// setting names, as before; the list is the console's own and changes where a unit begins to take keys.
export const KEYED_UNITS: ReadonlySet<string> = new Set([
  "AGENCY",
  "RECEIVER",
  "FACE",
  "JOB",
  "GATE",
  "BRAIN",
  "ORG_BRAIN",
  "NODE",
  "POCKET",
  "APPROVAL",
  "ATTENDANCE",
  "CALENDAR",
  "ARTIFACT",
  "ARBITER",
  "CACHE_SIREN",
  "CACHE_WARMER",
  "DISCORD",
  "DRIVE",
  "MAIL",
  "NOTE",
  "PROJECT",
  "SCHEDULE",
  "RESEARCH",
  "REVIEW",
  "WORK",
  "REMOTE",
  "THEATER",
  "VOC",
  "VOICE"
]);

// The setting prefix of the account service, which takes the key as the header `Caller-Key` beside its own bearer.
export const ACCOUNT_SERVICE_UNIT = "WEB_SERVER";

/** The header the account service reads a calling unit's key in. */
export const CALLER_KEY_HEADER = "Caller-Key";

/** The data root a settings table names: `BMO_DATA_DIR`, else the deployment's own under the home folder. */
function rootOf(environment: Record<string, string | undefined>): string {
  const named = environment.BMO_DATA_DIR?.trim() ?? "";

  return named === "" ? join(homedir(), ".local/share/bmo/data") : named;
}

/** The file the console's key stands in, under the data root the settings name. */
export function consoleKeyFile(environment: Record<string, string | undefined> = process.env): string {
  return join(rootOf(environment), IDENTITY_FOLDER, `${CONSOLE_NAMESPACE}.token`);
}

// The keys read so far, by file: a key found stands for the life of the process.
const read = new Map<string, string>();

/** The console's key, read from its file the first time and held after, or null where the file stands nowhere or
 * holds nothing. */
export function consoleKey(environment: Record<string, string | undefined> = process.env): string | null {
  const file = consoleKeyFile(environment);
  const held = read.get(file);

  if (held !== undefined) return held;

  let text: string;

  try {
    text = readFileSync(file, "utf8").trim();
  } catch {
    return null;
  }

  if (text === "") return null;

  read.set(file, text);

  return text;
}

/** Forgets every key read, so the next call reads its file again. For a test that moves the data root. */
export function forgetConsoleKeys(): void {
  read.clear();
}
