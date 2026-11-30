import { spawnSync } from "node:child_process";

// The console's development server in a memory scope of its own (docs/checks.md, the browser console): started under
// the user manager's `systemd-run --scope` with a memory ceiling, so its growth is counted against that ceiling
// rather than the unit of the pane that started it. Where the user manager cannot be asked for a scope, the command
// stands as it was given.

// The ceiling where `BMO_WEB_DEV_MEMORY_MAX` names none, and the swap it may use beside it.
const MEMORY_MAX = "8G";
const SWAP_MAX = "2G";

let answered: boolean | null = null;

// Whether the user manager makes a scope here, asked once a process.
function scopes(): boolean {
  if (answered === null) {
    const tried = spawnSync("systemd-run", ["--user", "--scope", "--quiet", "--collect", "true"], { stdio: "ignore" });

    answered = tried.status === 0;

    if (!answered) console.error("the development server starts in the unit that started it: no user scope could be made here");
  }

  return answered;
}

/** The command and arguments that start `command` in a memory scope of its own, or as given where none can be made. */
export function inMemoryScope(command: string, args: readonly string[]): { command: string; args: string[] } {
  if (!scopes()) return { command, args: [...args] };

  const ceiling = process.env.BMO_WEB_DEV_MEMORY_MAX?.trim() || MEMORY_MAX;

  return {
    command: "systemd-run",
    args: ["--user", "--scope", "--quiet", "--collect", "-p", `MemoryMax=${ceiling}`, "-p", `MemorySwapMax=${SWAP_MAX}`, command, ...args]
  };
}
