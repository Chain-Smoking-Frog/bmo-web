import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { scratchDir } from "./scratch";

// A deployment's settings stood in a data root of a test's own, so a harness reads what the test wrote and nothing
// of the machine's own. Only a test ever calls this: it moves `BMO_DATA_DIR`, which is the one setting that decides
// where a harness looks, and puts it back however it stood.

/**
 * Runs `checks` with the named files stood as the deployment's settings under a data root of their own, in the
 * folder where the console's environment and the server's settings stand. A name with no directory in it is a
 * settings file of the deployment's own; `BMO_DATA_DIR` is moved for the span of the checks alone.
 */
export function withDeployedSettings(files: Record<string, string>, checks: () => void): void {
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
