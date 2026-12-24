// The account server binaries a harness has built, kept under a key made from the source they were built of
// (docs/checks.md, 「The account model on a scratch console」), so checkouts whose server source is the same build it
// once.

import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";

/** The binary's name, as the server crate names it. */
export const SERVER = "bmo-web-server";

// How many binaries are kept, each being large.
const KEPT = 3;

// What of the repository the binary is built from; `relations.toml` is compiled into it.
const SOURCES = ["server", "Cargo.toml", "Cargo.lock", "relations.toml", ":(exclude)server/tests", ":(exclude)server/client/tests"];

interface Manifest {
  workspace?: { dependencies?: Record<string, string | { path?: string }> };
}

export function serverCache(): string {
  return join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "bmo-web", "servers");
}

/**
 * The key of the server's source as the working tree of `repository` holds it, with the crates the workspace takes by
 * a path outside it and the root manifest of each such crate's repository.
 */
export function serverKey(repository: string): string {
  const hash = createHash("sha256");
  // A label never holds the folder a checkout stands in, so every checkout makes the same key.
  const take = (label: string, file: string): void => {
    let content: Buffer;

    try {
      content = readFileSync(file);
    } catch (error) {
      // Listed by git and deleted in the working tree.
      if (isMissing(error)) return;
      throw error;
    }

    hash.update(`${label}\0${content.length}\0`).update(content);
  };

  for (const file of listed(repository, SOURCES)) take(file, join(repository, file));

  const manifest = Bun.TOML.parse(readFileSync(join(repository, "Cargo.toml"), "utf8")) as Manifest;

  for (const [name, dependency] of Object.entries(manifest.workspace?.dependencies ?? {})) {
    if (typeof dependency === "string" || dependency.path === undefined) continue;

    const folder = resolve(repository, dependency.path);
    const within = relative(repository, folder);

    if (!within.startsWith("..") && !isAbsolute(within)) continue;

    for (const file of listed(folder, ["."])) take(`${name}/${file}`, join(folder, file));
    take(`${name}:workspace`, join(git(folder, "rev-parse", "--show-toplevel").trim(), "Cargo.toml"));
  }

  return hash.digest("hex");
}

/** Copies the binary kept under `key` to `into`, marking it used; false where none is kept. */
export function takeServer(cache: string, key: string, into: string): boolean {
  const kept = join(cache, key, SERVER);

  try {
    copyFileSync(kept, into);
    utimesSync(kept, new Date(), new Date());
  } catch (error) {
    // None kept, or another console's pruning took it just now.
    if (isMissing(error)) return false;
    throw error;
  }

  return true;
}

/** Keeps `binary` under `key` and drops all but the most recently used few. */
export function keepServer(cache: string, key: string, binary: string): void {
  const folder = join(cache, key);
  const writing = join(folder, `${SERVER}.${process.pid}.writing`);

  mkdirSync(folder, { recursive: true });
  copyFileSync(binary, writing);
  renameSync(writing, join(folder, SERVER));

  const oldest = readdirSync(cache)
    .map((name) => ({ name, used: usedAt(join(cache, name)) }))
    .sort((a, b) => b.used - a.used)
    .slice(KEPT);

  for (const { name } of oldest) rmSync(join(cache, name), { recursive: true, force: true });
}

// A folder still being written holds no binary yet and counts by its own age.
function usedAt(folder: string): number {
  return (statSync(join(folder, SERVER), { throwIfNoEntry: false }) ?? statSync(folder, { throwIfNoEntry: false }))?.mtimeMs ?? 0;
}

// The files of `folder` git tracks or would add, by their names from it.
function listed(folder: string, paths: string[]): string[] {
  const names = git(folder, "ls-files", "-coz", "--exclude-standard", "--", ...paths).split("\0");

  return [...new Set(names.filter((name) => name !== ""))].sort();
}

function git(folder: string, ...args: string[]): string {
  const ran = Bun.spawnSync(["git", "-C", folder, ...args], { stdout: "pipe", stderr: "pipe" });

  if (!ran.success) throw new Error(`git ${args[0]} failed in ${folder}: ${ran.stderr.toString()}`);

  return ran.stdout.toString();
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}
