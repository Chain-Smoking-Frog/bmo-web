import { describe, expect, test } from "bun:test";

import { desktopNewWindowKeys, isDesktopNewWindowKey } from "../../../apps/web/app/domain/desktop-app";
import KO from "../../fixtures/app/domain/desktop-app.test.ko.json";

import type { NewWindowKey, WindowControls } from "../../../apps/web/app/domain/desktop-app";

// The desktop app's shortcut to another window (docs/web.md, 「The desktop app's window」): the one key that opens
// one on each platform, the Korean a composer is building no bar to it, the modifiers and the repeats that keep it
// off, and the keys the title bar's button shows in its tooltip.

// A key press as the browser hands one: the physical key, the letter the input method read from it, and what is held.
type Press = NewWindowKey & { key: string };

function press(over: Partial<Press> = {}): Press {
  return { code: "KeyN", key: "n", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, ...over };
}

// The modifier the window's own frame keeps: Ctrl where the console draws the controls, Cmd where the system's stand inset.
function held(windowControls: WindowControls): Press {
  return press(windowControls === "inset" ? { metaKey: true } : { ctrlKey: true });
}

describe("the key that opens another window", () => {
  test("is Ctrl+N where the console draws the window's controls, and Cmd+N where the system's stand inset", () => {
    expect(isDesktopNewWindowKey(held("console"), "console")).toBe(true);
    expect(isDesktopNewWindowKey(held("inset"), "inset")).toBe(true);

    // Each platform keeps its own modifier alone.
    expect(isDesktopNewWindowKey(press({ metaKey: true }), "console")).toBe(false);
    expect(isDesktopNewWindowKey(press({ ctrlKey: true }), "inset")).toBe(false);

    // Nothing held is the letter going into whatever has the caret.
    expect(isDesktopNewWindowKey(press(), "console")).toBe(false);
    expect(isDesktopNewWindowKey(press(), "inset")).toBe(false);
  });

  test("is read by where the key sits, so a composer building a Korean syllable does not hide it", () => {
    // The composer has taken the key for its own: what it reads off it is the letter, never the Latin one.
    const korean = { code: "KeyN", key: KO.jamo };

    expect(isDesktopNewWindowKey(press({ ...korean, ctrlKey: true }), "console")).toBe(true);
    expect(isDesktopNewWindowKey(press({ ...korean, metaKey: true }), "inset")).toBe(true);
    expect(isDesktopNewWindowKey(press(korean), "console")).toBe(false);
    expect(isDesktopNewWindowKey(press(korean), "inset")).toBe(false);
  });

  test("goes when another modifier is held with it, when both of them are, or when it repeats while held", () => {
    for (const windowControls of ["console", "inset"] as const) {
      const withKey = (over: Partial<NewWindowKey>): NewWindowKey =>
        press(windowControls === "inset" ? { metaKey: true, ...over } : { ctrlKey: true, ...over });

      expect(isDesktopNewWindowKey(withKey({ shiftKey: true }), windowControls)).toBe(false);
      expect(isDesktopNewWindowKey(withKey({ altKey: true }), windowControls)).toBe(false);
      expect(isDesktopNewWindowKey(withKey({ ctrlKey: true, metaKey: true }), windowControls)).toBe(false);
      expect(isDesktopNewWindowKey(withKey({ repeat: true }), windowControls)).toBe(false);
    }
  });

  test("is the one key: another key under the same modifier asks for nothing", () => {
    expect(isDesktopNewWindowKey(press({ code: "KeyM", ctrlKey: true }), "console")).toBe(false);
    expect(isDesktopNewWindowKey(press({ code: "KeyM", metaKey: true }), "inset")).toBe(false);
  });
});

describe("the keys the button's tooltip shows", () => {
  test("name the modifier the window's own frame keeps", () => {
    expect(desktopNewWindowKeys("console")).toEqual(["Ctrl", "N"]);
    expect(desktopNewWindowKeys("inset")).toEqual(["⌘", "N"]);
  });
});
