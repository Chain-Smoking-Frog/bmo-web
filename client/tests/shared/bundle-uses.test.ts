import { expect, test } from "bun:test";

import { bundleUses, misfits } from "../../apps/web/shared/bundle-uses";

// What a minified bundle takes of the shared libraries is read off all of its files, and what the console does not
// offer of it is named (docs/web.md, 「Screens a unit brings」).

const BUNDLE: Record<string, string> = {
  "/console/bundle.js":
    'import Vue,{ref as r,computed as c}from"vue";import*as router from"vue-router";import{"Late"as l}from"./chunk.js";export{a as b,gone}from"ui/kit";const x=()=>import("./lazy.js"),y=()=>import(r);import.meta.url;',
  "/console/chunk.js": 'import"ui/side";import{ref}from"vue";export*from"ui/all";export const Late=1;',
  "/console/lazy.js": 'import{Missing}from"ui/kit";import{ref}from"./chunk.js";import("ui/unshared");'
};

const read = async (address: string) => BUNDLE[new URL(address).pathname]!;

test("names are read through minified imports, re-exports and the chunks reached late", async () => {
  const uses = await bundleUses("http://unit.invalid/console/bundle.js", read);

  expect(Object.fromEntries([...uses].map(([path, names]) => [path, [...names].sort()]))).toEqual({
    vue: ["computed", "default", "ref"],
    "vue-router": [],
    "ui/kit": ["Missing", "a", "gone"],
    "ui/side": [],
    "ui/all": [],
    "ui/unshared": []
  });
});

test("a name or a path the console lacks is one line, and what it offers is none", async () => {
  const uses = await bundleUses("http://unit.invalid/console/bundle.js", read);
  const offers = { vue: ["computed", "default", "ref"], "vue-router": [], "ui/kit": ["a", "gone"], "ui/side": [], "ui/all": [] };

  expect(misfits(uses, offers)).toEqual(["ui/kit offers no Missing", "the console shares no ui/unshared"]);
});

test("a file of another origin is never read", async () => {
  const asked: string[] = [];
  const foreign = async (address: string) => {
    asked.push(address);

    return 'import"https://elsewhere.invalid/x.js";';
  };

  await expect(bundleUses("http://unit.invalid/bundle.js", foreign)).rejects.toThrow("not the bundle's own");
  expect(asked).toEqual(["http://unit.invalid/bundle.js"]);
});
