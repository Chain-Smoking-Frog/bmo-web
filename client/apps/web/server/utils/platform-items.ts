import { homeUnit, unitView } from "./account-service";
import { agencyRoute } from "./agency";
import { appName, companyApps, declaredAppKinds, ownApps, platformApps, sharedAppCompany, unitApps } from "./apps";
import { ownerKeyOf } from "./owner-key";

import type { ChainKindView } from "./account-service";
import type { SignedIn } from "./accounts";
import type { AppSetting } from "./app-gate";
import type { AppName } from "#shared/apps";
import type { PlatformItem, PlatformItemUser, PlatformItems } from "#shared/platform-items";
import type { H3Event } from "h3";

// The apps, tools and skills of one node (docs/web.md, 「System and organisation」, the apps tab): the agency's tools and
// skills, the same for every reader with the users it reaches (the agency's `docs/api.md`, 「platform items」), cut
// here to the apps this reader may see, and the node's apps beside them.

// An item as the agency answers it, its app by key.
type AgencyItem = Omit<PlatformItem, "kind" | "app" | "source"> & {
  kind: "tool" | "skill";
  app: string | null;
  source: Exclude<PlatformItem["source"], "app">;
};

type DeclaredApps = Map<string, Map<AppSetting, ChainKindView>>;

const CODES = { "tool-host-unread": "apps.error.items_unread", "apps-unread": "apps.error.items_unread" };

async function agencyItems(event: H3Event, query: Record<string, string>): Promise<AgencyItem[]> {
  const read = await agencyRoute<{ items: AgencyItem[] }>("GET", `/platform-items?${new URLSearchParams(query)}`, undefined, { codes: CODES }, event);

  return read.items;
}

// The tool host declares an app's setting with a sentence about the setting, then `<name>: <description>` (bmo-pocket's
// `docs/api.md`, 「An app on the delegation chain」).
function appDescription(kind: ChainKindView | undefined): string | null {
  const said = kind?.description ?? "";
  const named = said.indexOf(": ");

  return named === -1 ? null : said.slice(named + 2).trim() || null;
}

function usersOf(items: readonly AgencyItem[]): PlatformItemUser[] {
  return [...new Map(items.flatMap((item) => item.users).map((user) => [`${user.kind}:${user.name}`, user])).values()];
}

// An app is used by whoever uses one of its tools or skills, and made by who made them.
function appItem(app: AppName, kind: ChainKindView | undefined, items: readonly AgencyItem[]): PlatformItem {
  const held = items.filter((item) => item.app === app.app);

  return {
    kind: "app",
    name: app.app,
    title: app.title,
    titles: {},
    description: appDescription(kind),
    app: { app: app.app, title: app.title, icon: app.icon },
    source: "app",
    maker: held.find((item) => item.maker !== null && item.source !== "own")?.maker ?? null,
    system: false,
    users: usersOf(held)
  };
}

// The node's apps first, then every tool and skill of an app `shows` lets through, or of none.
function listed(apps: readonly AppName[], declared: DeclaredApps, items: readonly AgencyItem[], shows: (app: string) => boolean): PlatformItems {
  const shown = items.filter((item) => item.app === null || shows(item.app));

  return {
    items: [
      ...apps.map((app) => appItem(app, declared.get(app.app)?.get("on"), shown)),
      ...shown.map((item): PlatformItem => ({
        ...item,
        app: item.app === null ? null : appName(item.app, declared.get(item.app)?.get("on")),
        maker: item.source === "own" ? null : item.maker
      }))
    ]
  };
}

// Another company's shared app is never shown to a company's people.
function ofCompany(app: string, company: number | null): boolean {
  const shared = sharedAppCompany(app);

  return shared === null || shared === company;
}

/** The reader's own node: an app not offered to them stands nowhere in it, nor do its tools and skills. A login with no
 * user holds nothing. */
export async function ownPlatformItems(signed: SignedIn, event: H3Event): Promise<PlatformItems> {
  const person = ownerKeyOf(signed);

  if (person === null) return { items: [] };

  const [items, apps, declared, home] = await Promise.all([
    agencyItems(event, { ownerAccount: person }),
    ownApps(signed),
    declaredAppKinds(),
    homeUnit(person)
  ]);
  const company = home?.company.id ?? null;
  const offered = new Set(apps.map((app) => app.app));
  const switched = companyApps(declared, company);
  const withheld = (app: string): boolean => switched.get(app)?.has("on") === true && !offered.has(app);

  return listed(apps, declared, items, (app) => ofCompany(app, company) && !withheld(app));
}

/** A unit's node, the holders of the units under it among the users. */
export async function unitPlatformItems(unit: number, signed: SignedIn, event: H3Event): Promise<PlatformItems> {
  const [items, apps, declared, view] = await Promise.all([
    agencyItems(event, { unit: String(unit), unitSubtree: "true" }),
    unitApps(unit, signed),
    declaredAppKinds(),
    unitView(unit)
  ]);

  return listed(apps, declared, items, (app) => ofCompany(app, view.company.id));
}

/** The platform's node, every company's apps among them: the administrator's. */
export async function platformPlatformItems(signed: SignedIn, event: H3Event): Promise<PlatformItems> {
  const [items, apps, declared] = await Promise.all([agencyItems(event, { platform: "true" }), platformApps(signed), declaredAppKinds()]);

  return listed(apps, declared, items, () => true);
}
