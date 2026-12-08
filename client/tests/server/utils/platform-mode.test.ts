import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { consoleStands, readPlatformMode } from "../../../apps/web/server/utils/platform-mode";

// The platform mode the console reads once as it starts (docs/accounts.md, 「The platform mode」): the data root's
// `env/platform-mode`, its two words read as written, a missing file or any other word judged as console mode and
// said, and `standalone` refusing the start, since the console runs in console mode alone.

const root = mkdtempSync(join(tmpdir(), "platform-mode-"));

afterAll(() => rmSync(root, { recursive: true, force: true }));

function kept(text: string): void {
  mkdirSync(join(root, "env"), { recursive: true });
  writeFileSync(join(root, "env/platform-mode"), text);
}

describe("the platform mode", () => {
  test("reads its two words, and a missing file or any other word as console mode said", () => {
    const missing = readPlatformMode(join(root, "none"));

    expect(missing.mode).toBe("console");
    expect(missing.note).toContain("env/platform-mode");

    kept("standalone\n");
    expect(readPlatformMode(root)).toEqual({ mode: "standalone", note: null });

    kept(" console\n");
    expect(readPlatformMode(root)).toEqual({ mode: "console", note: null });

    for (const word of ["", "Standalone", "personal"]) {
      kept(word);
      expect(readPlatformMode(root).mode).toBe("console");
      expect(readPlatformMode(root).note).toContain("console mode");
    }
  });

  test("refuses the console's start in standalone mode alone", () => {
    kept("console\n");
    expect(consoleStands(root)).toBeNull();

    kept("other\n");
    expect(consoleStands(root)).toContain("console mode");

    kept("standalone\n");
    expect(() => consoleStands(root)).toThrow("does not run in standalone mode");
  });
});
