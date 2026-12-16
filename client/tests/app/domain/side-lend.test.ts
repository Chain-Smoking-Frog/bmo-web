import { describe, expect, test } from "bun:test";
import { createSSRApp, defineComponent, h, inject } from "vue";
import { renderToString } from "vue/server-renderer";

import {
  CONSOLE_SIDE_PANEL,
  provideConsoleSidePanel,
  shareInLent,
  useLentSharing,
  useLentTab,
  useLentTabs,
  type ConsoleSidePanelOffer,
  type LentSideTab
} from "../../../apps/web/app/domain/side-lend";

// The side panel lent to a screen a unit brings (docs/web.md, 「The side panel」): the screen's tabs stand in place of
// the console's own while it stands, and a share page a link opens goes to its tab that reads shares.

const read = (path: string) => Bun.file(new URL(`../../../apps/web/${path}`, import.meta.url)).text();

const blank = defineComponent({ render: () => null });

function tabs(): LentSideTab[] {
  return [
    { value: "overview", label: "Overview", icon: "i-x", component: blank },
    { value: "notices", label: "Notices", icon: "i-x", count: 2, component: blank },
    { value: "artifacts", label: "Artifacts", icon: "i-x", shares: true, wide: true, component: blank }
  ];
}

// The offer as a screen under the layout reads it, with the reveals it made counted.
async function offered(questions?: () => void, screenOf?: () => string): Promise<{ offer: ConsoleSidePanelOffer; revealed: () => number }> {
  let revealed = 0;
  let offer: ConsoleSidePanelOffer | undefined;
  const screen = defineComponent({
    setup() {
      offer = inject<ConsoleSidePanelOffer>(CONSOLE_SIDE_PANEL);

      return () => null;
    }
  });
  const layout = defineComponent({
    setup() {
      provideConsoleSidePanel(() => revealed++, questions, screenOf);

      return () => h(screen);
    }
  });

  await renderToString(createSSRApp(layout));
  if (offer === undefined) throw new Error("the layout offered no side panel");

  return { offer, revealed: () => revealed };
}

describe("the side panel lent to a screen", () => {
  test("lent tabs stand while the screen holds them, the first shown, and go with the release", async () => {
    const { offer } = await offered();
    const lent = useLentTabs();
    const shown = useLentTab();

    expect(lent.value).toBeNull();

    const release = offer.lend(tabs);

    expect(lent.value?.map((one) => one.value)).toEqual(["overview", "notices", "artifacts"]);
    expect(shown.value).toBe("overview");

    release();
    expect(lent.value).toBeNull();
    expect(shown.value).toBeNull();
  });

  test("a release from a screen already gone leaves the tabs the next screen lent", async () => {
    const { offer } = await offered();
    const first = offer.lend(tabs);
    const next = () => tabs().slice(0, 1);

    offer.lend(next);
    first();
    expect(useLentTabs().value?.map((one) => one.value)).toEqual(["overview"]);
    offer.lend(() => []);
  });

  test("choosing a tab shows it and reveals the panel", async () => {
    const { offer, revealed } = await offered();
    const release = offer.lend(tabs);

    offer.choose("notices");
    expect(useLentTab().value).toBe("notices");
    expect(revealed()).toBe(1);
    release();
  });

  test("each screen remembers the lent tab it chose, and another lending the same tabs opens the first", async () => {
    let screen = "screen-a";
    const { offer } = await offered(undefined, () => screen);
    const shown = useLentTab();

    const releaseA = offer.lend(tabs);

    expect(shown.value).toBe("overview");
    shown.value = "notices";
    expect(shown.value).toBe("notices");
    expect(shareInLent()).toBe(true);
    expect(useLentSharing().value).toBe(true);
    releaseA();

    screen = "screen-b";
    const releaseB = offer.lend(tabs);

    expect(useLentSharing().value).toBe(false);
    expect(shown.value).toBe("overview");
    offer.choose("artifacts");
    expect(shown.value).toBe("artifacts");
    releaseB();

    screen = "screen-a";
    const backA = offer.lend(tabs);

    expect(shown.value).toBe("notices");
    backA();

    screen = "screen-b";
    const backB = offer.lend(tabs);

    expect(shown.value).toBe("artifacts");
    backB();
  });

  test("a share opened goes to the tab that reads shares, and choosing a tab leaves it", async () => {
    const { offer } = await offered();

    expect(shareInLent()).toBe(false);

    const release = offer.lend(tabs);

    expect(shareInLent()).toBe(true);
    expect(useLentTab().value).toBe("artifacts");
    expect(useLentSharing().value).toBe(true);

    useLentTab().value = "overview";
    expect(useLentSharing().value).toBe(false);
    release();
  });

  test("the way to questions is offered only where the layout gives one", async () => {
    let asked = 0;

    expect((await offered()).offer.openQuestions).toBeUndefined();

    (await offered(() => asked++)).offer.openQuestions?.();
    expect(asked).toBe(1);
  });

  test("both layouts offer the panel, and the panel draws lent tabs in place of its own", async () => {
    const admin = await read("app/layouts/default.vue");
    const member = await read("app/layouts/member.vue");

    expect(admin).toContain("provideConsoleSidePanel(");
    expect(admin).toContain("screenAt(bundles.value, path)?.name ?? path");
    expect(member).toContain("provideConsoleSidePanel(");
    expect(member).toContain("screenAt(bundles.value, path)?.name ?? path");

    const panel = await read("app/components/SidePanel.vue");

    expect(panel).toContain('<div v-else-if="lent !== null" class="flex min-h-0 flex-1 flex-col overflow-y-auto">');
    expect(panel).toContain('<ArtifactPanel v-if="lent !== null && lentShown?.shares && sharing" back @back="sharing = false" />');
    expect(await read("app/domain/side-panel.ts")).toContain('if (!shareInLent()) tab.value = "artifacts";');
  });

  test("a share page pressed in an embedded room is handed to the console framing it", async () => {
    const embedded = await read("app/layouts/embedded.vue");
    const side = await read("app/domain/side-panel.ts");

    expect(embedded).toContain("window.parent.postMessage({ kind: SHARE_MESSAGE, href: url.href");
    expect(side).toContain('window.addEventListener("message", handed);');
    expect(side).toContain("event.origin !== window.location.origin");
  });
});
