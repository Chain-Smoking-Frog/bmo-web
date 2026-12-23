// The stand-in units that bring a screen of their own.

import { manifestFields } from "../console-manifest";

// A unit that brings a screen of its own under the console's title bar (docs/web.md, 「Screens a unit brings」, 「The
// title bar」): its manifest, its words and its module, whose one route asks for the console's bar. The screen notes
// whether it found the console's offer and the bar standing under its own name when it mounted, and stands its action
// in its own row under the bar, as bmo-ui's contract asks, redrawing it every few frames. Its module reads
// `process.env` where it stands, as a library inside a unit's build does, so the module ends before its routes
// stand unless the console owes a `process` to it. Opened with `?styles=on` it also lays a plain rule for the
// `input` element on the page as it runs, unlayered, as an editor library inside a unit's bundle does: what a
// console control hidden by an attribute is measured against (docs/web.md, 「Screens a unit brings」). Opened with
// `?menu=on` it also draws an input menu from the console's own copy of Nuxt UI, imported by the path a unit's bundle
// imports it by (docs/web.md, 「Wording and the language pack」). The services its manifest names under `calls` are the
// ones its pages reach besides its own.
// What the stand-in screen hands a borrowed editor (tests/browser/lent-editors.test.ts): an owner's list of one item of
// its own and one shared, the calls made of its functions kept on the page.
const LENT_EDITORS = `
function lentEditor(kind, editable, offered) {
  const calls = (globalThis.__lentCalls = []);
  const call = (name, value) => { calls.push([name, ...value]); return Promise.resolve(); };
  const node = (key) => ({ key, name: key, kind: "work", agent: "coder", instruction: "", tool: null, repeat: null, commits: false, seat: null, declare: null, aside: false });
  const definition = { node: [node("a"), node("b")], edge: [{ from: "a", to: "b", when: "always", max: null }] };
  const record = (name) => ({ ...definition, name, version: 1, default: false, shared: name === "shared-flow", versions: [{ version: 1, writtenBy: "tester", writtenAt: 0 }] });
  const preset = (name) => ({ name, purpose: name + " purpose", updatedAt: 0, map: { nodes: [{ key: "a", ko: "a", en: "a", holds: "one", optional: false }], links: [] } });
  const api = kind === "pipelines"
    ? {
        list: () => Promise.resolve({ default: null, pipelines: [{ name: "own-flow", version: 1 }], shared: [{ name: "shared-flow", version: 1 }] }),
        read: (name) => Promise.resolve(record(name)),
        create: (body) => call("create", [body]).then(() => record(body.name)),
        change: (name, body) => call("change", [name, body]).then(() => record(name)),
        remove: (name) => call("remove", [name]),
        setDefault: (name) => call("setDefault", [name]),
        choices: () => Promise.resolve({ roles: [{ name: "coder", label: "coder" }], agents: [] })
      }
    : {
        list: () => Promise.resolve({ default: { name: "shared-preset", shared: true }, presets: [preset("own-preset")], shared: [preset("shared-preset")] }),
        put: (name, body) => call("put", [name, body]),
        remove: (name) => call("remove", [name]),
        setDefault: (name) => call("setDefault", [name])
      };
  const props = kind === "pipelines" ? { api, editable, layoutPrefix: "project:7/", onDirty: (dirty) => (globalThis.__lentDirty = dirty) } : { api, editable };

  return () => h("div", { "data-lent": kind, style: "display:flex;flex-direction:column;height:calc(100dvh - 7rem);min-width:0" }, [h(offered.component, props)]);
}
`;

export function screenUnit(name: string, path: string, calls: readonly string[] = [], fields: Record<string, unknown> = {}, words: Record<string, string> = { title: name }): Response | null {
  if (path === "/console-manifest") {
    return Response.json(manifestFields(name, { icon: "i-material-symbols-widgets", calls, ...fields }));
  }

  if (path === "/console/words") return Response.json({ ko: { [name]: words }, en: { [name]: words } });

  if (path === "/console/bundle.js") {
    const source = `import { defineComponent, h, inject, onBeforeUnmount, onMounted, ref } from "vue";
import InputMenu from "@nuxt/ui/components/InputMenu.vue";

// What a library inside a unit's build reads at the top of its module, before any of its own code runs.
const built = process.env.NODE_ENV;

${LENT_EDITORS}
const Screen = defineComponent({
  setup() {
    const asked = new URLSearchParams(window.location.search);
    const borrowed = asked.get("editor");
    const editors = { pipelines: inject("bmo-console-pipeline-editor", null), presets: inject("bmo-console-preset-editor", null) };
    if (borrowed !== null) return lentEditor(borrowed, asked.get("edit") !== "off", editors[borrowed]);

    const ticks = ref(0);
    const offered = inject("bmo-console-title-bar", null) !== null;
    // Asked for rows, the screen lends the side panel a tab that holds the console's job queue rows; asked for
    // \`tabs=on\`, two tabs of its own ahead of it that hold none, the first one \`own\`.
    const listed = new URLSearchParams(window.location.search).get("rows");
    const own = new URLSearchParams(window.location.search).get("tabs") === "on";
    const rows = inject("bmo-console-todo-rows", null);
    const side = inject("bmo-console-side-panel", null);
    let release = null;
    let timer = null;

    onMounted(() => {
      const lent = [];

      if (own) {
        lent.push({ value: "own", label: "own", icon: "i-material-symbols-widgets", component: defineComponent(() => () => h("p", "own tab")) });
        lent.push({ value: "other", label: "other", icon: "i-material-symbols-widgets", component: defineComponent(() => () => h("p", "other tab")) });
      }
      if (listed !== null) {
        lent.push({ value: "rows", label: "rows", icon: "i-material-symbols-widgets", component: rows.component, props: { items: listed.split(",").map(Number) } });
      }
      if (lent.length > 0) release = side.lend(() => lent);
    });
    onBeforeUnmount(() => release?.());

    onMounted(() => {
      // A rule for the element itself, laid on the page unlayered as the screen mounts: the position an
      // editor library inside a unit's bundle takes, above every rule the console lays in a layer.
      if (new URLSearchParams(window.location.search).get("styles") === "on" && document.querySelector("[data-bundle-styles]") === null) {
        const laid = document.createElement("style");

        laid.setAttribute("data-bundle-styles", "on");
        laid.textContent = "input { display: flex }";
        document.head.append(laid);
      }

      const named = [...document.querySelectorAll("[data-title-bar] [data-slot=title]")].some((title) => title.textContent.trim() === ${JSON.stringify(name)});

      (globalThis.__screenMounts ??= []).push({ screen: ${JSON.stringify(name)}, offered, bar: named });
      timer = setInterval(() => (ticks.value += 1), 50);
    });
    onBeforeUnmount(() => clearInterval(timer));

    const menu = new URLSearchParams(window.location.search).get("menu") === "on";

    return () => h("div", { "data-screen": ${JSON.stringify(name)}, "data-build": String(built) }, [
      h("div", { "data-screen-row": ${JSON.stringify(name)} }, [h("button", { type: "button", "data-screen-action": ${JSON.stringify(name)} }, "act " + ticks.value)]),
      h("p", ${JSON.stringify(name)} + " " + ticks.value),
      menu ? h("div", { "data-screen-menu": ${JSON.stringify(name)} }, [h(InputMenu, { items: ["choice-a", "choice-b"], "aria-label": "choice" })]) : null
    ]);
  }
});

export default { routes: [{ path: "/${name}", name: ${JSON.stringify(name)}, component: Screen, meta: { consoleTitleBar: true } }] };
`;

    return new Response(source, { headers: { "content-type": "text/javascript" } });
  }

  return null;
}

// A unit that brings a screen and is released while the console runs (docs/web.md, 「Screens a unit brings」): its
// module carries its release in its name, as a content-hashed file does, and a release serves its own module alone.
// A `POST /release` releases it once more, as a deployment would between two of the console's readings of its
// manifest.
let release = 1;

export function releasedUnit(name: string, path: string, request: Request): Response | null {
  const module = `/console/bundle-${release}.js`;

  if (path === "/release" && request.method === "POST") {
    release += 1;

    return Response.json({ release });
  }

  if (path === "/console-manifest") return Response.json(manifestFields(name, { icon: "i-material-symbols-widgets", bundle: module }));
  if (path === module) return screenUnit(name, "/console/bundle.js");
  if (path === "/console/bundle.js") return null;

  return screenUnit(name, path);
}
