import { describe, expect, test } from "bun:test";

// The side drawer takes presses while a sheet opened from it closes (docs/web.md, 「The side panel」), which the
// browser file `side-drawer-sheet-close` drives. What is held here is how it is known: the stylesheet reads a mark the
// plugin sets on the root, and no rule searches the page from its root or body with `:has()`, which made each state
// change a drawer makes as it opens a search of the whole page and the phone's drawers open late.

const css = await Bun.file(new URL("../../../apps/web/app/assets/css/main.css", import.meta.url)).text();
const plugin = await Bun.file(new URL("../../../apps/web/app/plugins/sheet-closing.client.ts", import.meta.url)).text();

describe("a closing sheet", () => {
  test("is marked on the root by the plugin, and the side drawer reads the mark", () => {
    expect(plugin).toContain('toggleAttribute("data-sheet-closing"');
    expect(css).toContain("html[data-sheet-closing] .side-drawer {");
  });

  test("is never searched for by a rule over the whole page", () => {
    expect(css).not.toMatch(/(^|[\s,}])(html|body|:root)\s*:has\(/m);
  });
});
