import type { Ref } from "vue";

// The desktop app's bridge (docs/web.md, 「The desktop app's window」): the app's commands the app grants the console's
// own address in its window, and nothing else. The console tells it runs in the app by the bridge answering alone; a
// browser has none, so nothing of the app is drawn there.

/** Who draws the window's controls: the console at its title bar's right end, or the system inset at the top left. */
export type WindowControls = "console" | "inset";

/** One of the app's switches as the app hands it over: its key and whether it is on. */
export interface DesktopSwitch {
  switch: string;
  on: boolean;
}

/** The update channels the app takes (jake's docs/desktop.md, 「The update channel」), in the order they are offered. */
export const DESKTOP_CHANNELS = ["stable", "preview", "nightly"] as const;

export type DesktopChannel = (typeof DESKTOP_CHANNELS)[number];

/** The channel an app whose settings name none runs on. */
export const DESKTOP_CHANNEL_DEFAULT: DesktopChannel = "stable";

/** Each channel's name, by its key in the language pack. */
export const DESKTOP_CHANNEL_WORDS = {
  stable: "desktop.label.channel_stable",
  preview: "desktop.label.channel_preview",
  nightly: "desktop.label.channel_nightly"
} as const satisfies Record<DesktopChannel, string>;

export function isDesktopChannel(value: unknown): value is DesktopChannel {
  return DESKTOP_CHANNELS.some((channel) => channel === value);
}

/** The app's settings as the bridge reads them. */
export interface DesktopSettings {
  switches: DesktopSwitch[];
  // The update channel, where the app hands one over; an app that hands none over offers no channel.
  updateChannel?: string;
  // The server the app connects to, its console's address, where the app hands one over.
  consoleUrl?: string | null;
  // The version of the app running, where the app hands one over.
  version?: string;
  // Why the app cannot change its settings file, where it cannot.
  unreadable: string | null;
  windowControls: WindowControls;
  // Whether the app opens another window on the console's call, where the app hands it over; an app that hands none
  // over opens none.
  newWindow?: boolean;
}

/** What the console knows of the app it runs in, once the bridge answered. */
export interface DesktopApp {
  windowControls: WindowControls;
  newWindow: boolean;
}

type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

interface BridgeWindow {
  __TAURI_INTERNALS__?: { invoke?: Invoke };
}

/** The switches the console has words for (jake's docs/desktop.md, 「Settings」): each one's name and, where the name
 *  needs it, the muted line under it, by their keys in the language pack. */
export const DESKTOP_SWITCH_WORDS = {
  keepControlWhileLocked: { label: "desktop.label.keep_control_while_locked", hint: "desktop.message.keep_control_while_locked" },
  closeToTray: { label: "desktop.label.close_to_tray", hint: "desktop.message.close_to_tray" },
  startAtSignIn: { label: "desktop.label.start_at_sign_in", hint: null },
  startInTray: { label: "desktop.label.start_in_tray", hint: "desktop.message.start_in_tray" },
  keepAwake: { label: "desktop.label.keep_awake", hint: "desktop.message.keep_awake" },
  useInstalledAgent: { label: "desktop.label.use_installed_agent", hint: "desktop.message.use_installed_agent" }
} as const satisfies Record<string, { label: string; hint: string | null }>;

export type DesktopSwitchKey = keyof typeof DESKTOP_SWITCH_WORDS;

export function isKnownSwitch(key: string): key is DesktopSwitchKey {
  return Object.hasOwn(DESKTOP_SWITCH_WORDS, key);
}

// The bridge's one call, where a bridge stands in this page.
function bridge(): Invoke | null {
  if (typeof window === "undefined") return null;

  const invoke = (window as BridgeWindow).__TAURI_INTERNALS__?.invoke;

  return typeof invoke === "function" ? invoke : null;
}

function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const invoke = bridge();

  if (invoke === null) return Promise.reject(new Error("no desktop app bridge"));

  return invoke(command, args) as Promise<T>;
}

/** The app the console runs in, or nothing in a browser or before the bridge answered; read once per page. */
export function useDesktopApp(): Ref<DesktopApp | null> {
  return useState<DesktopApp | null>("desktop-app", () => null);
}

/** The app's settings, read through the bridge. */
export function readDesktopSettings(): Promise<DesktopSettings> {
  return call<DesktopSettings>("settings");
}

/** One setting changed through the bridge; the app's settings as they then stand. */
export function changeDesktopSetting(key: DesktopSwitchKey, on: boolean): Promise<DesktopSettings> {
  return call<DesktopSettings>("change_setting", { setting: key, on });
}

/** The update channel chosen through the bridge; the app's settings as they then stand. */
export function changeDesktopChannel(channel: DesktopChannel): Promise<DesktopSettings> {
  return call<DesktopSettings>("change_setting", { setting: "updateChannel", value: channel });
}

/** The server named through the bridge, the address as entered; the app's settings as they then stand, the server it
 *  now starts again on among them. */
export function changeDesktopServer(address: string): Promise<DesktopSettings> {
  return call<DesktopSettings>("change_setting", { setting: "consoleUrl", value: address });
}

/** What the app answers of a pairing: the code of the one it holds open for this PC, none where it holds none. */
interface PairingAnswer {
  pairing?: string | null;
}

function pairingOf(answer: unknown): string | null {
  const code = (answer as PairingAnswer | null)?.pairing;

  return typeof code === "string" && code !== "" ? code : null;
}

/**
 * The code of the pairing the app holds open for the PC it runs on, opened where it holds none, which a sign-in on the
 * app carries so the PC attaches as the account's node (jake's docs/desktop.md, 「Signing in on the app」); none in a
 * browser, and in an app too old to offer it.
 */
export async function desktopPairing(): Promise<string | null> {
  if (bridge() === null) return null;

  try {
    return pairingOf(await call<unknown>("desktop_pairing"));
  } catch {
    return null;
  }
}

/**
 * The account signed in on the console told to the app, by its user id, none once nobody is: the app attaches the PC as
 * that account's node and detaches it once nobody is signed in. The app holds a credential for this run alone, so where
 * it holds none for the account, as at each run's first word, it answers the code of the pairing it opened for it,
 * which the console approves with the session.
 */
export async function tellDesktopSession(account: string | null): Promise<string | null> {
  if (bridge() === null) return null;

  try {
    return pairingOf(await call<unknown>("desktop_session", { account }));
  } catch {
    return null;
  }
}

/** The update the app keeps, downloaded and checked, waiting to be installed (jake's docs/desktop.md, 「Updating
 *  quietly」); none while it keeps none. */
export interface DesktopUpdate {
  version: string | null;
}

/** The update the app keeps, read through the bridge; an app too old to offer it refuses. */
export function readDesktopUpdate(): Promise<DesktopUpdate> {
  return call<DesktopUpdate>("update");
}

/** The kept update installed now through the bridge: the app answers, then stops what it runs, installs it and starts
 *  again on it with its window shown; it refuses where it keeps none. */
export function installDesktopUpdate(): Promise<void> {
  return call<void>("install_update");
}

/** Asks the bridge whether the page stands in the app, and what the app says of its window; nothing where none answers. */
export async function probeDesktopApp(): Promise<DesktopApp | null> {
  if (bridge() === null) return null;

  try {
    const { windowControls, newWindow } = await readDesktopSettings();

    return {
      windowControls: windowControls === "inset" ? "inset" : "console",
      // An app too old to say offers no other window.
      newWindow: newWindow === true
    };
  } catch {
    return null;
  }
}

/** Another window on the console, which the app opens signed in as this one is; an app that offers none refuses. */
export function openDesktopWindow(): Promise<void> {
  return call<void>("new_window");
}

// The one key that opens another window, read by its physical position so a composer typing in Korean answers with
// it too, and held by the modifier the window's own frame names: Ctrl where the console draws the controls, Cmd where
// the system's stand inset.
const NEW_WINDOW_CODE = "KeyN";

/** The fields of a key press the shortcut is read off. */
export type NewWindowKey = Pick<KeyboardEvent, "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "repeat">;

/** Whether this key press is the shortcut that opens another window: the key with its one modifier alone, freshly
 *  pressed and not one repeating while held down. */
export function isDesktopNewWindowKey(event: NewWindowKey, windowControls: WindowControls): boolean {
  const held = windowControls === "inset" ? event.metaKey : event.ctrlKey;
  const other = windowControls === "inset" ? event.ctrlKey : event.metaKey;

  return event.code === NEW_WINDOW_CODE && held && !other && !event.shiftKey && !event.altKey && !event.repeat;
}

/** The keys to show in the button's tooltip, as the window's own frame names them. */
export function desktopNewWindowKeys(windowControls: WindowControls): string[] {
  return windowControls === "inset" ? ["⌘", "N"] : ["Ctrl", "N"];
}

/** The window's own commands the bridge grants for the frame the console draws. */
export const windowFrame = {
  minimize: (): Promise<void> => call("plugin:window|minimize"),
  toggleMaximize: (): Promise<void> => call("plugin:window|toggle_maximize"),
  close: (): Promise<void> => call("plugin:window|close"),
  isMaximized: (): Promise<boolean> => call("plugin:window|is_maximized")
};
