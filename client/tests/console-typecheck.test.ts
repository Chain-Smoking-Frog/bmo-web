import { expect, test } from "bun:test";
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
