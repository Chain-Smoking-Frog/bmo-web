import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, defineComponent, h, nextTick, ref, watch } from "vue";

import { roomItems } from "../../../apps/web/app/domain/screens";
import "../../support/render-page";
import { createApp } from "../document-app";

import type { Component } from "vue";

// Making and joining a shared room, issuing its invite code and marking it in the sidebar (docs/web.md, 「Shared
// rooms」). Each component is mounted with the library's controls stood in for.

interface Sent {
  path: string;
  body: unknown;
}

const sent: Sent[] = [];
let refusal: string | null = null;

const ISSUED = { code: "code-a", expiresAt: 1_800_000_000 };

Object.assign(globalThis, {
  computed,
  ref,
  watch,
  useI18n: () => ({ t: (key: string) => key }),
  useState: <T>(_: string, made: () => T) => ref(made()),
  useAppConfig: () => ({ bmoUi: {} }),
  $fetch: async (path: string, options?: { body?: unknown }) => {
    sent.push({ path, body: options?.body });
    if (refusal !== null) throw { data: { message: refusal } };

    return path.endsWith("/invite-code") ? ISSUED : { chatId: -5 };
  }
});

const loaded = async (name: string): Promise<Component> => ((await import(new URL(`../../../apps/web/app/components/${name}.vue`, import.meta.url).pathname)) as { default: Component }).default;
const Shared = await loaded("SharedRoomDialog");
const Invite = await loaded("InviteCodeDialog");
const Row = await loaded("SidebarRoom");

const field = defineComponent({ setup: (_, { slots }) => () => h("div", slots.default?.()) });
const input = defineComponent({
  props: { modelValue: { type: String, default: "" } },
  emits: ["update:modelValue"],
  setup: (props, { emit }) => () => h("input", { value: props.modelValue, onInput: (event: Event) => emit("update:modelValue", (event.target as HTMLInputElement).value) })
});
const STANDINS: Record<string, Component> = {
  SettingsDialog: field,
  UFormField: field,
  UInput: input,
  UTextarea: input,
  UButton: defineComponent({ setup: () => () => h("button") }),
  ContentSkeleton: field,
  SkeletonBar: field,
  UIcon: defineComponent({ setup: () => () => h("i") }),
  UNavigationMenu: defineComponent({
    props: { items: { type: Array, required: true } },
    setup: (props, { slots }) => () => h("div", slots["item-trailing"]?.({ item: props.items[0], ui: {} }))
  })
};

beforeAll(() => {
  GlobalRegistrator.register();
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await nextTick();
};

function mounted(render: () => unknown): HTMLElement {
  const app = createApp({ render });
  const root = document.createElement("div");

  app.config.globalProperties.$t = (key: string) => key;
  for (const [name, standin] of Object.entries(STANDINS)) app.component(name, standin);
  document.body.replaceChildren(root);
  app.mount(root);

  return root;
}

async function asked(way: "share" | "join", words: string): Promise<{ root: HTMLElement; added: unknown[]; open: () => boolean }> {
  const standing = ref<"share" | "join" | null>(way);
  const added: unknown[] = [];
  const root = mounted(() => h(Shared, { way: standing.value, "onUpdate:way": (value: "share" | "join" | null) => (standing.value = value), onAdded: (room: unknown) => added.push(room) }));
  const text = root.querySelector("input")!;

  sent.length = 0;
  text.value = words;
  text.dispatchEvent(new Event("input"));
  await settled();
  root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await settled();

  return { root, added, open: () => standing.value !== null };
}

describe("a shared room's dialogs", () => {
  test("make a room by its title and hand it on", async () => {
    refusal = null;
    const { added, open } = await asked("share", " a room ");

    expect(sent).toEqual([{ path: "/api/rooms/shared", body: { title: "a room" } }]);
    expect(added).toEqual([{ chatId: -5 }]);
    expect(open()).toBe(false);
  });

  test("come into a room by its code", async () => {
    refusal = null;
    const { added } = await asked("join", " code-a ");

    expect(sent).toEqual([{ path: "/api/rooms/join", body: { code: "code-a" } }]);
    expect(added).toEqual([{ chatId: -5 }]);
  });

  test("say a refusal and stay open with nothing added", async () => {
    refusal = "a refusal";
    const { root, added, open } = await asked("join", "code-a");

    expect(root.querySelector("[data-shared-room-failure]")?.textContent).toBe("a refusal");
    expect(added).toEqual([]);
    expect(open()).toBe(true);
  });

  test("issue an invite code as they open, and say why where none is issued", async () => {
    refusal = null;
    sent.length = 0;
    let root = mounted(() => h(Invite, { chatId: -5, open: true }));

    await settled();
    expect(sent.map((one) => one.path)).toEqual(["/api/rooms/-5/invite-code"]);
    expect(root.querySelector("[data-invite-code]")?.textContent).toBe("code-a");
    expect(root.querySelector("[data-invite-code-until]")).not.toBeNull();

    refusal = "not allowed";
    root = mounted(() => h(Invite, { chatId: -5, open: true }));
    await settled();
    expect(root.querySelector("[data-invite-code-failure]")?.textContent).toBe("not allowed");
    expect(root.querySelector("[data-invite-code]")).toBeNull();
  });
});

describe("a shared room's row", () => {
  const row = (federated: boolean) => roomItems((key: string) => key, [{ chatId: -5, title: "a room", federated, unread: 0 } as never], new Map(), "/")[0]!;

  test("wears the shared mark, and another room's does not", async () => {
    expect(mounted(() => h(Row, { room: row(true), collapsed: false })).querySelector("[data-room-shared]")?.getAttribute("aria-label")).toBe("room.label.shared_room");
    expect(mounted(() => h(Row, { room: row(false), collapsed: false })).querySelector("[data-room-shared]")).toBeNull();
  });
});
