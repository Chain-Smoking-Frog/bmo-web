import { MEMBER_HOME } from "~/domain/access";
import { declaredPanels } from "~/domain/panel-lend";

import type { ConsoleScreen } from "#shared/console-bundles";
import type { Component, Ref } from "vue";
import type { LocationQuery, RouteLocationRaw } from "vue-router";

// The settings dialog (docs/web.md, 「Settings」): one dialog over whatever screen is open, a list of sections beside
// the open one, each what a person sets for themselves alone, the voice briefing spoken to the administrator and the
// hearing corrections the administrator keeps among them. Each section is a component of its own; this is only the
// order they are listed in and what the list shows of each. What is set for the whole deployment, for other people, or for the reader's own link of the delegation chain,
// their agents, secrets, supply and apps among them, is the organisation screen's (domain/organization).

export const SETTINGS_GROUPS = [
  { key: "account", label: "settings.label.group_account" },
  { key: "mine", label: "settings.label.group_mine" },
  { key: "screen", label: "settings.label.group_screen" }
] as const;
export type SettingsGroupKey = (typeof SETTINGS_GROUPS)[number]["key"];

export interface SettingsSection {
  // Its key in an address, `?settings=<key>`.
  key: string;
  // Its name in the language pack.
  label: string;
  icon: string;
  // The group of the list it stands in.
  group: SettingsGroupKey;
  // Whether only the administrator is shown it.
  administrator: boolean;
  // Whether only a reader with a user of the account service is shown it, what it sets standing against that user.
  user: boolean;
  // Whether it stands only in the desktop app's window, what it sets being the app's (docs/web.md, 「Settings」, the
  // desktop section).
  app?: boolean;
  // Stands only where something speaks and hears.
  speech?: true;
  // The section's own component, loaded when it is first opened; a section a service brings draws its panel instead.
  load?: () => Promise<{ default: Component }>;
  panel?: { service: string; name: string };
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { key: "account", label: "settings.label.account", icon: "i-material-symbols-person-outline", group: "account", administrator: false, user: false, load: () => import("~/components/SettingsAccount.vue") },
  { key: "authentication", label: "settings.label.authentication", icon: "i-material-symbols-shield-lock-outline", group: "account", administrator: false, user: true, load: () => import("~/components/SettingsSecurity.vue") },
  { key: "sign-ins", label: "settings.label.sign_ins", icon: "i-material-symbols-history", group: "account", administrator: false, user: true, load: () => import("~/components/SettingsSignIns.vue") },
  { key: "messengers", label: "settings.label.messengers", icon: "i-material-symbols-forum-outline", group: "account", administrator: false, user: true, load: () => import("~/components/SettingsMessengers.vue") },
  { key: "shared-info", label: "org_memory.label.shared_mine", icon: "i-material-symbols-share-outline", group: "mine", administrator: false, user: true, load: () => import("~/components/SettingsSharedInfo.vue") },
  { key: "machine", label: "settings.label.machine", icon: "i-material-symbols-computer-outline", group: "mine", administrator: false, user: true, load: () => import("~/components/SettingsMachine.vue") },
  { key: "desktop", label: "settings.label.desktop", icon: "i-material-symbols-desktop-windows-outline", group: "mine", administrator: false, user: false, app: true, load: () => import("~/components/SettingsDesktop.vue") },
  { key: "personal-apps", label: "settings.label.personal_apps", icon: "i-material-symbols-widgets-outline", group: "mine", administrator: false, user: true, load: () => import("~/components/SettingsPersonalApps.vue") },
  { key: "voice", speech: true, label: "settings.label.voice", icon: "i-material-symbols-mic-outline", group: "mine", administrator: false, user: true, load: () => import("~/components/SettingsVoice.vue") },
  { key: "skills", label: "settings.label.skills", icon: "i-material-symbols-menu-book-outline", group: "mine", administrator: false, user: true, load: () => import("~/components/SettingsSkills.vue") },
  { key: "theme", label: "settings.label.theme", icon: "i-material-symbols-contrast", group: "screen", administrator: false, user: false, load: () => import("~/components/SettingsTheme.vue") },
  { key: "palette", label: "settings.label.palette", icon: "i-material-symbols-chat-bubble-outline", group: "screen", administrator: false, user: false, load: () => import("~/components/SettingsPalette.vue") },
  { key: "notifications", label: "settings.label.notifications", icon: "i-material-symbols-notifications-outline", group: "screen", administrator: true, user: false, load: () => import("~/components/SettingsNotifications.vue") },
  { key: "briefing", speech: true, label: "settings.label.briefing", icon: "i-material-symbols-record-voice-over-outline", group: "screen", administrator: true, user: false, load: () => import("~/components/SettingsBriefing.vue") }
];

/** Every section of the dialog: the console's own, and those the reader's screens bring as panels, which stand in the
 * reader's own group under the panel's name. */
export function settingsSections(screens: readonly ConsoleScreen[]): readonly SettingsSection[] {
  const brought = declaredPanels(screens, "settings-section").map(
    ({ service, name, title, icon }): SettingsSection => ({ key: name, label: title, icon, group: "mine", administrator: false, user: false, panel: { service, name } })
  );

  return [...SETTINGS_SECTIONS, ...brought];
}

// The key an address opens the dialog by.
export const SETTINGS_QUERY = "settings";

// The sections a reader may open, in the list's order: by whether they are the administrator, whether they have a
// user of the account service, and whether the console runs in the desktop app's window.
export function sectionsFor(administrator: boolean, user: boolean, app = false, all: readonly SettingsSection[] = SETTINGS_SECTIONS): SettingsSection[] {
  return all.filter((section) => (administrator || !section.administrator) && (user || !section.user) && (app || section.app !== true));
}

// The section a key names among those a reader may open, the first of them where it names none. A key of a section
// that stands on another screen now is taken there before this is asked (domain/organization).
export function sectionOf(key: unknown, sections: readonly SettingsSection[]): SettingsSection {
  return sections.find((section) => section.key === key) ?? sections[0]!;
}

// The address that opens the dialog at a section: the reader's home, the administrator's or a member's, with the key.
export function settingsRoute(administrator: boolean, key: string): RouteLocationRaw {
  return { path: administrator ? "/" : MEMBER_HOME, query: { [SETTINGS_QUERY]: key } };
}

// What an address asks of the dialog: the section key it carries, empty where it names none, and
// the query the address stands at once the key is taken off it. Nothing where it carries no key.
export function settingsAsked(query: LocationQuery): { key: string; rest: LocationQuery } | null {
  if (!(SETTINGS_QUERY in query)) {
    return null;
  }

  const { [SETTINGS_QUERY]: asked, ...rest } = query;
  const key = Array.isArray(asked) ? asked[0] : asked;

  return { key: key ?? "", rest };
}

// The part of a query that asks for a settings section, kept as an address is sent to another screen.
export function settingsKept(query: LocationQuery): LocationQuery {
  return SETTINGS_QUERY in query ? { [SETTINGS_QUERY]: query[SETTINGS_QUERY]! } : {};
}

export interface SettingsState {
  open: boolean;
  // The section open beside the list.
  section: string;
  // Whether a narrow screen has gone into that section, rather than standing at the list.
  entered: boolean;
}

export function useSettings(): Ref<SettingsState> {
  return useState<SettingsState>("settings-dialog", () => ({ open: false, section: SETTINGS_SECTIONS[0]!.key, entered: false }));
}

// The dialog opened: at the section named and gone into on a narrow screen, or at the first section
// and, on a narrow screen, at the list.
export function openSettings(state: Ref<SettingsState>, section?: string): void {
  state.value = { open: true, section: section ?? SETTINGS_SECTIONS[0]!.key, entered: section !== undefined };
}
