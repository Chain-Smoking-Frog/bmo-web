// The console's sections, the unit of a person's permission (docs/accounts.md, 「Console sections」;
// docs/web.md, 「Access」): one entry of the console's own navigation down to the brain, the rooms and the
// account beside the flat group, and `live`, what runs now, which no one screen holds. A section is named by the first part of the screen's path.

/** The five parts of agent management, each its own permission (docs/accounts.md, 「Console sections」). */
export const AGENT_SECTIONS = ["supervisors", "roles", "repositories", "models", "model-files"] as const;

export type AgentSection = (typeof AGENT_SECTIONS)[number];

/** The parts an agent's own page stands under: the three whose rows open it. */
export const AGENT_DETAIL_SECTIONS: readonly AgentSection[] = ["supervisors", "roles", "repositories"];

/** The sections the console serves, in the order its navigation stands them. */
export const CONSOLE_SECTIONS = [
  "live", "db", "documents", ...AGENT_SECTIONS, "monitor", "brain", "rooms", "account"
] as const;

export type ConsoleSection = (typeof CONSOLE_SECTIONS)[number];

/** One section's permission for a person: whether they may read it and whether they may write it. */
export interface SectionRow {
  section: string;
  read: boolean;
  write: boolean;
}

/** What one reader may do with one section. */
export interface SectionAccess {
  read: boolean;
  write: boolean;
}

/** Every section's permission, by the section's id. */
export type SectionAccessMap = Readonly<Record<string, SectionAccess>>;

/** Whether a section id is one of the console's own list. */
export function isConsoleSection(section: string): section is ConsoleSection {
  return (CONSOLE_SECTIONS as readonly string[]).includes(section);
}

/** The section each screen a unit brings states, by the screen's address. */
export type StatedSections = readonly { path: string; section: string }[];

/** The stated sections of a list of screens. */
export function statedSections(screens: readonly { screenPath: string; section?: string }[]): StatedSections {
  return screens.flatMap(({ screenPath, section }) => (section === undefined ? [] : [{ path: screenPath, section }]));
}

// The section stated for the screen a path stands under, the longest screen address winning.
function statedFor(stated: StatedSections, path: string): string | null {
  const under = stated.filter((one) => path === one.path || path.startsWith(`${one.path}/`));

  return under.toSorted((one, other) => other.path.length - one.path.length)[0]?.section ?? null;
}

/**
 * The sections a screen's path stands under: agent management's five parts where it stands, its own page's three
 * where an agent's page stands, `monitor` for the card board's own address, and none for the console's front door,
 * the login screen and whatever stands outside a screen. A screen a unit brings stands under the section it states.
 */
export function sectionsOfPath(path: string, stated: StatedSections = []): readonly string[] {
  const own = statedFor(stated, path);

  if (own !== null) return [own];

  const parts = path.split("/").filter((part) => part !== "");
  const first = parts[0] ?? null;

  if (first === null || first === "login") return [];
  if (first === "cards") return ["monitor"];
  // A person's page is read under the account section, whose directory finds them.
  if (first === "people") return ["account"];
  // Agent management's screen is its five parts together; an agent's own page stands under the three whose rows
  // open it.
  if (first === "agents") return parts.length > 1 ? AGENT_DETAIL_SECTIONS : AGENT_SECTIONS;

  return [first];
}

/** The sections a person may read of those a screen's path stands under. */
export function agentSectionsRead(access: SectionAccessMap): AgentSection[] {
  return AGENT_SECTIONS.filter((section) => mayRead(access, section));
}

/** A person's permission on a section, with no grant standing as neither read nor write. */
export function accessOf(access: SectionAccessMap, section: string | null): SectionAccess {
  if (section === null) return { read: false, write: false };

  return access[section] ?? { read: false, write: false };
}

/** Whether a person may read a section. */
export function mayRead(access: SectionAccessMap, section: string | null): boolean {
  return accessOf(access, section).read;
}

/** Whether a person may write a section. */
export function mayWrite(access: SectionAccessMap, section: string | null): boolean {
  return accessOf(access, section).write;
}

/** Whether a person may read any one of several sections. */
export function mayReadAny(access: SectionAccessMap, sections: readonly string[]): boolean {
  return sections.some((section) => mayRead(access, section));
}

/**
 * Whether a person may open a screen's path: any of the sections it stands under. A screen whose path names no
 * console section is a unit's own, opened by its manifest's role alone.
 */
export function screenMayRead(access: SectionAccessMap, path: string, stated: StatedSections = []): boolean {
  if (!inConsoleSections(path, stated)) return true;

  return mayReadAny(access, sectionsOfPath(path, stated));
}

/** Whether a screen's path stands under a section, the console's own or one its unit states, so the section, not the
 * screen, says who opens it. */
export function inConsoleSections(path: string, stated: StatedSections = []): boolean {
  if (statedFor(stated, path) !== null) return true;

  const sections = sectionsOfPath(path);

  return sections.length > 0 && sections.every(isConsoleSection);
}

/** The permissions a list of rows stands, by section. */
export function accessMap(rows: readonly SectionRow[]): SectionAccessMap {
  return Object.fromEntries(rows.map((row) => [row.section, { read: row.read, write: row.write }]));
}

/**
 * The first screen a reader may open, for an address they may not (docs/web.md, 「Access」): the first of the
 * navigation's screens, given in its order, that stands under a section they read, else their rooms.
 */
export function homeFor(access: SectionAccessMap, screens: readonly string[], stated: StatedSections = []): string {
  return screens.find((path) => inConsoleSections(path, stated) && screenMayRead(access, path, stated)) ?? "/rooms";
}
