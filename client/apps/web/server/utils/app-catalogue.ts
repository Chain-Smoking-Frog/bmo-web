import { CATALOGUE_CATEGORIES, CATALOGUE_KINDS, REGISTRY_VERDICTS, catalogueCompany, catalogueId, linkUnit } from "#shared/app-catalogue";
import { wording } from "#shared/wording";

import { companyMembers, homeUnit, listUnits, listUsers, unitView } from "./account-service";
import { agencyRoute } from "./agency";
import { platformAppNames } from "./app-names";
import { readerReach } from "./app-permissions";
import { fail } from "./fail";
import { callerOf } from "./organization";

import type { SignedIn } from "./accounts";
import type { AgencyCall } from "./agency";
import type {
  Catalogue,
  CatalogueApp,
  CatalogueCategory,
  CatalogueExtension,
  CatalogueIcon,
  CatalogueKind,
  CatalogueLeftOut,
  CatalogueLesson,
  CatalogueListing,
  CatalogueListingEdit,
  CatalogueNotice,
  CatalogueOrigin,
  CataloguePart,
  CataloguePartRef,
  CataloguePartTool,
  CataloguePermissions,
  CataloguePreview,
  CataloguePromotion,
  CatalogueRegistry,
  CatalogueRegistryHit,
  CatalogueRegistryHits,
  CatalogueRegistryOrigin,
  CatalogueRegistryPreview,
  RegistryVerdictState,
  CatalogueServer,
  CatalogueSource,
  CatalogueTarget,
  CatalogueVersion,
  PluginKind,
  ShareScope
} from "#shared/app-catalogue";

// The reader's company's catalogue of shared personal apps, read and changed through the agency (docs/web.md, 「App
// catalogue」; the agency's `docs/api.md`, 「catalogue」): asked as `service:web` for the account the signed-in
// login is, so a reader sees and changes what their own account may alone. The names of the people and the units the
// screen shows are read from the account service in the reader's name.

// The agency's refusals of these routes, each with the pack's key for its sentence.
const CALL: AgencyCall = {
  codes: {
    "no-runner": "app_catalogue.error.no_runner",
    "runner-unreached": "app_catalogue.error.unreached",
    "app-refused": "app_catalogue.error.refused",
    "not-found": "app_catalogue.error.not_found",
    "scope-withheld": "app_catalogue.error.scope_withheld",
    "other-company": "app_catalogue.error.other_company",
    "personal-apps-withheld": "app_catalogue.error.make_withheld",
    "permission-withheld": "app_catalogue.error.permission_withheld",
    "install-withheld": "app_catalogue.error.install_withheld",
    withdrawn: "app_catalogue.error.withdrawn",
    "awaiting-approval": "app_catalogue.error.awaiting_approval",
    "not-offered": "app_catalogue.error.not_offered",
    "name-taken": "app_catalogue.error.name_taken",
    "translator-unavailable": "app_catalogue.error.translator_unavailable",
    locked: "app_catalogue.error.locked",
    forbidden: "app_catalogue.error.forbidden"
  },
  passStatus: [403, 404, 409, 422, 502]
};

// A listing is refused for what it says: a link that is no `https` address, an icon too large, an unknown category.
const LISTING_CALL: AgencyCall = { ...CALL, codes: { ...CALL.codes, "bad-request": "app_catalogue.error.listing_refused", "app-refused": "app_catalogue.error.listing_refused" } };

// A registry's refusals say what a repository's do not: a page read too often, a skill its gates turn away.
const REGISTRY_CALL: AgencyCall = {
  ...CALL,
  codes: {
    ...CALL.codes,
    "bad-request": "app_catalogue.error.registry_failed",
    forbidden: "app_catalogue.error.registry_detached",
    "not-found": "app_catalogue.error.registry_missing",
    "rate-limited": "app_catalogue.error.registry_busy"
  }
};

// A preview refuses a skill it cannot read as one whose files fail their check.
const REGISTRY_PREVIEW_CALL: AgencyCall = {
  ...REGISTRY_CALL,
  codes: { ...REGISTRY_CALL.codes, "bad-request": "app_catalogue.error.registry_unread" }
};

// An install waits out the review, and its refusals are the gates' own.
const REGISTRY_INSTALL_CALL: AgencyCall = {
  ...REGISTRY_CALL,
  codes: { ...REGISTRY_CALL.codes, "bad-request": "app_catalogue.error.registry_refused", forbidden: "app_catalogue.error.registry_gate" }
};

// The account a login's catalogue is read for: its user's id; a login with no user holds none.
function accountOf(signed: SignedIn): string {
  if (signed.id === null) throw fail(404, wording("app_catalogue.error.no_user"));

  return String(signed.id);
}

// The query naming the company an administrator reads and acts in (the agency's `docs/api.md`, 「catalogue」): the
// one their screen asked for, else their home company; empty for anyone else, whom the agency reads in their own.
async function companyQuery(signed: SignedIn, asked: unknown): Promise<string> {
  if (!signed.administrator) return "";

  const home = signed.id === null ? null : await homeUnit(String(signed.id)).then((unit) => unit?.company.id ?? null).catch(() => null);
  const company = catalogueCompany(true, asked, home);

  return company === null ? "" : `company=${company}`;
}

// A path with its query, where it has one.
function withQuery(path: string, ...parts: string[]): string {
  const query = parts.filter((part) => part !== "").join("&");

  return query === "" ? path : `${path}?${query}`;
}

/** The app a route's path names, refused where it is no app's id. */
export function catalogueParam(id: string | undefined): string {
  if (id === undefined || !catalogueId(id)) throw fail(400, wording("app_catalogue.error.not_found"));

  return id;
}

// A map of locales to text as the agency answers it, every value a string.
function texts(value: unknown): Record<string, string> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};

  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== ""));
}

// A word the agency answers, or null where it answers none.
function word(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

// How an MCP item is reached, as the agency answers it (its `docs/api.md`, 「catalogue」): `transport` with, for a
// remote server, its `url`, `auth`, `header` and `secret` and, for a local one, its `command`, each null where the
// manifest names none; null where it answers none or one that does not read.
function catalogueServerOf(value: unknown): CatalogueServer | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;

  const raw = value as Record<string, unknown>;

  if (raw.transport === "local") {
    const command = Array.isArray(raw.command) ? raw.command.filter((one): one is string => typeof one === "string") : [];

    return { transport: "local", command };
  }

  const url = word(raw.url);

  if (raw.transport !== "remote" || url === null) return null;

  const auth = raw.auth === "bearer" || raw.auth === "header" ? raw.auth : "none";

  return { transport: "remote", url, auth, header: auth === "header" ? word(raw.header) : null, secret: auth === "none" ? null : word(raw.secret) };
}

// A memory pack as the agency answers it, each lesson that reads whole; none where an agency answering before packs
// were shown names none.
function lessonsOf(value: unknown): CatalogueLesson[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((one) => {
    const raw = (one ?? {}) as Record<string, unknown>;
    const type = raw.type === "tip" || raw.type === "check" ? raw.type : null;

    if (type === null || typeof raw.key !== "string" || typeof raw.text !== "string" || typeof raw.recallCondition !== "string") return [];

    return [{ key: raw.key, type, text: raw.text, recallCondition: raw.recallCondition, importance: typeof raw.importance === "number" ? raw.importance : null }];
  });
}

// A JSON object's own entries, none for anything else.
function plain(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// An extension manifest as the agency answers it: what a screen shows the item by and what it says it contributes.
// None where the item carries no manifest, as every item shared before the store opened did.
function extensionOf(value: unknown): CatalogueExtension | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;

  const raw = value as Record<string, unknown>;
  const lists: Record<string, string[]> = {};

  for (const [point, named] of Object.entries((raw.contributes ?? {}) as Record<string, unknown>)) {
    if (Array.isArray(named)) lists[point] = named.filter((one): one is string => typeof one === "string");
  }

  const about: Record<string, Record<string, string>> = {};

  for (const [point, told] of Object.entries(plain(raw.about))) {
    const said = Object.entries(plain(told)).filter((one): one is [string, string] => typeof one[1] === "string" && one[1].trim() !== "");

    if (said.length > 0) about[point] = Object.fromEntries(said);
  }

  return {
    publisher: word(raw.publisher),
    version: word(raw.version),
    iconSvg: word(raw.iconSvg),
    iconName: word(raw.iconName),
    categories: Array.isArray(raw.categories) ? raw.categories.filter((one): one is string => typeof one === "string") : [],
    repository: word(raw.repository),
    engines: Object.fromEntries(Object.entries((raw.engines ?? {}) as Record<string, unknown>).filter(([, one]) => typeof one === "string")) as Record<string, string>,
    dependencies: Array.isArray(raw.dependencies) ? raw.dependencies.filter((one): one is string => typeof one === "string") : [],
    contributes: lists,
    about
  };
}

// Where an item was installed from a repository, as the agency answers it; null for an item a person shared.
function originOf(value: unknown): CatalogueOrigin | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;

  const raw = value as Record<string, unknown>;
  const repository = word(raw.repository);

  if (repository === null) return null;

  // The agency pins every install to a commit; an origin that names none is refused.
  const commit = word(raw.commit);

  if (commit === null) throw new Error(`the agency answered no \`commit\` for the origin ${repository}`);

  return {
    repository,
    gitRef: word(raw.gitRef) ?? "HEAD",
    commit,
    upstream: word(raw.upstream),
    waiting: raw.waiting === true
  };
}

// A verdict the console does not know reads as unscanned, never as clean.
function verdictState(value: unknown): RegistryVerdictState {
  return (REGISTRY_VERDICTS as readonly unknown[]).includes(value) ? (value as RegistryVerdictState) : "unscanned";
}

// Where an item was installed from a registry, as the agency answers it; null for any other item.
function registryOriginOf(value: unknown): CatalogueRegistryOrigin | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;

  const raw = value as Record<string, unknown>;
  const registry = word(raw.registry);

  if (registry === null) return null;

  const version = word(raw.version);
  const sourceHash = word(raw.sourceHash);

  if (version === null || sourceHash === null) throw new Error(`the agency answered no pin for an origin of ${registry}`);

  return {
    registry,
    publisher: word(raw.publisher) ?? "",
    slug: word(raw.slug) ?? "",
    version,
    sourceHash,
    verdict: verdictState(raw.verdict),
    upstream: word(raw.upstream),
    waiting: raw.waiting === true
  };
}

function kindOf(value: unknown): CatalogueKind | null {
  return (CATALOGUE_KINDS as readonly unknown[]).includes(value) ? (value as CatalogueKind) : null;
}

// A record naming no kind, or one the console does not know, is an app; `plugin` holds several.
function pluginKindOf(value: unknown): PluginKind {
  return value === "plugin" ? "plugin" : (kindOf(value) ?? "app");
}

function permissionsOf(value: unknown): CataloguePermissions {
  const raw = plain(value) as Partial<CataloguePermissions>;

  return { network: Array.isArray(raw.network) ? raw.network : [], secrets: Array.isArray(raw.secrets) ? raw.secrets : [] };
}

function toolsOf(value: unknown): CataloguePartTool[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((one) => {
    const raw = plain(one);

    return typeof raw.name === "string" ? [{ name: raw.name, title: word(raw.title), description: word(raw.description) ?? "" }] : [];
  });
}

// What a plugin holds. A record from before plugins names no parts: it holds the one item its old fields tell of.
function partsOf(value: unknown, sole: () => CataloguePart): CataloguePart[] {
  const listed = (Array.isArray(value) ? value : []).flatMap((one): CataloguePart[] => {
    const raw = plain(one);
    const kind = kindOf(raw.kind);

    if (kind === null || typeof raw.name !== "string") return [];

    return [
      {
        kind,
        name: raw.name,
        path: word(raw.path) ?? "",
        titles: texts(raw.titles),
        descriptions: texts(raw.descriptions),
        permissions: permissionsOf(raw.permissions),
        tools: toolsOf(raw.tools),
        hooks: Array.isArray(raw.hooks) ? raw.hooks.filter((hook): hook is string => typeof hook === "string") : [],
        server: kind === "mcp" ? catalogueServerOf(raw.server) : null
      }
    ];
  });

  // A built-in's app stands at the apps point and the tools point alike, and is one item.
  const single = listed.filter((part, at) => listed.findIndex((other) => other.kind === part.kind && other.name === part.name) === at);

  return single.length > 0 ? single : [sole()];
}

function solePart(
  kind: PluginKind,
  name: string,
  titles: Record<string, string>,
  descriptions: Record<string, string>,
  permissions: unknown,
  server: CatalogueServer | null
): CataloguePart {
  return { kind: kind === "plugin" ? "app" : kind, name, path: "", titles, descriptions, permissions: permissionsOf(permissions), tools: [], hooks: [], server };
}

function leftOutOf(value: unknown): CatalogueLeftOut[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((one) => {
    const raw = plain(one);

    return typeof raw.kind === "string" && typeof raw.name === "string" ? [{ kind: raw.kind, name: raw.name, path: word(raw.path) ?? "" }] : [];
  });
}

function iconOf(svg: unknown, name: unknown): CatalogueIcon | null {
  const icon = { svg: word(svg), name: word(name) };

  return icon.svg === null && icon.name === null ? null : icon;
}

// A publisher's link is opened from a plugin's page only over https.
function linkOf(value: unknown): string | null {
  const url = word(value);

  return url !== null && URL.parse(url)?.protocol === "https:" ? url : null;
}

// A plugin's listing; an icon it does not carry is the one its extension manifest names.
function listingOf(value: unknown, extension: CatalogueExtension | null): CatalogueListing {
  const raw = plain(value);
  const icon = plain(raw.icon);
  const links = plain(raw.links);

  return {
    category: (CATALOGUE_CATEGORIES as readonly unknown[]).includes(raw.category) ? (raw.category as CatalogueCategory) : null,
    details: texts(raw.details),
    icon: iconOf(icon.svg, icon.name) ?? iconOf(extension?.iconSvg, extension?.iconName),
    links: { documentation: linkOf(links.documentation), support: linkOf(links.support), website: linkOf(links.website), privacy: linkOf(links.privacy) },
    developer: word(raw.developer)
  };
}

// When a plugin was first shared: what the agency records, else its earliest version's time.
function sharedAtOf(value: unknown, versions: CatalogueVersion[]): number | null {
  if (typeof value === "number" && value > 0) return value;

  const times = versions.map((version) => version.sharedAt).filter((time) => time > 0);

  return times.length > 0 ? Math.min(...times) : null;
}

/** A shared item as the agency answers it, read with what a record written before the catalogue held kinds,
 * languages and memory packs lacks: an app, its maker's text alone, nothing the reader may translate, no server and
 * no lessons. */
export function catalogueAppOf(value: CatalogueApp): CatalogueApp {
  const raw = value as Partial<CatalogueApp> & Record<string, unknown>;
  const kind = pluginKindOf(raw.kind);
  const titles = texts(raw.titles);
  const descriptions = texts(raw.descriptions);
  const server = kind === "mcp" ? catalogueServerOf(raw.server) : null;
  const extension = extensionOf(raw.extension);
  const sole = (permissions: unknown) => () => solePart(kind, value.name, titles, descriptions, permissions, server);
  const versions = (Array.isArray(raw.versions) ? raw.versions : []).map((one) => {
    const version = one as CatalogueVersion;

    return { ...version, memories: lessonsOf(version.memories), parts: partsOf(version.parts, sole(version.permissions)), leftOut: leftOutOf(version.leftOut) };
  });
  const may = (raw.may ?? {}) as Partial<CatalogueApp["may"]>;

  return {
    ...value,
    kind,
    language: typeof raw.language === "string" && raw.language !== "" ? raw.language : null,
    titles,
    descriptions,
    machine: Array.isArray(raw.machine) ? raw.machine.filter((one): one is string => typeof one === "string") : [],
    names: raw.builtIn === true ? platformAppNames(value.name) : {},
    server,
    parts: partsOf(raw.parts, sole(raw.permissions)),
    leftOut: leftOutOf(raw.leftOut),
    listing: listingOf(raw.listing, extension),
    sharedAt: sharedAtOf(raw.sharedAt, versions),
    extension,
    builtIn: raw.builtIn === true,
    on: typeof raw.on === "boolean" ? raw.on : null,
    origin: originOf(raw.origin),
    registryOrigin: registryOriginOf(raw.registryOrigin),
    memories: lessonsOf(raw.memories),
    versions,
    may: { ...value.may, translate: may.translate === true, text: may.text === true, turnOnOwn: may.turnOnOwn === true }
  };
}

interface AgencyCatalogue {
  company: string;
  ceiling: ShareScope[];
  apps: CatalogueApp[];
  notices: CatalogueNotice[];
  seenAt?: number | null;
}

// The names of the makers among the reader's company's members, and of the units the reader's controls name.
async function namesOf(read: AgencyCatalogue, signed: SignedIn): Promise<{ people: Record<string, string>; units: Record<string, string> }> {
  const caller = callerOf(signed);
  const members = await companyMembers(null, caller);
  const people = Object.fromEntries(members.map((member) => [String(member.user), member.name]));
  const linked = new Set(read.apps.flatMap((app) => [...app.may.turnOn, ...app.may.recall]).map(linkUnit).filter((unit): unit is number => unit !== null));
  const units = Object.fromEntries(
    await Promise.all(
      [...linked].map(async (unit) => [String(unit), (await unitView(unit)).name] as const)
    )
  );

  return { people, units };
}

/** The reader's company's catalogue as they see it, with the names it mentions; for the administrator, the company
 * `asked` names, else their home company. */
export async function readCatalogue(signed: SignedIn, asked?: unknown): Promise<Catalogue> {
  const path = withQuery(`/catalogue/${accountOf(signed)}`, await companyQuery(signed, asked));
  const [read, reach] = await Promise.all([agencyRoute<AgencyCatalogue>("GET", path, undefined, CALL), readerReach(signed)]);

  return {
    company: read.company,
    me: accountOf(signed),
    ceiling: read.ceiling,
    apps: read.apps.map(catalogueAppOf),
    notices: read.notices,
    seenAt: read.seenAt ?? null,
    reach,
    ...(await namesOf(read, signed))
  };
}

/** A version's source, the newest where none is named. */
export async function catalogueSource(signed: SignedIn, id: string, version: string | null, asked?: unknown): Promise<CatalogueSource> {
  const named = version === null ? "" : `version=${encodeURIComponent(version)}`;
  const path = withQuery(`/catalogue/${accountOf(signed)}/apps/${id}/source`, named, await companyQuery(signed, asked));

  return await agencyRoute<CatalogueSource>("GET", path, undefined, CALL);
}

/** What a share names: the plugin, or with no `parts` the one item of that name and `kind` (`app` covering a personal
 * app and an MCP server). */
export interface CatalogueShare {
  name: string;
  targets: CatalogueTarget[];
  kind?: "app" | "skill";
  parts?: CataloguePartRef[];
  listing?: CatalogueListingEdit;
  language?: string;
}

/** A plugin of the reader's own items shared with the targets named. */
export async function shareApp(signed: SignedIn, body: CatalogueShare): Promise<CatalogueApp> {
  return catalogueAppOf(await agencyRoute<CatalogueApp>("POST", `/catalogue/${accountOf(signed)}/apps`, body, CALL));
}

/** The acts on one app, each answered with the app as it then stands. */
export type CatalogueAct = "install" | "update" | "uninstall" | "clone" | "withdraw" | "approve" | "promote" | "translate" | "listing" | "recall" | "unit";

/** One act on an app as the reader, its body where it takes one; for the administrator, in the company `asked` names,
 * else their home company. */
export async function actOnApp(
  signed: SignedIn,
  id: string,
  act: CatalogueAct,
  body: Record<string, unknown> = {},
  asked?: unknown
): Promise<CatalogueApp> {
  const base = `/catalogue/${accountOf(signed)}/apps/${id}`;
  const company = await companyQuery(signed, asked);

  if (act === "uninstall") return catalogueAppOf(await agencyRoute<CatalogueApp>("DELETE", withQuery(`${base}/install`, company), undefined, CALL));

  if (act === "unit") {
    const unit = Number(body.unit);

    if (!Number.isInteger(unit)) throw fail(400, wording("app_catalogue.error.not_found"));

    return catalogueAppOf(await agencyRoute<CatalogueApp>("POST", withQuery(`${base}/units/${unit}`, company), { on: body.on === true, lock: body.lock === true }, CALL));
  }

  return catalogueAppOf(await agencyRoute<CatalogueApp>("POST", withQuery(`${base}/${act}`, company), body, act === "listing" ? LISTING_CALL : CALL));
}

/** The handler of one act a route's path names on a shared app, its body handed on and the company its query names. */
export function appActHandler(act: Exclude<CatalogueAct, "uninstall" | "unit">) {
  return defineEventHandler(async (event): Promise<CatalogueApp> => {
    const id = catalogueParam(getRouterParam(event, "id"));
    const body = (await readBody<Record<string, unknown>>(event).catch(() => null)) ?? {};

    return await actOnApp(await signedInUser(event), id, act, body, getQuery(event).company);
  });
}

// What both previews show of a plugin not yet kept.
function previewedOf(read: CataloguePreview | CatalogueRegistryPreview) {
  const kind = pluginKindOf(read.kind);
  const extension = extensionOf(read.extension);
  const permissions = permissionsOf(read.permissions);
  const written = (said: unknown) => (typeof said === "string" ? {} : texts(said));

  return {
    kind,
    readme: typeof read.readme === "string" ? read.readme : null,
    memories: lessonsOf(read.memories),
    extension,
    permissions,
    parts: partsOf(read.parts, () => solePart(kind, read.name, written(read.title), written(read.description), permissions, null)),
    leftOut: leftOutOf(read.leftOut),
    listing: listingOf(read.listing, extension)
  };
}

/** What an item of a GitHub repository is, read and shown with nothing kept: the store's own reading of its manifest,
 * its contributions and its README, which the person confirms before anything is installed (agency's `docs/api.md`,
 * 「catalogue」). */
export async function previewGithub(signed: SignedIn, url: string, asked?: unknown): Promise<CataloguePreview> {
  const body = { url };
  const read = await agencyRoute<CataloguePreview>(
    "POST",
    withQuery(`/catalogue/${accountOf(signed)}/github/preview`, await companyQuery(signed, asked)),
    body,
    CALL
  );

  return {
    ...read,
    ...previewedOf(read),
    reach: await readerReach(signed),
    gitRef: typeof read.gitRef === "string" && read.gitRef !== "" ? read.gitRef : null,
    fileCount: typeof read.fileCount === "number" ? read.fileCount : 0
  };
}

/** An item of a GitHub repository installed for the reader, pinned to the commit it was read at. */
export async function installGithub(signed: SignedIn, url: string, language: string | null, asked?: unknown): Promise<CatalogueApp> {
  const body = { url, language: language ?? undefined };
  const read = await agencyRoute<CatalogueApp>(
    "POST",
    withQuery(`/catalogue/${accountOf(signed)}/github/install`, await companyQuery(signed, asked)),
    body,
    CALL
  );

  return catalogueAppOf(read);
}

// A registry's path under the reader's catalogue, with the company an administrator acts in.
async function registryPath(signed: SignedIn, rest: string, asked: unknown, ...query: string[]): Promise<string> {
  return withQuery(`/catalogue/${accountOf(signed)}/registries${rest}`, ...query, await companyQuery(signed, asked));
}

/** The registry a route's path names, refused where it is no registry's id. */
export function registryParam(id: string | undefined): string {
  if (id === undefined || !/^[a-z0-9_-]+$/.test(id)) throw fail(404, wording("app_catalogue.error.registry_missing"));

  return id;
}

/** The outside registries attached to the store for the reader (agency's `docs/api.md`, 「catalogue」). */
export async function listRegistries(signed: SignedIn, asked?: unknown): Promise<CatalogueRegistry[]> {
  const read = await agencyRoute<{ items?: CatalogueRegistry[] }>("GET", await registryPath(signed, "", asked), undefined, REGISTRY_CALL);

  return read.items ?? [];
}

/** A registry's skills for a search, or its most downloaded ones for none. */
export async function searchRegistry(signed: SignedIn, registry: string, q: string, cursor: string | null, asked?: unknown): Promise<CatalogueRegistryHits> {
  const query = new URLSearchParams({ q, ...(cursor === null ? {} : { cursor }) }).toString();
  const path = await registryPath(signed, `/${registry}/search`, asked, query);
  const read = await agencyRoute<{ items?: CatalogueRegistryHit[]; nextCursor?: string | null }>("GET", path, undefined, REGISTRY_CALL);

  return { items: (read.items ?? []).map((hit) => ({ ...hit, version: word(hit.version) })), nextCursor: word(read.nextCursor) };
}

/** A registry's skill read and shown with nothing kept, the newest version where none is named. */
export async function previewRegistry(
  signed: SignedIn,
  registry: string,
  pick: { publisher: string; slug: string },
  asked?: unknown
): Promise<CatalogueRegistryPreview> {
  const path = await registryPath(signed, `/${registry}/preview`, asked);
  const read = await agencyRoute<CatalogueRegistryPreview>("POST", path, pick, REGISTRY_PREVIEW_CALL);

  return { ...read, ...previewedOf(read), reach: await readerReach(signed), verdict: { ...read.verdict, state: verdictState(read.verdict.state) } };
}

/** A registry's skill installed at the version and source hash its reader was shown, once it passes the gates. */
export async function installRegistry(
  signed: SignedIn,
  registry: string,
  pick: { publisher: string; slug: string; version: string; sourceHash: string; language?: string },
  asked?: unknown
): Promise<CatalogueApp> {
  const path = await registryPath(signed, `/${registry}/install`, asked);

  return catalogueAppOf(await agencyRoute<CatalogueApp>("POST", path, pick, { ...REGISTRY_INSTALL_CALL, long: true }));
}

/** A built-in extension switched off or on for the reader, or for a unit they head. */
export async function switchBuiltin(signed: SignedIn, name: string, on: boolean, unit: number | null, asked?: unknown): Promise<CatalogueApp> {
  const read = await agencyRoute<CatalogueApp>(
    "POST",
    withQuery(`/catalogue/${accountOf(signed)}/builtins/${encodeURIComponent(name)}`, await companyQuery(signed, asked)),
    { on, unit: unit ?? undefined },
    CALL
  );

  return catalogueAppOf(read);
}

/** The reader's looking at what was shared with them kept. */
export async function catalogueSeen(signed: SignedIn, asked?: unknown): Promise<{ at: number }> {
  return await agencyRoute<{ at: number }>("POST", withQuery(`/catalogue/${accountOf(signed)}/seen`, await companyQuery(signed, asked)), {}, CALL);
}

/** Every company's requests to make a shared app a platform app, for the administrator, the company and the asker
 * named as the account service names them. */
export async function cataloguePromotions(signed: SignedIn): Promise<CataloguePromotion[]> {
  const items = (await agencyRoute<{ items?: Omit<CataloguePromotion, "companyName" | "byName">[] }>("GET", "/catalogue-promotions", undefined, CALL)).items ?? [];
  const caller = callerOf(signed);
  const [users, units] = await Promise.all([listUsers(caller).catch(() => []), listUnits(caller).catch(() => [])]);
  const userNames = new Map(users.map((user) => [user.user, user.fullName || user.name]));
  const unitNames = new Map(units.map((unit) => [String(unit.id), unit.name]));

  return items.map((item) => ({ ...item, companyName: unitNames.get(item.company) ?? item.company, byName: userNames.get(item.by) ?? item.by }));
}

// --- A company's shared app on a unit's row of the organisation screen's apps tab ---

// The id the agency's catalogue of the company keeps a shared app under, as the reader reads it there.
async function catalogueIdOf(signed: SignedIn, key: string, company: number): Promise<string> {
  const path = withQuery(`/catalogue/${accountOf(signed)}`, await companyQuery(signed, String(company)));
  const read = await agencyRoute<AgencyCatalogue>("GET", path, undefined, CALL);
  const id = read.apps.find((app) => app.key === key)?.id;

  if (id === undefined) throw fail(404, wording("app_catalogue.error.not_found"));

  return id;
}

/** The company's shared items by their key on the delegation chain, as the reader reads the company's catalogue; none
 * where the reader holds no user. A catalogue that cannot be read is thrown. */
export async function companyPlugins(signed: SignedIn, company: number): Promise<Map<string, CatalogueApp>> {
  if (signed.id === null) return new Map();

  const path = withQuery(`/catalogue/${accountOf(signed)}`, await companyQuery(signed, String(company)));
  const read = await agencyRoute<AgencyCatalogue>("GET", path, undefined, CALL);

  return new Map(read.apps.map(catalogueAppOf).map((app) => [app.key, app]));
}

/** As `companyPlugins`, none where the catalogue cannot be read: for a row that stands without it. */
export async function sharedItems(signed: SignedIn, company: number): Promise<Map<string, CatalogueApp>> {
  try {
    return await companyPlugins(signed, company);
  } catch {
    return new Map();
  }
}

/** A company's shared app turned on for a unit through the agency, locked below where `lock` says, so every PC under the
 * unit installs a copy (docs/web.md, 「System and organisation」, the apps tab). */
export async function turnOnSharedApp(signed: SignedIn, unit: number, company: number, key: string, lock: boolean): Promise<void> {
  await actOnApp(signed, await catalogueIdOf(signed, key, company), "unit", { unit, on: true, lock }, String(company));
}

/** A company's shared app recalled at a unit through the agency: its offer off and locked there, and every copy under it
 * taken off its PC. */
export async function recallSharedApp(signed: SignedIn, unit: number, company: number, key: string): Promise<void> {
  await actOnApp(signed, await catalogueIdOf(signed, key, company), "recall", { unit }, String(company));
}
