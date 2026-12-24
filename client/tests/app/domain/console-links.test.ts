import { describe, expect, mock, test } from "bun:test";
import { defineComponent } from "vue";

import type { LinkPage, LinkPress } from "../../../apps/web/app/domain/console-links";
import type { LentSideTab } from "../../../apps/web/app/domain/side-lend";
import type { ConsoleScreen } from "../../../apps/web/shared/console-bundles";

// How a pressed link to the console is opened (docs/web.md, 「The side panel」).

// The screens' own module reaches the bundle loader, whose shared libraries only the build provides.
mock.module("#console-shared", () => ({ shared: {} }));

const { consoleAddress, linkDecision } = await import("../../../apps/web/app/domain/console-links");

const ORIGIN = "http://console.invalid";
const PUBLIC = "https://public.invalid/base";
const at = (path: string) => `${ORIGIN}/base${path}`;

const screen = (screenPath: string, tabbed?: true) => ({ screenPath, ...(tabbed === undefined ? {} : { tabbed }) }) as ConsoleScreen;
const tab = (shares: boolean): LentSideTab => ({ value: "a", label: "a", icon: "i", shares, component: defineComponent({}) });

function press(href: string, facts: Partial<LinkPress> = {}): LinkPress {
  return { href, target: "_blank", button: 0, modified: false, handled: false, opensInSide: false, leavesSide: false, download: false, item: false, inBubble: false, ...facts };
}

function page(facts: Partial<LinkPage> = {}): LinkPage {
  return {
    bases: [PUBLIC, `${ORIGIN}/base/`],
    origin: ORIGIN,
    baseURL: "/base/",
    path: "/rooms/1",
    signedIn: true,
    framed: false,
    screens: [screen("/unit-a"), screen("/unit-b", true)],
    matches: (path) => path.startsWith("/rooms/"),
    opener: true,
    lent: null,
    ...facts
  };
}

const way = (href: string, facts: Partial<LinkPress> = {}, standing: Partial<LinkPage> = {}) => linkDecision(press(href, facts), page(standing)).way;

describe("a pressed link", () => {
  test("is left to the browser for another button, a modifier, a press already taken and a marked link", () => {
    const marks: Partial<LinkPress>[] = [{ button: 1 }, { modified: true }, { handled: true }, { leavesSide: true }, { download: true }, { item: true }];

    expect(marks.map((facts) => way(at("/rooms/2"), facts))).toEqual(marks.map(() => "leave"));
  });

  test("is left to the browser where it is no address of the console, or one with no page", () => {
    const addresses = ["http://other.invalid/base/rooms/2", `${ORIGIN}/based/rooms/2`, "mailto:tester@example.invalid", at("/api/unit-a/file")];

    expect(addresses.map((href) => way(href))).toEqual(addresses.map(() => "leave"));
  });

  test("is read at the origin it is followed from, whichever of the console's addresses names it", () => {
    expect(linkDecision(press(`${PUBLIC}/rooms/2?todo=3#end`), page())).toEqual({ way: "go", href: at("/rooms/2?todo=3#end"), path: "/rooms/2", to: "/rooms/2?todo=3#end" });
    expect(consoleAddress(PUBLIC, ["not an address", PUBLIC], ORIGIN, "/base/")?.path).toBe("/");
  });

  test("goes there in this window where it would open a new one, and as it says where it would not", () => {
    expect([way(at("/rooms/2")), way(at("/unit-a/one")), way(at("/rooms/2"), { target: "" })]).toEqual(["go", "go", "leave"]);
  });

  test("leaves a secret request in a message to the message", () => {
    const href = at("/rooms/2?secret=name-a");

    expect([way(href, { inBubble: true }), way(href)]).toEqual(["leave", "go"]);
  });

  test("is left to the browser with no sign-in, unless the page is framed", () => {
    expect([way(at("/unit-a/share/key"), {}, { signedIn: false }), way(at("/rooms/2"), {}, { signedIn: false, framed: true })]).toEqual(["leave", "up"]);
  });

  test("is handed up from a frame, but not one that only moves within the frame's page", () => {
    const framed = { framed: true };

    expect([way(at("/rooms/1"), { target: "" }, framed), way(at("/rooms/1"), {}, framed), way(at("/rooms/2"), { target: "" }, framed)]).toEqual(["leave", "up", "up"]);
  });

  test("opens a share page and a marked link in the side panel", () => {
    expect([way(at("/unit-a/share/key"), { target: "" }), way(at("/unit-a/one"), { opensInSide: true })]).toEqual(["side", "side"]);
    expect(way(at("/unit-c/share/key"))).toBe("side");
  });

  test("opens an address below a tabbed screen in the side panel only while a tab that reads shares is lent", () => {
    const lent = { lent: [tab(true)] };

    expect([way(at("/unit-b/one"), {}, lent), way(at("/unit-b"), {}, lent), way(at("/unit-b/"), {}, lent), way(at("/unit-a/one"), {}, lent), way(at("/unit-b/one"))]).toEqual(["side", "go", "go", "go", "go"]);
  });

  test("falls to the next rule where the side panel has no place for it", () => {
    for (const standing of [{ opener: false }, { lent: [tab(false)] }]) {
      expect([way(at("/unit-a/share/key"), {}, standing), way(at("/unit-a/share/key"), { target: "" }, standing), way(at("/unit-c/share/key"), {}, standing)]).toEqual(["go", "leave", "leave"]);
    }
  });
});
