import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import ts from "typescript";

import { sortReferences } from "../apps/web/modules/typecheck";

// The console's type check is incremental and checks every project on what its files hold (docs/web.md, the static
// check). The generated projects are read as the check wrote them.

const APP = join(import.meta.dir, "../apps/web");

test("type references stand in one order, whatever order they were gathered in", () => {
  const gathered = [{ types: "b" }, { path: "c.d.ts" }, { types: "a" }];
  const otherwise = gathered.toReversed();

  sortReferences(gathered);
  sortReferences(otherwise);

  expect(gathered).toEqual([{ types: "a" }, { types: "b" }, { path: "c.d.ts" }]);
  expect(otherwise).toEqual(gathered);
});

test("every project the check reads is incremental, with build info of its own outside the build folder", () => {
  const references: { path: string }[] = ts.readConfigFile(join(APP, "tsconfig.json"), ts.sys.readFile).config.references;
  const host = { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} };
  const options = references.map(({ path }) => {
    const config = join(APP, path);

    return ts.getParsedCommandLineOfConfigFile(config.endsWith(".json") ? config : join(config, "tsconfig.json"), {}, host)!.options;
  });
  const buildInfos = options.map((one) => ts.getTsBuildInfoEmitOutputFilePath(one)!);

  expect(options.map((one) => one.incremental)).toEqual(references.map(() => true));
  expect(new Set(buildInfos).size).toBe(references.length);
  expect(buildInfos.filter((file) => file.includes("/.nuxt/"))).toEqual([]);
});

test("the check marks the generated configs changed, so no project is passed over on its root files alone", async () => {
  const { scripts } = await Bun.file(join(APP, "package.json")).json();

  expect(scripts.typecheck).toStartWith("touch -c .nuxt/tsconfig.*.json && ");
});

// The patched compiler (client/patches): without it a file's first change after a build from nothing has every file
// reaching it checked again.
test("the compiler records a file's declaration signature on its first build", async () => {
  const folder = await mkdtemp(join(tmpdir(), "bmo-typecheck-"));
  try {
    const compilerOptions = { incremental: true, noEmit: true, types: [] };
    await writeFile(join(folder, "tsconfig.json"), JSON.stringify({ compilerOptions, files: ["one.ts"] }));
    await writeFile(join(folder, "one.ts"), "export const one = 1;\n");

    const built = Bun.spawnSync([process.execPath, Bun.resolveSync("typescript/lib/tsc.js", APP), "-b", folder]);
    expect(built.exitCode).toBe(0);
    const { fileNames, fileInfos } = await Bun.file(join(folder, "tsconfig.tsbuildinfo")).json();

    expect(fileInfos[fileNames.indexOf("./one.ts")].signature).toBeString();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
