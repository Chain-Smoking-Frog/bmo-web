// A company's catalogue of the personal apps its people share (docs/web.md, 「App catalogue」; the agency's
// `docs/person-nodes.md`, 「Shared apps」): each app as its reader sees it, what they may do with it, and their notices.

import type { AppPermissions, PermissionReach } from "./app-permissions";

/** A target an app is shared with: the maker's team, the heads on their line, the whole company, or one person, group
 * or unit. */
export type CatalogueTarget =
  | { team: true }
  | { heads: true }
  | { company: true }
  | { person: number }
  | { group: number }
  | { unit: number };

/** The three words a share's targets are judged against: whom the reader's organisation lets them share with. */
export const SHARE_SCOPES = ["team", "heads", "company"] as const;

export type ShareScope = (typeof SHARE_SCOPES)[number];

/** The kinds of item the catalogue shares: a personal app, a skill an agent reads, an MCP server, a persona, a
 * system prompt and a memory pack (bmo-pocket's `docs/catalogue.md`); a record naming none is an app. */
export const CATALOGUE_KINDS = ["app", "skill", "mcp", "persona", "system-prompt", "memory-pack"] as const;

export type CatalogueKind = (typeof CATALOGUE_KINDS)[number];

/** What a plugin's own `kind` says: the kind of the one item it holds, `plugin` where it holds several. */
export type PluginKind = CatalogueKind | "plugin";

/** What a plugin is used for, apart from what it holds; one naming none, or a word not listed, reads as none. */
export const CATALOGUE_CATEGORIES = [
  "files-documents",
  "communication",
  "productivity",
  "data-analysis",
  "development",
  "design-media",
  "business-operations",
  "research-learning",
  "utilities"
] as const;

export type CatalogueCategory = (typeof CATALOGUE_CATEGORIES)[number];

/** One tool an item of a plugin serves. */
export interface CataloguePartTool {
  name: string;
  title: string | null;
  description: string;
}

/** One item a plugin holds: its folder in the bundle (empty where it is the whole bundle), its texts by locale, what
 * it asks for, the tools it serves, the events a skill runs commands on and, for an MCP server, how it is reached. */
export interface CataloguePart {
  kind: CatalogueKind;
  name: string;
  path: string;
  titles: Record<string, string>;
  descriptions: Record<string, string>;
  permissions: CataloguePermissions;
  tools: CataloguePartTool[];
  hooks: string[];
  server: CatalogueServer | null;
}

/** Something a plugin's bundle holds that is neither installed nor run: a `hook`, a `command`, an `agent`, an `mcp`
 * or an `lsp` server declaration. */
export interface CatalogueLeftOut {
  kind: string;
  name: string;
  path: string;
}

/** The `https` addresses a listing names. */
export interface CatalogueLinks {
  documentation: string | null;
  support: string | null;
  website: string | null;
  privacy: string | null;
}

/** An SVG's text, or the name of an icon the screen draws. */
export interface CatalogueIcon {
  svg: string | null;
  name: string | null;
}

/** How a plugin presents itself beside its name and one-line description. */
export interface CatalogueListing {
  category: CatalogueCategory | null;
  // The long description by locale.
  details: Record<string, string>;
  icon: CatalogueIcon | null;
  links: CatalogueLinks;
  developer: string | null;
}

/** What a publisher sets of a listing, texts in one language: a key left out stays as it is, null takes away what may
 * be empty, and `links` replaces the links whole. */
export interface CatalogueListingEdit {
  language?: string;
  title?: string;
  description?: string;
  details?: string | null;
  category?: CatalogueCategory | null;
  icon?: { svg?: string; name?: string } | null;
  links?: Partial<Record<keyof CatalogueLinks, string>>;
  developer?: string | null;
}

/** One of the reader's own items a share names. */
export interface CataloguePartRef {
  kind: "app" | "skill" | "mcp";
  name: string;
}

/** The locales an item's text may be written in, the console's own. */
export const TEXT_LOCALES = ["ko", "en", "ja", "zh-CN"] as const;

/** What an app's version asks for beyond its own data. */
export type CataloguePermissions = AppPermissions;

/** What an extension manifest says of an item: who publishes it, the icon it is shown by, what it is filed under,
 * where its source stands, what it needs, and what it contributes and to which point (bmo-pocket's
 * `docs/catalogue.md`, 「The extension manifest」). Its texts stand as the item's own title and description. */
export interface CatalogueExtension {
  publisher: string | null;
  version: string | null;
  // The icon's SVG text, and the icon the screen draws by name where the item carries no file of its own.
  iconSvg: string | null;
  iconName: string | null;
  categories: string[];
  repository: string | null;
  engines: Record<string, string>;
  dependencies: string[];
  // What it contributes, by contribution point: each a list of its bundle's paths or, of a built-in, its names.
  contributes: Record<string, string[]>;
  // What each contributed thing is, by contribution point and then by the name it stands under in `contributes`, as
  // the tool host read it off the item's own files; a thing it could not tell is left out.
  about: Record<string, Record<string, string>>;
}

/** Where the store installed an item from a GitHub repository: the address, the ref it followed, the commit its
 * version was pinned to, what the store last saw standing there, and whether that makes an update wait. */
export interface CatalogueOrigin {
  repository: string;
  gitRef: string;
  commit: string;
  upstream: string | null;
  waiting: boolean;
}

/** What a registry's own scan says of a version. */
export const REGISTRY_VERDICTS = ["clean", "suspicious", "malicious", "unscanned"] as const;

export type RegistryVerdictState = (typeof REGISTRY_VERDICTS)[number];

/** An outside skill registry the store is attached to. */
export interface CatalogueRegistry {
  id: string;
  title: string;
  site: string;
}

/** One skill a registry lists, under its publisher, with its canonical page there. */
export interface CatalogueRegistryHit {
  publisher: string;
  slug: string;
  title: string;
  summary: string;
  version: string | null;
  page: string;
}

/** A page of a registry's skills, with the cursor of the next where one stands. */
export interface CatalogueRegistryHits {
  items: CatalogueRegistryHit[];
  nextCursor: string | null;
}

export interface CatalogueRegistryVerdict {
  state: RegistryVerdictState;
  summary: string;
  page: string;
}

/** Where the store installed an item from a registry: the version and source hash it is pinned to, the registry's
 * verdict, the newest version seen there and whether that makes an update wait. */
export interface CatalogueRegistryOrigin {
  registry: string;
  publisher: string;
  slug: string;
  version: string;
  sourceHash: string;
  verdict: RegistryVerdictState;
  upstream: string | null;
  waiting: boolean;
}

/** A version's review report: pending, written with its text, or failed with why. */
export interface CatalogueReview {
  state: "pending" | "written" | "failed";
  report: string | null;
  at: number | null;
}

/** One lesson of a version's memory pack, as its maker wrote it: it stands in the brain of every agent a holder of a
 * copy owns, read whenever a round meets its situation. */
export interface CatalogueLesson {
  key: string;
  type: "tip" | "check";
  text: string;
  recallCondition: string;
  importance: number | null;
}

/** One version of a shared app. */
export interface CatalogueVersion {
  version: string;
  sharedAt: number;
  sourceHash: string;
  permissions: CataloguePermissions;
  memories: CatalogueLesson[];
  review: CatalogueReview;
  parts: CataloguePart[];
  leftOut: CatalogueLeftOut[];
}

/** What the reader may do with an app; `recall` and `turnOn` name the links, `unit:<id>` or `platform`. */
export interface CatalogueMay {
  install: boolean;
  update: boolean;
  uninstall: boolean;
  clone: boolean;
  withdraw: boolean;
  approve: boolean;
  promote: boolean;
  recall: string[];
  turnOn: string[];
  // Whether the reader switches the entry off and on for themselves: a built-in's own switch.
  turnOnOwn: boolean;
  // Whether the reader may fill the other languages' text by the translator, and correct one locale's text: the maker,
  // the owner and a head of the maker's unit.
  translate: boolean;
  text: boolean;
}

/** A shared app as its reader sees it. */
export interface CatalogueApp {
  id: string;
  key: string;
  kind: PluginKind;
  name: string;
  // The maker's text, in the maker's language, and the text of each locale it carries, the locales a translation
  // wrote named in `machine`.
  title: string;
  description: string;
  language: string | null;
  titles: Record<string, string>;
  descriptions: Record<string, string>;
  machine: string[];
  // A platform app's own name in each console language, the one the sidebar reads (docs/web.md, 「App catalogue」),
  // shown as it is; empty for every other entry.
  names: Record<string, string>;
  // How an MCP item is reached, as the agency reads it off its newest version's `mcp.toml`; null for any other kind,
  // and for an MCP item whose manifest the agency could not read.
  server: CatalogueServer | null;
  // What the newest version holds and what of its bundle is left out.
  parts: CataloguePart[];
  leftOut: CatalogueLeftOut[];
  listing: CatalogueListing;
  // When it was first shared or a built-in registered, null where that is not recorded.
  sharedAt: number | null;
  // The newest version's extension manifest, null where it carries none.
  extension: CatalogueExtension | null;
  // Whether the platform's own service declared this entry as a built-in extension, which nobody installs.
  builtIn: boolean;
  // For a built-in, whether its app stands on for the reader; null for every other entry, whose standing is told by
  // its `installed` copy.
  on: boolean | null;
  // Where a repository install came from, null for an item a person shared.
  origin: CatalogueOrigin | null;
  // Where a registry install came from, null for any other item.
  registryOrigin: CatalogueRegistryOrigin | null;
  maker: string;
  owner: string;
  targets: CatalogueTarget[];
  version: string;
  versions: CatalogueVersion[];
  permissions: CataloguePermissions;
  // The newest version's memory pack, empty where it carries none.
  memories: CatalogueLesson[];
  review: CatalogueReview;
  approval: { required: boolean; approved: boolean };
  installs: number;
  withdrawn: number | null;
  promotion: { by: string; at: number; note: string } | null;
  installed: { version: string; how: "self" | "unit" } | null;
  updateWaiting: boolean;
  permissionsGrown: boolean;
  may: CatalogueMay;
}

/** Something the reader is told of: an app shared with them, a copy waiting for them to confirm, a version waiting
 * for their approval. */
export interface CatalogueNotice {
  kind: "shared" | "update" | "approval";
  app: string;
  at: number;
}

/** The reader's company's catalogue as they see it, with the names of the people and units it mentions. */
export interface Catalogue {
  company: string;
  // The reader's own account, which the ids of the plugins they share begin with.
  me: string;
  ceiling: ShareScope[];
  apps: CatalogueApp[];
  notices: CatalogueNotice[];
  seenAt: number | null;
  // What the reader's own apps may have of what an app asks for.
  reach: PermissionReach;
  // The names of the makers and the units the reader's controls name, by id.
  people: Record<string, string>;
  units: Record<string, string>;
}

/** What the store shows of a repository before it installs anything: where it read the item from, what the item is,
 * and its README where the repository carries one. The texts stand as the item writes them — one string, or the text
 * of each locale it is written in. */
export interface CataloguePreview {
  repository: string;
  gitRef: string | null;
  commit: string;
  fileCount: number;
  readme: string | null;
  kind: PluginKind;
  name: string;
  title: string | Record<string, string>;
  description: string | Record<string, string>;
  language: string | null;
  permissions: CataloguePermissions;
  memories: CatalogueLesson[];
  extension: CatalogueExtension | null;
  parts: CataloguePart[];
  leftOut: CatalogueLeftOut[];
  listing: CatalogueListing;
  // What the reader's own apps may have of what it asks for.
  reach: PermissionReach;
}

/** What the store shows of a registry's skill before it installs anything: the item as its own manifest gives it,
 * the version and source hash it would be pinned to, and the registry's verdict. */
export interface CatalogueRegistryPreview extends Omit<CataloguePreview, "repository" | "gitRef" | "commit"> {
  registry: string;
  publisher: string;
  slug: string;
  version: string;
  sourceHash: string;
  page: string;
  verdict: CatalogueRegistryVerdict;
}

/** A version's source, every file by its path. */
export interface CatalogueSource {
  version: string;
  sourceHash: string;
  files: Record<string, string>;
}

/** How an MCP item connects: a remote server at an address with the auth it asks and the name of the secret it reads
 * in the reader's own secret space, or a program run in its folder on the reader's PC. */
export type CatalogueServer =
  | { transport: "remote"; url: string; auth: "none" | "bearer" | "header"; header: string | null; secret: string | null }
  | { transport: "local"; command: string[] };

/** One request to make a shared app a platform app. */
export interface CataloguePromotion {
  company: string;
  id: string;
  title: string;
  maker: string;
  by: string;
  at: number;
  note: string;
  // The company's name and the asker's, as the account service names them; the id where it names none.
  companyName: string;
  byName: string;
}

/** The share scope a target reaches, for one of the three words; none for a person, a group or a unit. */
export function targetScope(target: CatalogueTarget): ShareScope | null {
  if ("team" in target) return "team";
  if ("heads" in target) return "heads";
  if ("company" in target) return "company";

  return null;
}

/** Whether an app's targets reach the scope a filter names: `direct` for a person, a group or a unit. */
export function sharedWith(app: CatalogueApp, scope: ShareScope | "direct"): boolean {
  return app.targets.some((target) => (targetScope(target) ?? "direct") === scope);
}

/** The unit a link names, or none for the platform's. */
export function linkUnit(link: string): number | null {
  const unit = /^unit:(\d+)$/.exec(link)?.[1];

  return unit === undefined ? null : Number(unit);
}

// The names of the items a plugin's install put on the reader's PC, which are not theirs to share; what their own
// plugin holds stays theirs.
export function copiedItems(apps: CatalogueApp[], me: string): Set<string> {
  const copied = apps.filter((app) => app.installed !== null && app.maker !== me && app.owner !== me);

  return new Set(copied.flatMap((app) => app.parts.filter((part) => part.kind !== "skill").map((part) => part.name)));
}

/** An app's id in its catalogue: the maker's account, a dash and the app's name. */
export function catalogueId(id: string): boolean {
  return /^[A-Za-z0-9_-]+-[a-z][a-z0-9_-]*$/.test(id);
}

/** A plugin's name, which its address carries. */
export function pluginName(name: string): boolean {
  return /^[a-z][a-z0-9_-]{0,63}$/.test(name);
}

/** The company an administrator's catalogue is read for: the one asked for where it reads as a unit's id, else their
 * home company; none for anyone else, whom the agency reads in their own company. */
export function catalogueCompany(administrator: boolean, asked: unknown, home: number | null): number | null {
  if (!administrator) return null;

  const named = typeof asked === "string" && /^[1-9][0-9]*$/.test(asked) ? Number(asked) : null;

  return named ?? home;
}
