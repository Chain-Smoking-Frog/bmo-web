import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// The platform mode (docs/accounts.md, 「The platform mode」): the one start setting that says whether the units judge
// permissions, kept as a bare word in the data root's `env/platform-mode`. The console is the console mode's own, so it
// reads the file once as it starts and refuses to start where the file says `standalone`; a missing, unreadable or
// empty file, or any other word, is console mode, said in one line.

export type PlatformMode = "standalone" | "console";

/** The file under the data root the mode is kept in. */
export const MODE_FILE = "env/platform-mode";

/** The data root: `BMO_DATA_DIR`, else the deployment's own under the home folder, as the account service reads it. */
export function dataRoot(): string {
  const named = process.env.BMO_DATA_DIR?.trim() ?? "";

  return named === "" ? join(homedir(), ".local/share/bmo/data") : named;
}

/** The mode a data root's file says, and the line to log where the file named none. */
export function readPlatformMode(root: string = dataRoot()): { mode: PlatformMode; note: string | null } {
  const file = join(root, MODE_FILE);
  let word: string;

  try {
    word = readFileSync(file, "utf8").trim();
  } catch (error) {
    const why = (error as NodeJS.ErrnoException).code ?? "unreadable";

    return { mode: "console", note: `${file} cannot be read (${why}), so permissions are judged as in console mode` };
  }

  if (word === "standalone" || word === "console") return { mode: word, note: null };

  return { mode: "console", note: `${file} names no platform mode (\`${word}\`), so permissions are judged as in console mode` };
}

/** Whether the console stands on a data root: the line to log where the file named no mode, or a refusal where it
 * says `standalone`, since the console does not run in standalone mode. */
export function consoleStands(root: string = dataRoot()): string | null {
  const { mode, note } = readPlatformMode(root);

  if (mode === "standalone") {
    throw new Error(`the console does not run in standalone mode, which ${join(root, MODE_FILE)} names; the console judges permissions in console mode alone`);
  }

  return note;
}
