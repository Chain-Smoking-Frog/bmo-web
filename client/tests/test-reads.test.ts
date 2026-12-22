import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import ts from "typescript";

// The change check runs the test files a change reaches: those loading a changed file, followed through literal
// imports and `new URL(…, import.meta.url)`, and those `bmo.test_reads` in client/package.json declares for a path
// (docs/checks.md, 「Which tests a change runs」). This holds the tests to those forms, so none falls out of reach.

const CLIENT = join(import.meta.dir, "..");
const ROOT = join(CLIENT, "..");

interface Reads {
  files: string[];
  paths: string[];
}

const { bmo } = (await Bun.file(new URL("../package.json", import.meta.url)).json()) as { bmo: { test_reads: Reads[] } };

// The modules that name a file in a form the check does not follow and owe it no declaration, each for a reason.
const OWES_NOTHING: Record<string, string> = {
  "console-shared.test.ts": "resolves installed packages from the app's folder",
  "console-version.test.ts": "asks git about the checkout",
  "layer-patches.test.ts": "reads manifests, patches and installed packages, which run every test",
  "vendored-installs.test.ts": "reads manifests, vendored and installed packages, which run every test",
  "server/api/live-socket.test.ts": "resolves an installed package",
  "server/api/relay-socket.test.ts": "resolves an installed package",
  "server/remove-script.test.ts": "runs its script, named by URL, from the app's folder",
  "browser/console-ids.test.ts": "imports what a running console serves",
  "browser/todo-job-log.test.ts": "imports what a running console serves"
};

/** The forms in a module's source that name a file the change check cannot follow. */
function unfollowed(source: string): string[] {
  const found: string[] = [];
  const climbing: string[] = [];
  let readsUnderAFolder = false;

  const againstItself = (node: ts.Node): boolean =>
    ts.isNewExpression(node) && node.expression.getText() === "URL" && node.arguments?.[1]?.getText() === "import.meta.url";

  const walk = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node) && ts.isMetaProperty(node.expression) && ["dir", "dirname", "path"].includes(node.name.text)) {
      found.push(node.getText());
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const named = node.arguments[0]!;

      if (!ts.isStringLiteralLike(named) && !/^(new URL|Bun\.resolveSync)\(/.test(named.getText())) found.push(node.getText());
    }
    if (ts.isNewExpression(node) && node.expression.getText() === "URL" && node.arguments?.length === 2 && !againstItself(node)) {
      // A base spelled as a string is an address on the wire, not a folder.
      if (!node.arguments.some((one) => ts.isStringLiteralLike(one))) readsUnderAFolder = true;
    }
    if (ts.isStringLiteralLike(node) && node.text.startsWith("../")) {
      const holder = node.parent;
      const followed = ts.isImportDeclaration(holder) || ts.isExportDeclaration(holder) || againstItself(holder) || (ts.isCallExpression(holder) && holder.expression.kind === ts.SyntaxKind.ImportKeyword) || ts.isLiteralTypeNode(holder);

      if (!followed) climbing.push(node.text);
    }

    ts.forEachChild(node, walk);
  };

  walk(ts.createSourceFile("module.ts", source, ts.ScriptTarget.Latest, true));
  // A URL built under a folder reaches what stands under that folder alone, so no name may climb out of it.
  if (readsUnderAFolder) found.push(...climbing);

  return found;
}

const modules = [...new Bun.Glob("**/*.ts").scanSync({ cwd: join(CLIENT, "tests") })].sort();
const found = new Map<string, string[]>();

for (const module of modules) {
  const forms = unfollowed(await Bun.file(join(CLIENT, "tests", module)).text());

  if (forms.length > 0) found.set(module, forms);
}

// The table naming every test says nothing of what one module reads.
const declared = bmo.test_reads.flatMap((one) => one.files).filter((files) => files !== "tests/**/*.test.ts");
const isDeclared = (module: string): boolean => declared.some((files) => new Bun.Glob(files).match(`tests/${module}`));

describe("the tests the change check can reach", () => {
  test.each([
    ["import(route)", "import(route)"],
    ["join(import.meta.dir, 'a')", "import.meta.dir"],
    ["const read = (name) => new URL(name, folder); read('../a.ts');", "../a.ts"]
  ])("%s names a file the check cannot follow", (source, form) => {
    expect(unfollowed(source)).toEqual([form]);
  });

  test.each([
    'import("../a");',
    'import(new URL("../a.vue", import.meta.url).pathname);',
    "const read = (name) => new URL(name, import.meta.url); read('../a.ts');",
    "const read = (name) => new URL(name, folder); read('./a.ts');",
    "const asked = (path) => new URL(path, 'http://unit'); asked('../a');"
  ])("%s is followed", (source) => {
    expect(unfollowed(source)).toEqual([]);
  });

  test("a module naming a file that way is declared in bmo.test_reads, or says why it owes nothing", () => {
    const undeclared = [...found].filter(([module]) => !isDeclared(module) && !(module in OWES_NOTHING));

    expect(Object.fromEntries(undeclared)).toEqual({});
  });

  test("every module said to owe nothing still names a file that way", () => {
    expect(Object.keys(OWES_NOTHING).filter((module) => !found.has(module))).toEqual([]);
  });

  test("every declared glob reaches a file, so a moved file takes its declaration with it", () => {
    const reaches = (glob: string, cwd: string): boolean => !new Bun.Glob(glob).scanSync({ cwd }).next().done;
    const stale = bmo.test_reads.flatMap((one) => [
      ...one.files.filter((glob) => !reaches(glob, CLIENT)),
      ...one.paths.filter((glob) => !reaches(glob, ROOT))
    ]);

    expect(stale).toEqual([]);
  });
});
