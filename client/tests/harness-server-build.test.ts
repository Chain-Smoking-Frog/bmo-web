import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { keepServer, SERVER, serverKey, takeServer } from "./support/server-build";

// The harness's store of built account servers (docs/checks.md, 「The account model on a scratch console」): a console
// must never stand on a binary of another source than its checkout's.

const scratch = mkdtempSync(join(tmpdir(), "bmo-web-server-build-"));

process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));

function write(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function git(folder: string, ...args: string[]): void {
  expect(Bun.spawnSync(["git", "-C", folder, ...args]).success).toBe(true);
}

describe("the harness's kept servers", () => {
  test("the key follows the server's source, in the checkout and in a crate taken from outside it", () => {
    const repository = join(scratch, "web");
    const outside = join(scratch, "sdk");

    write(join(repository, "Cargo.toml"), '[workspace.dependencies]\nserde = "1"\nroad = { path = "../sdk/crates/road" }\n');
    write(join(repository, "server/src/main.rs"), "one");
    write(join(outside, "Cargo.toml"), "[workspace]\n");
    write(join(outside, "crates/road/src/lib.rs"), "one");
    for (const folder of [repository, outside]) {
      git(folder, "init", "--quiet");
      git(folder, "add", ".");
    }

    let last = serverKey(repository);
    const changed = (): boolean => {
      const before = last;

      last = serverKey(repository);

      return last !== before;
    };

    write(join(repository, "server/tests/main.rs"), "a test");
    expect(changed()).toBe(false);
    write(join(repository, "server/src/main.rs"), "two");
    expect(changed()).toBe(true);
    write(join(repository, "server/src/new.rs"), "untracked");
    expect(changed()).toBe(true);
    write(join(outside, "crates/road/src/lib.rs"), "two");
    expect(changed()).toBe(true);
    write(join(outside, "Cargo.toml"), "[workspace]\nresolver = \"3\"\n");
    expect(changed()).toBe(true);
    rmSync(join(repository, "server/src/main.rs"));
    expect(changed()).toBe(true);
  });

  test("a fourth binary drops the one used longest ago, and taking one counts as using it", () => {
    const cache = join(scratch, "cache");
    const into = join(scratch, "taken");
    const binary = join(scratch, "built");
    const keep = (key: string): void => {
      write(binary, key);
      keepServer(cache, key, binary);
    };
    const aged = (key: string, secondsAgo: number): void => {
      const at = new Date(Date.now() - secondsAgo * 1000);

      utimesSync(join(cache, key, SERVER), at, at);
    };

    expect(takeServer(cache, "first", into)).toBe(false);
    keep("first");
    keep("second");
    keep("third");
    aged("first", 300);
    aged("second", 200);
    aged("third", 100);
    expect(takeServer(cache, "first", into)).toBe(true);
    expect(readFileSync(into, "utf8")).toBe("first");
    keep("fourth");
    expect(["first", "second", "third", "fourth"].filter((key) => existsSync(join(cache, key)))).toEqual(["first", "third", "fourth"]);
  });
});
