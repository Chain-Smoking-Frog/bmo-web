import { companyMembers, homeUnit, listUsers, sectionsOf, unitView } from "./account-service";
import { agencyRoute } from "./agency";
import { readsAgentManagement } from "./agency-guard";
import { companyPlugins } from "./app-catalogue";
import { appName, companyApps, declaredAppKinds, ownApps, platformApps, sharedAppCompany, unitApps } from "./apps";
import { callerOf } from "./organization";
import { ownerKeyOf } from "./owner-key";
import { listedPersonalApps } from "./personal-apps";

import type { ChainKindView } from "./account-service";
import type { SignedIn } from "./accounts";
import type { AppSetting } from "./app-gate";
import type { CatalogueApp, CatalogueKind } from "#shared/app-catalogue";
import type { AppName } from "#shared/apps";
import type { PersonalApp } from "#shared/personal-apps";
import type { PlatformItem, PlatformItemUser, PlatformItems, PlatformKind } from "#shared/platform-items";
import type { H3Event } from "h3";

// The apps, tools and skills of one node (docs/web.md, 「System and organisation」, the apps tab): the agency's apps, tools
// and skills, the same for every reader with the users it reaches (the agency's `docs/api.md`, 「platform items」), cut
// here to what this reader may see, and the node's apps beside them.

// An item as the agency answers it, its app by key.
interface AgencyItem {
  kind: PlatformKind;
  name: string;
  title: string | null;
  titles: Record<string, string>;
  description: string | null;
  descriptions: Record<string, string>;
  app: string | null;
  source: Exclude<PlatformItem["source"], "app">;
  maker: string | null;
  plugin: string | null;
  holds: { kind: "skill" | "mcp"; name: string }[];
  system: boolean;
  users: PlatformItemUser[];
  supervisors: PlatformItem["supervisors"];
}

// An item with what this reader may be told of its users.
type ReadItem = AgencyItem & { usedByRole: boolean };

type DeclaredApps = Map<string, Map<AppSetting, ChainKindView>>;

// A shared plugin of a company's catalogue, with its maker's name.
interface SharedPlugin {
  app: CatalogueApp;
  maker: string | null;
}

const CODES = { "tool-host-unread": "apps.error.items_unread", "apps-unread": "apps.error.items_unread" };

// The kind a held item is listed under: an MCP server's entries are tools, and every content is an app's.
const LISTED_AS: Partial<Record<CatalogueKind, PlatformKind>> = { skill: "skill", mcp: "tool" };

async function agencyItems(event: H3Event, query: Record<string, string>): Promise<AgencyItem[]> {
  const read = await agencyRoute<{ items: AgencyItem[] }>("GET", `/platform-items?${new URLSearchParams(query)}`, undefined, { codes: CODES }, event);

  return read.items;
}

// Role names are told to the administrator and to a reader of agent management; anyone else is told only that a
// role uses the item.
async function toldTo(signed: SignedIn, items: readonly AgencyItem[]): Promise<ReadItem[]> {
  const key = ownerKeyOf(signed);
  const named = signed.administrator || (signed.id !== null && key !== null && readsAgentManagement(await sectionsOf(signed.id, { key })));

  return items.map((item) => ({
    ...item,
    users: named ? item.users : item.users.filter((user) => user.kind !== "role"),
    usedByRole: !named && item.users.some((user) => user.kind === "role")
  }));
}

// The tool host declares an app's setting with a sentence about the setting, then `<name>: <description>` (bmo-pocket's
// `docs/api.md`, 「An app on the delegation chain」).
function appDescription(kind: ChainKindView | undefined): string | null {
  const said = kind?.description ?? "";
  const named = said.indexOf(": ");

  return named === -1 ? null : said.slice(named + 2).trim() || null;
}

function usersOf(items: readonly ReadItem[]): PlatformItemUser[] {
  return [...new Map(items.flatMap((item) => item.users).map((user) => [`${user.kind}:${user.name}`, user])).values()];
}

function supervisorsOf(items: readonly ReadItem[]): PlatformItem["supervisors"] {
  if (items.some((item) => item.supervisors === "all")) return "all";

  return items.some((item) => item.supervisors === "administrator") ? "administrator" : null;
}

function kindsOf(plugin: CatalogueApp): PlatformKind[] {
  const kinds = [...new Set(plugin.parts.map((part) => LISTED_AS[part.kind] ?? "app"))];

  return kinds.length === 0 ? ["app"] : kinds;
}

// An app is used by whoever uses one of its tools or skills; its texts are its built-in's or its shared plugin's.
function appItem(app: AppName, kind: ChainKindView | undefined, items: readonly ReadItem[], built: ReadItem | undefined, shared: SharedPlugin | undefined): PlatformItem {
  const held = items.filter((item) => item.app === app.app);
  const plugin = shared?.app;

  return {
    kind: "app",
    kinds: plugin === undefined ? ["app"] : kindsOf(plugin),
    name: app.app,
    title: app.title ?? built?.title ?? plugin?.title ?? null,
    // A title its screen or catalogue gives stands over the record's.
    titles: app.title === null ? (built?.titles ?? plugin?.titles ?? {}) : {},
    description: built?.description ?? plugin?.description ?? appDescription(kind),
    descriptions: built?.descriptions ?? plugin?.descriptions ?? {},
    app: { app: app.app, title: app.title, icon: app.icon },
    source: "app",
    maker: shared?.maker ?? built?.maker ?? held.find((item) => item.maker !== null && item.source !== "own")?.maker ?? null,
    plugin: plugin?.id ?? built?.plugin ?? null,
    holds: plugin?.parts.map((part) => ({ kind: part.kind === "skill" || part.kind === "mcp" ? part.kind : ("app" as const), name: part.name, titles: part.titles })) ?? built?.holds.map((part) => ({ ...part, titles: {} })) ?? [],
    system: false,
    users: usersOf(held),
    usedByRole: held.some((item) => item.usedByRole),
    supervisors: supervisorsOf(held)
  };
}

// A personal app of the reader's own: a tool made and run on their PC, holding its entries.
function personalItem(app: PersonalApp): PlatformItem {
  return {
    kind: "app",
    kinds: ["app"],
    name: app.name,
    title: null,
    titles: {},
    description: app.entries[0]?.description || null,
    descriptions: {},
    app: null,
    source: "own",
    maker: null,
    plugin: null,
    holds: app.entries.map((entry) => ({ kind: "tool", name: entry.name, titles: {} })),
    system: false,
    users: [],
    usedByRole: false,
    supervisors: null
  };
}

// The node's apps first, then each built-in app the node switches nothing of, then every tool and skill, each app, tool
// and skill of an app only where `shows` lets that app through.
function listed(apps: readonly AppName[], declared: DeclaredApps, items: readonly ReadItem[], shows: (app: string) => boolean, plugins: ReadonlyMap<string, SharedPlugin>): PlatformItem[] {
  const shown = items.filter((item) => item.app === null || shows(item.app));
  const built = new Map(shown.filter((item) => item.kind === "app").map((item) => [item.name, item]));
  const parts = shown.filter((item) => item.kind !== "app");
  const switched = new Set(apps.map((app) => app.app));
  const unswitched = [...built.values()].filter((item) => !switched.has(item.name)).map((item) => appName(item.name, declared.get(item.name)?.get("on")));

  return [
    ...[...apps, ...unswitched].map((app) => appItem(app, declared.get(app.app)?.get("on"), parts, built.get(app.app), plugins.get(app.app))),
    ...parts.map((item): PlatformItem => ({
      ...item,
      kinds: [item.kind],
      app: item.app === null ? null : appName(item.app, declared.get(item.app)?.get("on")),
      maker: item.source === "own" ? null : item.maker,
      holds: []
    }))
  ];
}

// The names of the people who may have made a plugin: every user's for the administrator, who reads every company,
// else the reader's company's members'.
async function peopleNames(signed: SignedIn): Promise<Map<string, string>> {
  const caller = callerOf(signed);
  const people = signed.administrator
    ? (await listUsers(caller)).map((one) => [one.user, one.name] as const)
    : (await companyMembers(null, caller)).map((member) => [String(member.user), member.name] as const);

  return new Map(people);
}

// The shared plugins of the companies named, by their key on the delegation chain; a catalogue's built-ins are left to
// what the agency lists of them.
async function sharedPlugins(signed: SignedIn, companies: Iterable<number | null>): Promise<Map<string, SharedPlugin>> {
  const asked = [...new Set(companies)].filter((company): company is number => company !== null);

  if (asked.length === 0) return new Map();

  const [read, people] = await Promise.all([Promise.all(asked.map((company) => companyPlugins(signed, company))), peopleNames(signed)]);

  return new Map(
    read
      .flatMap((plugins) => [...plugins])
      .filter(([key]) => sharedAppCompany(key) !== null)
      .map(([key, app]) => [key, { app, maker: app.listing.developer ?? people.get(app.maker) ?? null }])
  );
}

// Another company's shared app is never shown to a company's people.
function ofCompany(app: string, company: number | null): boolean {
  const shared = sharedAppCompany(app);

  return shared === null || shared === company;
}

// The reader's own apps to list: not the MCP servers, which the agency lists, and not the copy a shared plugin put.
function ownMade(apps: readonly PersonalApp[], plugins: ReadonlyMap<string, SharedPlugin>): PlatformItem[] {
  const installed = new Set([...plugins.values()].filter(({ app }) => app.installed !== null).flatMap(({ app }) => app.parts.map((part) => part.name)));

  return apps.filter((app) => app.kind === "app" && !installed.has(app.name)).map(personalItem);
}

/** The reader's own node: an app not offered to them stands nowhere in it, nor do its tools and skills. A login with no
 * user holds nothing. */
export async function ownPlatformItems(signed: SignedIn, event: H3Event): Promise<PlatformItems> {
  const person = ownerKeyOf(signed);

  if (person === null) return { items: [] };

  const [read, apps, declared, home, personal] = await Promise.all([
    agencyItems(event, { ownerAccount: person }),
    ownApps(signed),
    declaredAppKinds(),
    homeUnit(person),
    listedPersonalApps(signed)
  ]);
  const company = home?.company.id ?? null;
  const offered = new Set(apps.map((app) => app.app));
  const switched = companyApps(declared, company);
  const withheld = (app: string): boolean => switched.get(app)?.has("on") === true && !offered.has(app);
  const holdsShared = personal.items.length > 0 || apps.some((app) => sharedAppCompany(app.app) !== null);
  const plugins = await sharedPlugins(signed, holdsShared ? [company] : []);
  const items = listed(apps, declared, await toldTo(signed, read), (app) => ofCompany(app, company) && !withheld(app), plugins);

  return { items: [...items, ...ownMade(personal.items, plugins)] };
}

/** A unit's node, the holders of the units under it among the users. */
export async function unitPlatformItems(unit: number, signed: SignedIn, event: H3Event): Promise<PlatformItems> {
  const [read, apps, declared, view] = await Promise.all([
    agencyItems(event, { unit: String(unit), unitSubtree: "true" }),
    unitApps(unit, signed),
    declaredAppKinds(),
    unitView(unit)
  ]);
  const plugins = await sharedPlugins(signed, apps.map((app) => sharedAppCompany(app.app)));

  return { items: listed(apps, declared, await toldTo(signed, read), (app) => ofCompany(app, view.company.id), plugins) };
}

/** The platform's node, every company's apps among them: the administrator's. */
export async function platformPlatformItems(signed: SignedIn, event: H3Event): Promise<PlatformItems> {
  const [read, apps, declared] = await Promise.all([agencyItems(event, { platform: "true" }), platformApps(signed), declaredAppKinds()]);
  const plugins = await sharedPlugins(signed, apps.map((app) => sharedAppCompany(app.app)));

  return { items: listed(apps, declared, await toldTo(signed, read), () => true, plugins) };
}
