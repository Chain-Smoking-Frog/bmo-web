import { describe, expect, test } from "bun:test";

import { deployedConsoleEnvironment, deploymentSettings } from "./support/data-root";
import { withDeployedSettings } from "./support/deployed-settings";

// The deployment's own console environment as a harness reads it, which is how a console stood for checking reaches a
// unit the way the live console does (docs/checks.md, 「A standing dev console」): every key its lines name, the last
// line of a key standing and a value read verbatim after its first `=`; a key the caller named with a value left to
// the caller, so a harness can be pointed at another unit, and one it named empty filled from the file after all; a
// key the file names empty left out, as a setting that stands nowhere; and nothing at all on a machine holding no such
// file, where no console is deployed.

const GATE_KEYS = ["GATE_ADDRESS", "GATE_TOKEN"];

describe("the deployment's console environment as a harness reads it", () => {
  test("every key its lines name, the last line of a key standing and its value read as it stands", () => {
    const lines = [
      "# a commented line naming nothing",
      "=a line whose key is empty",
      "GATE_ADDRESS=http://127.0.0.1:3401/first",
      // The value keeps everything after its first `=`, a `#` among it: a shell or a dotenv reader would cut it.
      "GATE_TOKEN=a token # kept whole",
      "GATE_ADDRESS=http://127.0.0.1:3401",
      "GATE_EMPTY=",
      "a line holding no mark"
    ].join("\n");

    withDeployedSettings({ "web-console.env": `${lines}\n` }, () => {
      expect(deployedConsoleEnvironment()).toEqual({
        GATE_ADDRESS: "http://127.0.0.1:3401",
        GATE_TOKEN: "a token # kept whole",
        GATE_EMPTY: ""
      });
    });
  });

  test("a key the caller named with a value is left to the caller", () => {
    withDeployedSettings({ "web-console.env": "GATE_ADDRESS=http://127.0.0.1:3401\nGATE_TOKEN=the deployment's own\n" }, () => {
      // Another gate than the deployment's, and the token the caller never named still comes from the file.
      withCallerNaming({ GATE_ADDRESS: "http://127.0.0.1:3499" }, () => {
        expect(deploymentSettings(GATE_KEYS)).toEqual({ GATE_TOKEN: "the deployment's own" });
      });
    });
  });

  test("a key the caller left empty names nothing, so the deployment's own value fills it", () => {
    withDeployedSettings({ "web-console.env": "GATE_ADDRESS=http://127.0.0.1:3401\nGATE_TOKEN=the deployment's own\n" }, () => {
      // A starter that blanked a key by accident leaves the deployment's gate whole; one that means no gate moves the
      // data root aside, which the last check of this file reads.
      withCallerNaming({ GATE_ADDRESS: "", GATE_TOKEN: "  " }, () => {
        expect(deploymentSettings(GATE_KEYS)).toEqual({
          GATE_ADDRESS: "http://127.0.0.1:3401",
          GATE_TOKEN: "the deployment's own"
        });
      });
    });
  });

  test("a key the file names empty is left out, as a setting that stands nowhere", () => {
    withDeployedSettings({ "web-console.env": "GATE_ADDRESS=\nGATE_TOKEN=the deployment's own\n" }, () => {
      expect(deploymentSettings(GATE_KEYS)).toEqual({ GATE_TOKEN: "the deployment's own" });
    });
  });

  test("a machine that holds no console environment names nothing at all", () => {
    withDeployedSettings({}, () => {
      expect(deployedConsoleEnvironment()).toBeNull();
      expect(deploymentSettings(GATE_KEYS)).toEqual({});
    });
  });
});

/**
 * Runs the checks with `values` stood in the process's own environment, every one of them taken back afterwards
 * exactly as it stood, since every client test file shares this one process.
 */
function withCallerNaming(values: Record<string, string>, checks: () => void): void {
  const keys = Object.keys(values);
  const stood = keys.map((key) => process.env[key]);

  for (const [key, value] of Object.entries(values)) process.env[key] = value;

  try {
    checks();
  } finally {
    keys.forEach((key, at) => {
      const was = stood[at];

      if (was === undefined) delete process.env[key];
      else process.env[key] = was;
    });
  }
}
