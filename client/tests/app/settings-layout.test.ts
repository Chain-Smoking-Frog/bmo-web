import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { parse } from "vue/compiler-sfc";

// Nothing moves as a switch is thrown, and no run of checkboxes picks several (docs/web.md, 「Settings screens」),
// read off the templates that ship.

const app = new URL("../../apps/web/app/", import.meta.url).pathname;

interface Node {
  type: number;
  tag?: string;
  props?: { type: number; name: string }[];
  children?: readonly (Node | string | symbol)[];
}

const ELEMENT = 1;
const DIRECTIVE = 7;
const BUTTONS = new Set(["IconButton", "UButton"]);
// The one table whose rows are picked several at once, to move people together.
const PICKS_ROWS = "components/OrganizationUnits.vue";

function elementsOf(node: Node): Node[] {
  return (node.children ?? []).filter((child): child is Node => typeof child === "object" && child.type === ELEMENT);
}

function has(node: Node, directive: string): boolean {
  return node.props?.some((prop) => prop.type === DIRECTIVE && prop.name === directive) ?? false;
}

function repeatedCheckboxes(node: Node, repeated = false): number {
  const here = repeated || has(node, "for");
  const own = node.tag === "UCheckbox" && here ? 1 : 0;

  return elementsOf(node).reduce((sum, child) => sum + repeatedCheckboxes(child, here), own);
}

// Buttons beside a switch that come and go: a `v-if` with no `v-else` to hold the place.
function vanishingButtons(node: Node): number {
  const children = elementsOf(node);
  const beside = children.some((child) => child.tag === "USwitch");
  const own = beside
    ? children.filter((child, at) => {
        const button = BUTTONS.has(child.tag ?? "") || (child.tag === "UTooltip" && elementsOf(child).some((one) => BUTTONS.has(one.tag ?? "")));
        const next = children[at + 1];

        return button && has(child, "if") && !(next !== undefined && has(next, "else"));
      }).length
    : 0;

  return children.reduce((sum, child) => sum + vanishingButtons(child), own);
}

function templateOf(path: string, text: string): Node {
  return parse(text, { filename: path }).descriptor.template!.ast as Node;
}

async function templates(): Promise<{ path: string; root: Node }[]> {
  const found: { path: string; root: Node }[] = [];

  for await (const path of new Glob("{pages,components,layouts}/**/*.vue").scan({ cwd: app })) {
    const text = await Bun.file(`${app}${path}`).text();

    if (text.includes("<template")) found.push({ path, root: templateOf(path, text) });
  }

  return found;
}

describe("a settings screen's layout", async () => {
  const files = await templates();

  test("several are picked from a list, never from a run of checkboxes", () => {
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((one) => one.path !== PICKS_ROWS && repeatedCheckboxes(one.root) > 0).map((one) => one.path)).toEqual([]);
  });

  test("a button beside a switch stays, disabled, rather than coming and going", () => {
    expect(files.filter((one) => vanishingButtons(one.root) > 0).map((one) => one.path).sort()).toEqual([]);
  });

  test("both are caught where they stand", () => {
    const wrong = templateOf("Wrong.vue", `<template>
      <ul><li v-for="one in all" :key="one"><div><UCheckbox /></div></li></ul>
      <div><IconButton v-if="own" /><USwitch /></div>
      <div><UButton v-if="own" /><UButton v-else /><USwitch /></div>
    </template>`);

    expect([repeatedCheckboxes(wrong), vanishingButtons(wrong)]).toEqual([1, 1]);
  });
});
