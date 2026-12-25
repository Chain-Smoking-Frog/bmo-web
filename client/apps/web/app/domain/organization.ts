
import type { Component, ComputedRef, Ref } from "vue";
import type { LocationQuery } from "vue-router";
import type { InviteUnit, UnitRow } from "@web/server-client";
import type { ConsoleScreen } from "#shared/console-bundles";
import type { OrgMemoryUnitView } from "#shared/org-memory";
import type { AgentSection } from "#shared/sections";
import type { AgentTab } from "./agent-settings";
import type { SideNode } from "bmo-ui/app/domain/side-parts";
import type { AvatarProps } from "@nuxt/ui";

import { useAttached } from "./attached";
import { useAdministrator } from "./access";
import { AGENT_TABS } from "./agent-settings";
import { pictureMark } from "./avatars";
import { appUrl } from "./urls";
import { inviteCompanies } from "./invites";
import { declaredPanels } from "./panel-lend";
import { PERSON_PANE_KEY } from "./person-panes";
import { useRosterCompanies } from "./roster";
import { useSectionAccess, useSectionAccessReady } from "./section-access";
import { useSupplyReader, useSupplyUnits } from "./supply";
import { SETTINGS_QUERY } from "./settings-dialog";
import { ORGANIZATION_PATH, PLATFORM_NODE } from "#shared/paths";

import { AGENT_SECTIONS, agentSectionsRead } from "#shared/sections";

// The system and organisation screen (docs/web.md, 「System and organisation」): the scope bar at its head, the reader's
// own, the platform's and an organisation chosen in its own dialog; under it the settings tree of the pages the scope
// holds; and the page open, one of its tabs at a time, a tab to a section. Each section is a component of its own; this
// is only the order they stand in, what each is called and who may open it, the trees, and which scope, page and tab
// the address chooses.

/** The key of the address the organisation chosen stands in, kept as the reader moves between tabs. */
export const ORGANIZATION_KEY = "company";

/** The key of the address a unit chosen in the tree stands in beside its company, kept as the reader moves between
 * tabs; absent where the company itself is chosen. */
export const UNIT_KEY = "unit";

/** The node of every tree of a reader with a user standing for the reader's own link, and the value of `?company=`
 * that chooses it. */
export const PERSON_NODE = "me";

/** A node of the tree that is a link of the delegation chain of its own rather than a company or a unit of one: the
 * platform's, or the reader's own. */
export type LinkNode = typeof PLATFORM_NODE | typeof PERSON_NODE;

/** Who reads the screen, as far as which tabs stand for them: the platform administrator, whether the people
 * roster answers them the organisation chosen to look through (docs/accounts.md, 「The people roster」), and which
 * part of its supply they hold. `known` is false until what decides it has been read, so a tab not yet known to stand
 * is neither drawn nor taken away from the address. */
export interface OrganizationReader {
  administrator: boolean;
  roster: boolean;
  // Whether the reader holds the supply credits of the organisation chosen — their own read, not the roster's.
  supply: boolean;
  // Whether the reader writes the org memory of a unit of the organisation chosen, heading it or holding its grant.
  memory: boolean;
  // Whether the reader heads a unit of the organisation chosen, so may invite into it.
  heads: boolean;
  // Which of the agency's agent sections the reader may read, from the account service's grants; whole for the
  // administrator whatever that read has yet answered. The agent tabs stand where their section is read.
  agents: readonly AgentSection[];
  // Whether anything speaks and hears.
  speech: boolean;
  known: boolean;
}

/** The branches of the settings tree (docs/web.md, 「System and organisation」): the organisation and its people, the
 * agents, the services the node's people use, and the policies. A page of no branch stands at the tree's top on its
 * own. */
export type OrganizationGroup = "organization" | "agents" | "services" | "policies";

/** The branches, each with its name in the language pack and the icon it leads with. */
export const ORGANIZATION_GROUPS: readonly { value: OrganizationGroup; label: string; icon: string }[] = [
  { value: "organization", label: "organization.label.group_organization", icon: "i-material-symbols-account-tree-outline" },
  { value: "agents", label: "organization.label.group_agents", icon: "i-material-symbols-smart-toy-outline" },
  { value: "services", label: "organization.label.group_services", icon: "i-material-symbols-apps" },
  { value: "policies", label: "organization.label.page_policies", icon: "i-material-symbols-policy-outline" }
];

/** One page of the settings tree: its key in the address, `?tab=<value>`, the first page being the node's own address;
 * its name and icon; and the branch it stands in, none for a page standing on its own. Its sections say for themselves
 * that they stand on it. */
export interface OrganizationPage {
  value: string;
  label: string;
  icon: string;
  group: OrganizationGroup | null;
}

/** The settings tree's pages, in the tree's order. */
export const ORGANIZATION_PAGES: readonly OrganizationPage[] = [
  { value: "organization", label: "organization.label.chart", icon: "i-material-symbols-account-tree-outline", group: "organization" },
  { value: "people", label: "roster.label.tab", icon: "i-material-symbols-group-outline", group: "organization" },
  { value: "catalogue", label: "catalogue.label.tab", icon: "i-material-symbols-category-outline", group: "organization" },
  { value: "invites", label: "settings.label.invites", icon: "i-material-symbols-person-add-outline", group: "organization" },
  { value: "agents", label: "organization.label.page_agents", icon: "i-material-symbols-smart-toy-outline", group: "agents" },
  { value: "repositories", label: "agents.label.tab_repositories", icon: "i-material-symbols-folder-outline", group: "agents" },
  { value: "memory", label: "org_memory.label.tab", icon: "i-material-symbols-psychology-outline", group: "agents" },
  { value: "supply", label: "organization.label.page_supply", icon: "i-material-symbols-bolt-outline", group: null },
  { value: "apps", label: "apps.label.tab", icon: "i-material-symbols-apps", group: "services" },
  { value: "storage", label: "org_storage.label.tab", icon: "i-material-symbols-hard-drive-outline", group: "services" },
  { value: "mail", label: "organization.label.page_mail", icon: "i-material-symbols-mail-outline", group: "services" },
  // Pages of one nature each: how a person proves who they are, the logins, keys and secrets that prove it for a run,
  // and under the policies branch the rules on the agents and on who may use what.
  { value: "security", label: "security.label.security_tab", icon: "i-material-symbols-shield-lock-outline", group: null },
  { value: "credentials", label: "organization.label.page_credentials", icon: "i-material-symbols-key-outline", group: null },
  { value: "agent-policies", label: "organization.label.page_agent_policies", icon: "i-material-symbols-smart-toy-outline", group: "policies" },
  { value: "use-policies", label: "organization.label.page_use_policies", icon: "i-material-symbols-rule", group: "policies" },
  { value: "operations", label: "organization.label.page_operations", icon: "i-material-symbols-notifications-outline", group: null }
];

/** One section of a page: a tab of it, one open at a time. */
export interface OrganizationTab {
  // Its key: in the address it opens its page at this tab.
  value: string;
  // The page it stands on.
  page: string;
  // The section of the same page that shows what this one shows: where the reader holds that one, this one stands
  // not, and an address naming it opens that one instead, at `coveredPane` where it shows each person's own part.
  coveredBy?: string;
  coveredPane?: string;
  // Its name in the language pack.
  label: string;
  icon: string;
  // Whether a reader opens it at a company or a unit of one: each tab says so for itself. A link of the chain instead
  // offers the tab by its declared view alone, so no tab needs to speak of a link here.
  opens: (reader: OrganizationReader) => boolean;
  // The keys of the address the tab owns besides `tab`, which go when the reader moves to another tab.
  keys: readonly string[];
  // Whether its content is laid across the whole body, unpadded and scrolling its own regions, rather than in the
  // body's centred reading column.
  wide: boolean;
  // What the component is handed besides what every tab's is.
  props?: Readonly<Record<string, unknown>>;
  // The tab's own component, loaded when it is first opened; a tab a service brings draws its panel instead.
  load?: () => Promise<{ default: Component }>;
  panel?: { service: string; name: string };
  // Stands only where something speaks and hears.
  speech?: true;
  // The components it shows while a link node is chosen, each reading and writing that link of the tab's settings:
  // the platform's own, and the reader's own. These are the whole of what a link node offers: a tab holding no view
  // of a link holds nothing to set there and is not offered at it. Where a link's view still turns on the reader's
  // rights — an agent tab at one's own link stands on its section alone — `opensLink` says so; left out, every
  // reader the link itself reaches opens the view.
  links?: Partial<Record<LinkNode, () => Promise<{ default: Component }>>>;
  opensLink?: (reader: OrganizationReader, link: LinkNode) => boolean;
}

// The components several tabs draw a part each of: one loader to a component, so the page keeps it across them.
const supplyCredentials = () => import("~/components/OrganizationSupplyCredentials.vue");
const agentSettings = () => import("~/components/OrganizationAgents.vue");
const platformAgentSettings = () => import("~/components/OrganizationPlatformAgents.vue");
const ownRoles = () => import("~/components/SettingsOwnRoles.vue");
const supplyPolicy = () => import("~/components/OrganizationSupplyPolicy.vue");
const ownSupply = () => import("~/components/SettingsSupply.vue");
const unitDetail = () => import("~/components/OrganizationUnits.vue");
const unitNodes = () => import("~/components/OrganizationUnitNodesSection.vue");
const unitMemory = () => import("~/components/OrganizationMemory.vue");
const platformMemory = () => import("~/components/OrganizationPlatformMemory.vue");
const catalogueLists = () => import("~/components/OrganizationCatalogue.vue");
const invitations = () => import("~/components/OrganizationInvites.vue");
const operations = () => import("~/components/OrganizationPlatformOperations.vue");

// Every reader the screen stands for, wherever they stand in its tree.
function everyReaderOpens(): boolean {
  return true;
}

// The administrator's chart: the units of an organisation only they stand in whole.
function administratorOpens(reader: OrganizationReader): boolean {
  return reader.administrator;
}

// The administrator, and a member who heads a company (docs/web.md, 「System and organisation」, the people tab).
function rosterReaderOpens(reader: OrganizationReader): boolean {
  return reader.administrator || reader.roster;
}

// The supply tab's readers: the administrator, and a member the account service's read says holds the organisation's
// credits (「System and organisation」, the supply tab).
function supplyReaderOpens(reader: OrganizationReader): boolean {
  return reader.administrator || reader.supply;
}

// The supply's policy and credentials: the administrator, and a member who holds the credits of the organisation
// chosen (「System and organisation」, the supply tab).
function supplyPolicyOpens(reader: OrganizationReader): boolean {
  return reader.administrator || reader.supply;
}

// The org memory tab's readers: the administrator, and a member the account service says writes the org memory of a
// unit of the organisation chosen (「System and organisation」, the org memory tab).
function memoryReaderOpens(reader: OrganizationReader): boolean {
  return reader.administrator || reader.memory;
}

// The read layers: whoever writes a memory and heads a unit of the organisation chosen, since the chain answers a
// unit's link to its heads.
function layersOpens(reader: OrganizationReader): boolean {
  return reader.administrator || (reader.heads && reader.memory);
}

// The agents, storage and mail servers tabs' readers: the administrator, and a member who heads a unit of the organisation chosen, a company's
// head or a unit's below it (「System and organisation」, the agents tab).
function headReaderOpens(reader: OrganizationReader): boolean {
  return reader.administrator || reader.heads;
}

// The platform's own tabs (docs/web.md, 「System and organisation」): what is set for the platform itself — the
// providers every run goes out on and the kinds every person's secret form asks in, with the system mail — stands at
// the platform link alone, which no reader's tree but the administrator's holds. They open for no reader at a
// company, a unit or the reader's own link, so the platform view is what brings them into a row at all.
function platformNodeOnlyOpens(): boolean {
  return false;
}

// The words and the icon of one part of agent management, kept in the one table the old agent screen stood
// the tabs on (docs/web.md, 「System and organisation」, the agent tabs).
function agentWord(value: AgentTab): string {
  return AGENT_TABS.find((one) => one.value === value)!.label;
}

function agentIcon(value: AgentTab): string {
  return AGENT_TABS.find((one) => one.value === value)!.icon;
}

// A row resource's tab — the supervisors with their roles' agents, the repositories, the registered models: its
// section says who may read it, and at a company or a unit the reader must head one of it as well, since the
// agency answers a node's list to its heads alone (「System and organisation」, the agent tabs; the agency's
// `docs/api.md`, 「Who a caller acts for」).
function agentRowsOpens(section: AgentSection) {
  return (reader: OrganizationReader): boolean => reader.administrator || (reader.heads && reader.agents.includes(section));
}

// The same section at a link of the chain without the heading: a reader's own link holds their own rows, which
// their section alone decides, and the platform's link reaches here only through the administrator's tree.
function agentRowsLinkOpens(section: AgentSection) {
  return (reader: OrganizationReader): boolean => reader.administrator || reader.agents.includes(section);
}

// The people tab's key, and the permissions tab's, where a person's sections moved from their pane on the people tab.
const PEOPLE_TAB = "people";
const PERMISSIONS_TAB = "permissions";

export const ORGANIZATION_TABS: readonly OrganizationTab[] = [
  // The units under the node chosen, added, renamed, moved and deleted in place: the administrator's everywhere, and a
  // head's under a unit the head above opened to them, which the account service judges row by row.
  { value: "unit-tree", label: "organization.label.unit_tree", page: "organization", icon: "i-material-symbols-account-tree-outline", opens: headReaderOpens, keys: [], wide: false, load: () => import("~/components/OrganizationUnitEditor.vue") },
  { value: "unit-detail", label: "organization.label.unit_detail", page: "organization", icon: "i-material-symbols-groups-outline", opens: administratorOpens, keys: [], wide: false, props: { part: "info" }, load: unitDetail },
  { value: "unit-members", label: "organization.label.tab_members", page: "organization", icon: "i-material-symbols-group-outline", opens: administratorOpens, keys: [], wide: false, props: { part: "members" }, load: unitDetail },
  { value: "unit-posts", label: "organization.label.tab_posts", page: "organization", icon: "i-material-symbols-badge-outline", opens: administratorOpens, keys: [], wide: false, props: { part: "posts" }, load: unitDetail },
  // The nodes the unit chosen holds, which a head delegates down to a unit they head as well (the agency's
  // docs/person-nodes.md, 「An organisation's nodes」): a list of what the unit has, beside its tree and its people.
  { value: "unit-nodes", label: "organization.label.unit_nodes", page: "organization", icon: "i-material-symbols-computer-outline", opens: headReaderOpens, keys: [], wide: false, props: { part: "nodes" }, load: unitNodes },
  { value: "member-nodes", label: "organization.label.unit_machines", page: "organization", icon: "i-material-symbols-devices-outline", opens: headReaderOpens, keys: [], wide: false, props: { part: "machines" }, load: unitNodes },
  { value: PEOPLE_TAB, label: "roster.label.tab", page: "people", icon: "i-material-symbols-group-outline", opens: rosterReaderOpens, keys: ["q", "kind", "role", "state", "user", PERSON_PANE_KEY], wide: true, load: () => import("~/components/OrganizationPeople.vue") },
  { value: PERMISSIONS_TAB, label: "settings.label.permissions", page: "people", coveredBy: PEOPLE_TAB, coveredPane: "permissions", icon: "i-material-symbols-admin-panel-settings-outline", opens: headReaderOpens, keys: ["user"], wide: false, load: () => import("~/components/OrganizationPermissions.vue") },
  { value: "catalogue", label: "catalogue.label.roles", page: "catalogue", icon: "i-material-symbols-category-outline", opens: rosterReaderOpens, keys: [], wide: false, props: { part: "roles" }, load: catalogueLists },
  { value: "unit-kinds", label: "catalogue.label.kinds", page: "catalogue", icon: "i-material-symbols-label-outline", opens: rosterReaderOpens, keys: [], wide: false, props: { part: "unit-kinds" }, load: catalogueLists },
  // What it sets is a link made into a unit of the organisation chosen and the asks to share a machine into that
  // company, so it declares no view of a link of the chain and stands at an organisation node alone.
  { value: "invites", label: "invites.label.tab_links", page: "invites", icon: "i-material-symbols-person-add-outline", opens: everyReaderOpens, keys: [], wide: false, props: { part: "links" }, load: invitations },
  { value: "share-asks", label: "invites.label.shares", page: "invites", icon: "i-material-symbols-devices-outline", opens: everyReaderOpens, keys: [], wide: false, props: { part: "shares" }, load: invitations },
  // The agents page is the list of agents and each one's own detail; what a node sets for its people's agents stands on
  // the agent policies page. The reader's own agents are their list at their own node.
  { value: "agents", label: "own_agents.title.agents", page: "agents", icon: "i-material-symbols-smart-toy-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, load: () => import("~/components/SettingsOwnAgents.vue"), links: { me: () => import("~/components/SettingsOwnAgents.vue") } },
  { value: "own-instructions", label: "own_agents.title.tab_instructions", page: "agents", icon: "i-material-symbols-description-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, load: () => import("~/components/SettingsOwnInstructions.vue"), links: { me: () => import("~/components/SettingsOwnInstructions.vue") } },
  { value: "rest-hours", label: "own_agents.title.rest_hours", page: "agents", icon: "i-material-symbols-bedtime-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, load: () => import("~/components/OwnRestHours.vue"), links: { me: () => import("~/components/OwnRestHours.vue") } },
  {
    value: "repositories", page: "repositories",
    label: agentWord("repositories"),
    icon: agentIcon("repositories"),
    opens: agentRowsOpens("repositories"),
    keys: [],
    wide: true,
    load: () => import("~/components/AgentsRepositories.vue"),
    links: { platform: () => import("~/components/AgentsRepositories.vue"), me: () => import("~/components/AgentsRepositories.vue") },
    opensLink: agentRowsLinkOpens("repositories")
  },
  // The repositories filed under the reader's own account, at their own node alone, for a reader the repositories
  // table does not stand for: where it stands it lists the same rows at that node, so this list gives way to it.
  { value: "own-repositories", label: "org_agents.title.own_repositories", page: "repositories", coveredBy: "repositories", icon: "i-material-symbols-folder-shared-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, load: () => import("~/components/SettingsOwnRepositories.vue"), links: { me: () => import("~/components/SettingsOwnRepositories.vue") } },
  // The repositories the unit chosen owns, whose people's agents alone work on them; whether its people add them is a
  // rule on the agent policies page.
  { value: "unit-repositories", label: "org_agents.title.repositories", page: "repositories", icon: "i-material-symbols-folder-managed-outline", opens: headReaderOpens, keys: [], wide: false, load: () => import("~/components/OrganizationUnitRepositories.vue") },
  { value: "memory", label: "org_memory.label.tab_memories", page: "memory", icon: "i-material-symbols-psychology-outline", opens: memoryReaderOpens, keys: [], wide: false, props: { part: "own" }, load: unitMemory, links: { platform: platformMemory } },
  { value: "memory-proposals", label: "org_memory.label.tab_proposals", page: "memory", icon: "i-material-symbols-inbox-outline", opens: memoryReaderOpens, keys: [], wide: false, props: { part: "proposals" }, load: unitMemory },
  { value: "memory-review", label: "org_memory.label.tab_review", page: "memory", icon: "i-material-symbols-rate-review-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, props: { part: "proposals" }, load: platformMemory, links: { platform: platformMemory } },
  { value: "memory-inherited", label: "org_memory.label.inherited", page: "memory", icon: "i-material-symbols-account-tree-outline", opens: memoryReaderOpens, keys: [], wide: false, props: { part: "inherited" }, load: unitMemory },
  { value: "memory-layers", label: "org_memory.label.layers", page: "memory", icon: "i-material-symbols-layers-outline", opens: layersOpens, keys: [], wide: false, props: { part: "layers" }, load: unitMemory, links: { platform: platformMemory } },
  // The providers every run goes out on, beside the supply they carry.
  // The logins and keys runs go out on, one table at every node: the reader's own at their link, a unit's at a company
  // or a unit, the platform's at the platform's link.
  // They stand for whoever holds the supply's policy, as the supply page's own parts do.
  { value: "supply-credentials", label: "organization.label.supply_credentials", page: "supply", icon: "i-material-symbols-passkey-outline", opens: supplyPolicyOpens, keys: [], wide: true, load: supplyCredentials, links: { platform: supplyCredentials, me: supplyCredentials } },
  // The services that hear and say a live talk: the platform's at its link, the reader's own at theirs.
  { value: "speech-services", speech: true, label: "organization.label.tab_speech_services", page: "supply", icon: "i-material-symbols-record-voice-over-outline", opens: platformNodeOnlyOpens, keys: [], wide: true, load: () => import("~/components/SpeechServices.vue"), links: { platform: () => import("~/components/SpeechServices.vue"), me: () => import("~/components/SpeechServices.vue") } },
  { value: "providers", label: "settings.label.providers", page: "supply", icon: "i-material-symbols-hub-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, load: () => import("~/components/OrganizationProviders.vue"), links: { platform: () => import("~/components/OrganizationProviders.vue") } },
  // The reader's own supply, at their own node alone: their local AIs, the order their runs walk the sources in and
  // what they spent.
  { value: "supply-sources", page: "supply", label: "organization.label.tab_supply_order", icon: "i-material-symbols-format-list-numbered", opens: platformNodeOnlyOpens, keys: [], wide: false, props: { part: "sources" }, load: ownSupply, links: { me: ownSupply } },
  { value: "local-ai", page: "supply", label: "supply.title.local_ai", icon: "i-material-symbols-memory-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, props: { part: "local-ai" }, load: ownSupply, links: { me: ownSupply } },
  {
    value: "models", page: "supply",
    label: agentWord("models"),
    icon: agentIcon("models"),
    opens: agentRowsOpens("models"),
    keys: [],
    wide: true,
    load: () => import("~/components/AgentsRegistry.vue"),
    links: { platform: () => import("~/components/AgentsRegistry.vue"), me: () => import("~/components/AgentsRegistry.vue") },
    opensLink: agentRowsLinkOpens("models")
  },
  { value: "model-files", page: "supply", label: agentWord("model-files"), icon: agentIcon("model-files"), opens: platformNodeOnlyOpens, keys: [], wide: true, load: () => import("~/components/AgentsCatalogue.vue"), links: { platform: () => import("~/components/AgentsCatalogue.vue") } },
  // The supply tab stands for a reader who holds any part of the organisation's supply — its policy and credits, or
  // its plan alone — the administrator everywhere (docs/web.md, 「System and organisation」, the supply tab).
  { value: "credits", label: "organization.label.tab_credits", page: "supply", icon: "i-material-symbols-bolt-outline", opens: supplyReaderOpens, keys: [], wide: false, load: () => import("~/components/OrganizationSupplyTab.vue"), links: { platform: () => import("~/components/OrganizationPlatformSupply.vue") } },
  { value: "supply-usage", page: "supply", label: "organization.label.tab_usage", icon: "i-material-symbols-monitoring", opens: platformNodeOnlyOpens, keys: [], wide: false, props: { part: "usage" }, load: ownSupply, links: { me: ownSupply } },
  { value: "apps", label: "apps.label.tab_list", page: "apps", icon: "i-material-symbols-apps", opens: everyReaderOpens, keys: ["item"], wide: false, load: () => import("~/components/OrganizationApps.vue"), links: { platform: () => import("~/components/OrganizationPlatformApps.vue"), me: () => import("~/components/OrganizationPersonApps.vue") } },
  // The requests to make a shared personal app a platform app, at the platform's own link.
  { value: "app-requests", label: "app_catalogue.label.promotions", page: "apps", icon: "i-material-symbols-move-to-inbox-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, load: () => import("~/components/OrganizationAppRequests.vue"), links: { platform: () => import("~/components/OrganizationAppRequests.vue") } },
  // The platform's system mail, beside the servers it sends through. Its own content and its platform view are the
  // one component, since the tab stands nowhere else.
  { value: "system-mail", label: "security.label.mail_tab", page: "mail", icon: "i-material-symbols-outgoing-mail", opens: platformNodeOnlyOpens, keys: [], wide: false, load: () => import("~/components/OrganizationSystemMail.vue"), links: { platform: () => import("~/components/OrganizationSystemMail.vue") } },
  // Whether the people under a node must hold a second factor: its heads and the administrator, and the platform's own
  // link for the administrator (docs/web.md, 「System and organisation」, the security tab).
  { value: "security", label: "security.label.security_tab", page: "security", icon: "i-material-symbols-shield-lock-outline", opens: headReaderOpens, keys: [], wide: false, load: () => import("~/components/OrganizationSecurity.vue"), links: { platform: () => import("~/components/OrganizationPlatformSecurity.vue") } },
  { value: "secrets", label: "settings.label.secrets", page: "credentials", icon: "i-material-symbols-key-outline", opens: headReaderOpens, keys: [], wide: false, load: () => import("~/components/OrganizationSecrets.vue"), links: { me: () => import("~/components/OrganizationPersonSecrets.vue") } },
  // What a node sets for the agents of its people and what the links below may change of it: the supervisors given at
  // sign-up, the agents it declares, the instructions and what people may change, and who may set their supervisor.
  { value: "signup-supervisors", label: "organization.label.tab_supervisors", page: "agent-policies", icon: "i-material-symbols-support-agent", opens: headReaderOpens, keys: [], wide: false, props: { part: "supervisors" }, load: agentSettings, links: { platform: platformAgentSettings } },
  { value: "declarations", label: "organization.label.tab_declarations", page: "agent-policies", icon: "i-material-symbols-smart-toy-outline", opens: headReaderOpens, keys: [], wide: false, props: { part: "declarations" }, load: agentSettings, links: { platform: platformAgentSettings } },
  { value: "agent-rules", label: "organization.label.tab_agent_rules", page: "agent-policies", icon: "i-material-symbols-gavel", opens: headReaderOpens, keys: [], wide: false, props: { part: "rules" }, load: agentSettings, links: { platform: platformAgentSettings } },
  { value: "supervisor-permissions", label: "bmo_profile.label.permission", page: "agent-policies", icon: "i-material-symbols-manage-accounts-outline", opens: headReaderOpens, keys: [], wide: false, props: { part: "permissions" }, load: agentSettings },
  { value: "roles", page: "agent-policies", label: agentWord("roles"), icon: agentIcon("roles"), opens: platformNodeOnlyOpens, keys: [], wide: true, load: () => import("~/components/AgentsRoles.vue"), links: { platform: () => import("~/components/AgentsRoles.vue") } },
  // The reader's own roles, at their own node alone: those supplied to them, then those they made.
  { value: "supplied-roles", page: "agent-policies", label: "own_roles.title.supplied", icon: agentIcon("roles"), opens: platformNodeOnlyOpens, keys: [], wide: false, props: { part: "supplied" }, load: ownRoles, links: { me: ownRoles } },
  { value: "own-roles", page: "agent-policies", label: "own_roles.title.own", icon: "i-material-symbols-person-edit-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, props: { part: "made" }, load: ownRoles, links: { me: ownRoles } },
  // The supervisor a search or browse run no supervisor delegated writes its brain for, as the agency's settings hold
  // it, at the platform's own link and the administrator's alone.
  { value: "research-supervisor", page: "agent-policies", label: "agents.label.research_supervisor", icon: "i-material-symbols-travel-explore", opens: platformNodeOnlyOpens, keys: [], wide: false, load: () => import("~/components/ResearchSupervisor.vue"), links: { platform: () => import("~/components/ResearchSupervisor.vue") }, opensLink: administratorOpens },
  // The base prompts a run's system prompt may open with, at the platform's own link and the administrator's alone, as
  // the agency lets the owner alone change them (the agency's `docs/base-prompts.md`).
  {
    value: "base-prompts", page: "agent-policies",
    label: "agents.label.tab_base_prompts",
    icon: "i-material-symbols-article-outline",
    opens: platformNodeOnlyOpens,
    keys: [],
    wide: true,
    load: () => import("~/components/AgentsBasePrompts.vue"),
    links: { platform: () => import("~/components/AgentsBasePrompts.vue") },
    opensLink: administratorOpens
  },
  // Who may use which supply: the providers and models open to a unit's people, then its organisation supply, the
  // personal-account rule and the credit allowance; the platform's default policy at its own link.
  { value: "model-providers", label: "org_agents.title.providers", page: "use-policies", icon: "i-material-symbols-hub-outline", opens: supplyPolicyOpens, keys: [], wide: false, props: { part: "providers" }, load: supplyPolicy },
  { value: "supply-policy", label: "organization.label.tab_supply_rules", page: "use-policies", icon: "i-material-symbols-rule", opens: supplyPolicyOpens, keys: [], wide: false, props: { part: "rules" }, load: supplyPolicy, links: { platform: () => import("~/components/OrganizationPlatformSupplyPolicy.vue") } },
  // What the people under the node may do with personal apps, a rule apart from the apps list (docs/web.md, the apps page).
  { value: "personal-apps", label: "apps.title.personal_apps", page: "use-policies", icon: "i-material-symbols-widgets-outline", opens: headReaderOpens, keys: [], wide: false, load: () => import("~/components/OrganizationPersonalApps.vue"), links: { platform: () => import("~/components/OrganizationPlatformPersonalApps.vue") } },
  // Who may write the unit's org memory, a rule apart from the memories themselves: the unit's heads' (docs/web.md, the org memory page).
  { value: "memory-writers", label: "org_memory.label.writers", page: "use-policies", icon: "i-material-symbols-edit-note-outline", opens: headReaderOpens, keys: [], wide: false, load: () => import("~/components/OrganizationMemoryWriters.vue") },
  // The secret kinds every person's secret form asks in; the secrets themselves stand on the credentials page.
  { value: "secret-kinds", label: "secrets.label.kinds", page: "use-policies", icon: "i-material-symbols-key-vertical-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, load: () => import("~/components/OrganizationSecretKinds.vue"), links: { platform: () => import("~/components/OrganizationSecretKinds.vue") } },
  // How often the agency puts the waiting commits live and how it tells of the queue: the platform's operations, apart
  // from its supply, at its own link alone.
  { value: "operations", label: "agents.title.deploy", page: "operations", icon: "i-material-symbols-rocket-launch-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, props: { part: "deploy" }, load: operations, links: { platform: operations } },
  { value: "job-notices", label: "agents.title.job_notices", page: "operations", icon: "i-material-symbols-timer-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, props: { part: "job" }, load: operations, links: { platform: operations } },
  { value: "notice-kinds", label: "agents.title.notices", page: "operations", icon: "i-material-symbols-notifications-outline", opens: platformNodeOnlyOpens, keys: [], wide: false, props: { part: "kinds" }, load: operations, links: { platform: operations } },
];

// Where a section that once stood here as a tab stands now, by the key its tab had, so a link made before it moved
// still lands on it: the voice briefing in the settings dialog over this screen. `carries` names the
// keys of the old address the new one keeps, such as the person it was open at.
const MOVED_AWAY: Readonly<Record<string, { path: string; query: LocationQuery; carries?: readonly string[] }>> = {
  // A company's BMO default and the one policies page stand on the agent policies, an address still naming the
  // reader's own agents `own-agents` on the agents page, and the plans on the supply page.
  agent: { path: ORGANIZATION_PATH, query: { tab: "agent-policies" }, carries: [ORGANIZATION_KEY, UNIT_KEY] },
  policies: { path: ORGANIZATION_PATH, query: { tab: "agent-policies" }, carries: [ORGANIZATION_KEY, UNIT_KEY] },
  "own-agents": { path: ORGANIZATION_PATH, query: { tab: "agents" }, carries: [ORGANIZATION_KEY, UNIT_KEY] },
  plans: { path: ORGANIZATION_PATH, query: { tab: "credits" }, carries: [ORGANIZATION_KEY, UNIT_KEY] },
  // The provider tools' secrets stand in their provider's settings.
  "provider-secrets": { path: ORGANIZATION_PATH, query: { tab: "providers" }, carries: [ORGANIZATION_KEY] },
  briefing: { path: ORGANIZATION_PATH, query: { [SETTINGS_QUERY]: "briefing" } }
};

/** Where the `/agents` address lands: the platform node's own link, with the agent tab its `tab=` key names
 * where it names one of the platform's and no tab where it names none; the supervisors, which no node holds, land
 * on the reader's own agents (docs/web.md, 「System and organisation」, 「Agent management screen」). */
export function agentsLanding(query: LocationQuery = {}): { path: string; query: LocationQuery } {
  const asked = Array.isArray(query.tab) ? query.tab[0] : query.tab;

  if (asked === "supervisors") return { path: ORGANIZATION_PATH, query: { [ORGANIZATION_KEY]: PERSON_NODE, tab: "agents" } };

  const tab = AGENT_TABS.find((one) => one.value === asked);

  return { path: ORGANIZATION_PATH, query: { [ORGANIZATION_KEY]: PLATFORM_NODE, ...(tab === undefined ? {} : { tab: tab.value }) } };
}

/** The address a key of a tab that moved away from this screen now leads to, where it names one, read off the address it was asked on. */
export function organizationMovedAway(key: unknown, query: LocationQuery = {}): { path: string; query: LocationQuery } | null {
  if (typeof key !== "string" || !Object.hasOwn(MOVED_AWAY, key)) return null;

  const { path, query: lands, carries = [] } = MOVED_AWAY[key]!;
  const carried = Object.fromEntries(carries.flatMap((one) => (query[one] === undefined ? [] : [[one, query[one]]])));

  return { path, query: { ...carried, ...lands } };
}

// Whether a section stands at the node chosen: at a company or a unit of one, by the reader's own say; at a link of
// the chain, only where the section declares its view of that link, which is what the node can show at all. A section
// holding no view of a link is not offered there, so no page falls back to saying it has nothing to set.
function opensAt(tab: OrganizationTab, reader: OrganizationReader, link: LinkNode | null): boolean {
  if (tab.speech === true && !reader.speech) return false;

  if (link === null) return tab.opens(reader);
  // A panel is handed the platform's link or a unit's, never the reader's own.
  if (tab.panel !== undefined) return link === PLATFORM_NODE && reader.administrator;

  return tab.links?.[link] !== undefined && (tab.opensLink?.(reader, link) ?? true);
}

// The sections of a list that stand, a section another of the list shows person by person left out.
function uncovered(list: readonly OrganizationTab[]): OrganizationTab[] {
  return list.filter((tab) => tab.coveredBy === undefined || !list.some((one) => one.value === tab.coveredBy));
}

/** The sections a reader opens at the node chosen: each reader's own say at a company or a unit of one, the views the
 * section declares of that link at a link of the chain, a section another one shows person by person left out. */
export function organizationTabsFor(reader: OrganizationReader, link: LinkNode | null = null, all: readonly OrganizationTab[] = ORGANIZATION_TABS): OrganizationTab[] {
  return uncovered(all.filter((tab) => opensAt(tab, reader, link)));
}

/** Every tab of the screen: those the reader's screens bring as panels, each open to a unit's heads, before the
 * console's own. One stands on the page named after it or after its service, else on a page of its own. */
export function organizationTabs(screens: readonly ConsoleScreen[]): readonly OrganizationTab[] {
  const brought = declaredPanels(screens, "organization-tab").map(
    ({ service, name, title, icon }): OrganizationTab => ({
      value: name,
      page: ORGANIZATION_PAGES.find((page) => page.value === name || page.value === service)?.value ?? name,
      label: title,
      icon,
      opens: headReaderOpens,
      keys: [],
      wide: false,
      panel: { service, name }
    })
  );

  return brought.length === 0 ? ORGANIZATION_TABS : [...brought, ...ORGANIZATION_TABS];
}

/** The tree's pages, and after them one for each tab standing on no page of the tree. */
export function organizationPages(all: readonly OrganizationTab[]): readonly OrganizationPage[] {
  const own = all.filter((tab) => !ORGANIZATION_PAGES.some((page) => page.value === tab.page));

  return [...ORGANIZATION_PAGES, ...own.map((tab): OrganizationPage => ({ value: tab.page, label: tab.label, icon: tab.icon, group: "services" }))];
}

/** One page as the node holds it: the page, and the sections of it that stand there, in their order. */
export interface PageView {
  page: OrganizationPage;
  sections: OrganizationTab[];
}

// The pages a list of sections fills, in the tree's order, each with its sections; a page with none stands not.
function pagesOf(sections: readonly OrganizationTab[]): PageView[] {
  return organizationPages(sections).map((page) => ({ page, sections: sections.filter((tab) => tab.page === page.value) })).filter((view) => view.sections.length > 0);
}

/** The page a key of the address names: a page by its own key, or the page a section's key stands on; none for any
 * other key. */
export function pageKeyOf(asked: unknown, all: readonly OrganizationTab[] = ORGANIZATION_TABS): string | undefined {
  const key = Array.isArray(asked) ? asked[0] : asked;

  if (typeof key !== "string") return undefined;
  if (organizationPages(all).some((page) => page.value === key)) return key;

  return all.find((tab) => tab.value === key)?.page;
}

/** The pages a reader opens at the node chosen, each with the sections of it that stand there. */
export function organizationPagesFor(reader: OrganizationReader, link: LinkNode | null = null, all: readonly OrganizationTab[] = ORGANIZATION_TABS): PageView[] {
  return pagesOf(organizationTabsFor(reader, link, all));
}

/**
 * The pages the tree holds: those the reader opens, and while who reads is still read, the one the address names as
 * well, so the page asked for stands chosen from the server's picture on. A link node's tree is its declared views
 * alone, which no unread reader widens: a page with no view there is never offered, nor chosen.
 */
export function organizationRowPages(reader: OrganizationReader, asked: unknown, link: LinkNode | null = null, all: readonly OrganizationTab[] = ORGANIZATION_TABS): PageView[] {
  const page = pageKeyOf(asked, all);

  return pagesOf(uncovered(all.filter((tab) => opensAt(tab, reader, link) || (link === null && !reader.known && tab.page === page))));
}

// Where a node arrives with no page named: an organisation on the screen's own page, the chart, and a link of the
// chain on the first page holding a view of it, since a link holds no chart of its own.
function arrivalPage(pages: readonly PageView[], link: LinkNode | null): string | undefined {
  return link === null ? ORGANIZATION_PAGES[0]?.value : pages[0]?.page.value;
}

/** The page drawn, with the tab of it that stands open. */
export interface OpenPage extends PageView {
  tab: OrganizationTab;
}

/**
 * The page and tab drawn for the key an address asks for, the node's own arrival page where it names none: the tab it
 * names, else the first tab of the page it names or the named tab stands on, else the first tab of the first page the
 * reader opens. While who reads is still read, only the tab named or the page's own first one is drawn, so the
 * server's picture never holds a tab the browser then takes away.
 */
export function organizationPageOf(asked: unknown, reader: OrganizationReader, link: LinkNode | null = null, all: readonly OrganizationTab[] = ORGANIZATION_TABS): OpenPage | null {
  const pages = organizationPagesFor(reader, link, all);
  const named = Array.isArray(asked) ? asked[0] : asked;
  const key = asked === undefined ? arrivalPage(pages, link) : pageKeyOf(asked, all);
  // A link node's tree stands whatever the reader rights turn out to be, so it is answered on the spot.
  const settled = reader.known || link !== null;
  const view = pages.find((one) => one.page.value === key) ?? (settled ? pages[0] : undefined);

  if (view === undefined) return null;

  const exact = view.sections.find((tab) => tab.value === named);

  if (exact !== undefined) return { ...view, tab: exact };

  const first = view.sections[0]!;

  return settled || first === all.find((tab) => tab.page === view.page.value) ? { ...view, tab: first } : null;
}

// Every key a tab owns, so whichever tab the address stood on, its keys go as the reader moves to another.
const TAB_KEYS = new Set(ORGANIZATION_TABS.flatMap((tab) => tab.keys));

// The first page and its first tab stand at the screen's own address.
function isArrival(key: string): boolean {
  return key === ORGANIZATION_PAGES[0]!.value || key === ORGANIZATION_TABS[0]!.value;
}

/**
 * The address of one tab: the screen's own for the first, `?tab=` for the rest. What the tab left owned goes, and
 * every other key of the address stays, the organisation chosen among them; `carried` names the keys a deliberate open
 * hands the tab entered, such as the organisation and the unit the BMO tab opens at.
 */
export function organizationAddress(value: string, query: LocationQuery = {}, carried: LocationQuery = {}): { path: string; query: LocationQuery } {
  const rest = Object.fromEntries(Object.entries(query).filter(([key]) => key !== "tab" && !TAB_KEYS.has(key)));
  const kept = { ...rest, ...carried };

  return { path: ORGANIZATION_PATH, query: isArrival(value) ? kept : { ...kept, tab: value } };
}

/**
 * The address of one node chosen in the tree, a company or a unit of it: the tab open stays; where the company
 * changes, what that tab held of the company before — its words, its filters, the person open — goes, the person's
 * tab kept for the person opened next; where it stays, the tab keeps all it held. Every other key of the address
 * stays, and the unit stands beside its company, or goes where the company itself is chosen.
 */
export function organizationNodeAddress(company: number, unit: number | null, query: LocationQuery = {}): { path: string; query: LocationQuery } {
  const same = query[ORGANIZATION_KEY] === String(company);
  const rest = Object.fromEntries(Object.entries(query).filter(([key]) => key !== UNIT_KEY && (same || key === PERSON_PANE_KEY || !TAB_KEYS.has(key))));

  return { path: ORGANIZATION_PATH, query: { ...rest, [ORGANIZATION_KEY]: String(company), ...(unit === null ? {} : { [UNIT_KEY]: String(unit) }) } };
}

/**
 * The address of a link node chosen in the tree: the tab open stays, what it held of the company before goes, and the
 * unit with it; `tab` names the tab to open instead, as a door to one tab's settings at that link does.
 */
export function organizationLinkAddress(node: LinkNode, query: LocationQuery = {}, tab?: string): { path: string; query: LocationQuery } {
  const rest = Object.fromEntries(Object.entries(query).filter(([key]) => key !== UNIT_KEY && !TAB_KEYS.has(key) && (tab === undefined || key !== "tab")));
  const open: LocationQuery = tab === undefined || isArrival(tab) ? {} : { tab };

  return { path: ORGANIZATION_PATH, query: { ...rest, [ORGANIZATION_KEY]: node, ...open } };
}

/** Who the link nodes stand for: the platform for the administrator, and the reader's own link for a reader with a
 * user of the account service. */
export interface LinkReach {
  administrator: boolean;
  user: boolean;
}

/** The link nodes a reader's tree holds, in the tree's order: their own first, then the platform. */
export function linkNodesFor(reach: LinkReach): LinkNode[] {
  return [...(reach.user ? [PERSON_NODE] : []), ...(reach.administrator ? [PLATFORM_NODE] : [])] as LinkNode[];
}

/** The link node an address chooses, where it names one the reader's tree holds. */
export function linkChosen(query: LocationQuery, reach: LinkReach): LinkNode | null {
  return linkNodesFor(reach).find((node) => node === query[ORGANIZATION_KEY]) ?? null;
}

/** What each link node of the tree is called and marked by. */
export const LINK_NODES: Readonly<Record<LinkNode, { icon: string; label: string }>> = {
  me: { icon: "i-material-symbols-person-outline", label: "organization.label.person" },
  platform: { icon: "i-material-symbols-public", label: "organization.label.platform" }
};

/** The unit a tab of the screen stands for: the one the tree chooses, `?unit=` beside its company, else the company
 * itself. */
export function useChosenUnit(company: () => number): ComputedRef<number> {
  const route = useRoute();

  return computed(() => {
    const chosen = Number(route.query[UNIT_KEY]);

    return Number.isInteger(chosen) && chosen > 0 ? chosen : company();
  });
}

/** A unit of the organisation tree: where it stands, the company it stands in, and the kind it carries in its
 * company's words, where it carries one. */
export interface TreeUnit extends UnitPlace {
  company: number;
  kind?: string;
  picture?: string | null;
}

/** A node of the organisation tree: a side tree's node, which leads with its picture where the unit keeps one and
 * with its mark otherwise. */
export interface OrganizationNode extends SideNode {
  face?: AvatarProps;
  children?: OrganizationNode[];
}

/**
 * The organisation tree (docs/web.md, 「System and organisation」): each company the reader may set at the top level, in its
 * order, and under it the units given of that company, each under its parent where the parent is among them and
 * under the company otherwise, keyed by their numbers. A unit given that is a company itself stands as that company.
 * Every node leads with its picture, and without one with its mark: a company's building, a unit's people.
 */
export function organizationNodes(companies: readonly Organization[], units: readonly TreeUnit[], at: (path: string) => string = appUrl): OrganizationNode[] {
  const nodeOf = (branch: UnitBranch<TreeUnit>): OrganizationNode => ({
    key: branch.unit.id,
    label: branch.unit.name,
    ...unitMark(branch.unit, UNIT_ICON, at),
    ...(branch.unit.kind ? { badge: branch.unit.kind } : {}),
    ...(branch.children.length === 0 ? {} : { children: branch.children.map(nodeOf) })
  });

  return companies.map((company) => {
    const own = units.find((unit) => unit.id === company.id);
    const under = units.filter((unit) => unit.company === company.id && unit.id !== company.id).map((unit) => (unit.parent === company.id ? { ...unit, parent: null } : unit));
    const children = unitBranches(under).map(nodeOf);

    return { key: company.id, label: company.name, ...unitMark({ name: company.name, picture: company.picture ?? own?.picture }, COMPANY_ICON, at), ...(own?.kind ? { badge: own.kind } : {}), ...(children.length === 0 ? {} : { children }) };
  });
}

// What a node leads with: the unit's picture as its face, or the mark given.
function unitMark(unit: { name: string; picture?: string | null }, icon: string, at: (path: string) => string): { face: AvatarProps } | { icon: string } {
  const face = unitPicture(unit, at);

  return face === undefined ? { icon } : { face };
}

/** Every unit as the administrator's tree holds it, each with its company and its kind. */
export function administratorTreeUnits(units: readonly (UnitPlace & { kind?: { name: string } | null; picture?: string | null })[]): TreeUnit[] {
  return units.map((unit) => ({ id: unit.id, name: unit.name, parent: unit.parent ?? null, company: unitPath(units, unit.id)[0]?.id ?? unit.id, ...(unit.kind ? { kind: unit.kind.name } : {}), ...(unit.picture ? { picture: unit.picture } : {}) }));
}

/** The units a member's tree holds: those they may invite into and those whose org memory they write, each once. */
export function memberTreeUnits(inviteUnits: readonly InviteUnit[], memoryUnits: readonly OrgMemoryUnitView[]): TreeUnit[] {
  const all = new Map<number, TreeUnit>();

  for (const unit of [...inviteUnits, ...memoryUnits]) if (!all.has(unit.id)) all.set(unit.id, { id: unit.id, name: unit.name, parent: unit.parent ?? null, company: unit.company.id, ...(unit.picture ? { picture: unit.picture } : {}) });

  return [...all.values()];
}

/** The company a node of the tree stands in, itself for a company; none for a number the tree does not hold. */
export function companyOfNode(companies: readonly Organization[], units: readonly TreeUnit[], node: number): number | null {
  if (companies.some((company) => company.id === node)) return node;

  return units.find((unit) => unit.id === node)?.company ?? null;
}

/** People and the like carried by the pointer onto a unit of the organisation tree, as the open tab takes them: the
 * kinds of data it takes, whether a unit takes them, and what their drop on a unit does. */
export interface TreeDrop {
  types: readonly string[];
  takes: (unit: number) => boolean;
  onto: (unit: number, event: DragEvent) => void;
}

/** One organisation of the list: a company at the top of the tree of units, by its number and its name. */
export interface Organization {
  id: number;
  name: string;
  // Its picture's address, as a unit reference carries it, where it keeps one.
  picture?: string | null;
}

/**
 * The organisation an address chooses among those the reader may set: the one `?company=` names; else, for a link
 * made before the screen chose an organisation first, the one whose tree holds the unit `?unit=` names; else the
 * first. None where the reader may set none.
 */
export function chosenOrganization(query: LocationQuery, organizations: readonly Organization[], companyOfUnit: (unit: number) => number | null = () => null): Organization | null {
  const named = (value: LocationQuery[string] | undefined): Organization | undefined => {
    const text = Array.isArray(value) ? value[0] : value;

    return typeof text === "string" && /^[1-9][0-9]*$/.test(text) ? organizations.find((one) => one.id === Number(text) || one.id === companyOfUnit(Number(text))) : undefined;
  };
  const asked = Array.isArray(query[ORGANIZATION_KEY]) ? query[ORGANIZATION_KEY][0] : query[ORGANIZATION_KEY];
  const byCompany = typeof asked === "string" ? organizations.find((one) => String(one.id) === asked) : undefined;

  return byCompany ?? named(query.unit) ?? organizations[0] ?? null;
}

/** The companies a member may set something in, each once: those where they head a unit — the invitations' units —
 * and those the roster, the supply reach and the org memory read answer them (docs/web.md, 「System and organisation」). They stand in the tree's order
 * whichever read named them, which for companies is the order of their numbers, as the account service lays its tree. */
export function memberOrganizations(inviteUnits: readonly InviteUnit[], ...more: readonly (readonly Organization[])[]): Organization[] {
  const all = new Map<number, Organization>();

  // Every source names a company by the same number, and not every one carries its picture: the one any carries is kept.
  for (const one of [...inviteCompanies(inviteUnits), ...more.flat()]) {
    const kept = all.get(one.id);

    if (kept === undefined) all.set(one.id, { id: one.id, name: one.name, ...(one.picture ? { picture: one.picture } : {}) });
    else if (!kept.picture && one.picture) kept.picture = one.picture;
  }

  return [...all.values()].sort((one, other) => one.id - other.id);
}

/** The tab of the organisation screen a key names, where it names one. */
export function organizationTabNamed(key: string, all: readonly OrganizationTab[] = ORGANIZATION_TABS): OrganizationTab | null {
  return all.find((tab) => tab.value === key) ?? null;
}

// A reader who holds every part of the screen, for asking which tabs stand by their own say at any node: a tab not
// open to even this reader stands only where a link node's row takes it in.
const EVERY_REACH: OrganizationReader = { administrator: true, speech: true, roster: true, supply: true, memory: true, heads: true, agents: AGENT_SECTIONS, known: true };

// A key an address without a node may still carry for a platform tab that now stands under another: the system
// mail's, which its page now holds.
const PLATFORM_ALIASES: Readonly<Record<string, string>> = { mail: "system-mail" };

/** The tab that stands at the platform link node alone, where a key names one: an address may name it without naming
 * a node, and the node then comes from here (docs/web.md, 「System and organisation」). */
export function platformOnlyTab(asked: unknown): OrganizationTab | null {
  const key = typeof asked === "string" && Object.hasOwn(PLATFORM_ALIASES, asked) ? PLATFORM_ALIASES[asked] : asked;

  return ORGANIZATION_TABS.find((tab) => tab.value === key && !tab.opens(EVERY_REACH) && tab.links?.platform !== undefined) ?? null;
}

// The old administrator screen's address is this screen's platform node now, by the tab each key it held opens
// there; a key naming none of them opens the providers tab, the first tab of that old screen (docs/web.md,
// 「System and organisation」).
const ADMIN_LANDINGS: Readonly<Record<string, string>> = { providers: "providers", "secret-kinds": "secret-kinds", mail: "system-mail", apps: "apps", plans: "credits", credits: "credits" };

/** The address an old `/admin` address lands on: the platform node named, with the tab its `?tab=` key held. */
export function adminLanding(query: LocationQuery): { path: string; query: LocationQuery } {
  const asked = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const tab = typeof asked === "string" && Object.hasOwn(ADMIN_LANDINGS, asked) ? ADMIN_LANDINGS[asked]! : "providers";

  return organizationLinkAddress(PLATFORM_NODE, {}, tab);
}

/**
 * The units the reader heads, as the account service answers them: the units they may invite into
 * (docs/accounts.md, 「Invitations and a person's machine」), each with its company. One read shared by the shell, the
 * screen and the invitations tab; a read that failed holds none.
 */
export function useHeadedUnits(): { units: ComputedRef<InviteUnit[]>; status: Ref<string> } {
  const { data, status } = useFetch<InviteUnit[]>("/api/invites/units", { key: "invite-units", lazy: true, server: false, default: () => [] });

  return { units: computed(() => (status.value === "error" ? [] : (data.value ?? []))), status };
}

/**
 * The units whose org memory the reader writes, as the account service answers them, and whether that read has
 * answered, in either direction (docs/web.md, 「System and organisation」, the org memory tab). One read shared by the shell, the
 * screen and the tab; the units last answered stand while it is asked again, as the tab asks it when it opens, so the
 * tab is never taken away from the reader for the length of that read. A read that failed holds none.
 */
export function useOrgMemoryUnits(): { units: ComputedRef<OrgMemoryUnitView[]>; status: Ref<string>; failed: ComputedRef<boolean>; refresh: () => Promise<void> } {
  const { data, status, refresh } = useFetch<OrgMemoryUnitView[]>("/api/organization/memory/units", { key: "org-memory-units", lazy: true, server: false, default: () => [] });

  return {
    units: computed(() => (status.value === "error" ? [] : (data.value ?? []))),
    status,
    failed: computed(() => status.value === "error"),
    refresh: async () => await refresh()
  };
}

/**
 * Who reads the organisation screen, for the tabs that stand for them: the administrator at once, and a member once
 * the people roster has said which companies they look through, the supply read which their supply reach covers and
 * the org memory read whose units' memory they write. Where an organisation is chosen, each says whether it covers that
 * one; where none is, whether it covers any. A read that failed leaves them as one who looks through none, manages none
 * and writes none. Once all have answered they stay known: a
 * tab that reads one of them itself asks it again as it opens, and that read must not make the reader unknown and
 * take the tab away.
 */
export function useOrganizationReader(chosen: () => number | null = () => null): ComputedRef<OrganizationReader> {
  const administrator = useAdministrator();
  const { companies, status } = useRosterCompanies();
  const supply = useSupplyReader();
  const supplied = useSupplyUnits();
  const memory = useOrgMemoryUnits();
  const headed = useHeadedUnits();
  const sections = useSectionAccess();
  const sectionsReady = useSectionAccessReady();
  const attached = useAttached();
  const rosterAnswered = useAnswered(status);
  const memoryAnswered = useAnswered(memory.status);
  const headsAnswered = useAnswered(headed.status);
  const covers = (list: readonly { id: number }[]): boolean => {
    const company = chosen();

    return company === null ? list.length > 0 : list.some((one) => one.id === company);
  };

  return computed(() => ({
    administrator: administrator.value,
    roster: covers(companies.value),
    supply: covers(supplied.value.filter((one) => one.credits)),
    memory: covers(memory.units.value.map((one) => one.company)),
    heads: covers(headed.units.value.map((one) => one.company)),
    agents: administrator.value ? AGENT_SECTIONS : sectionsReady.value ? agentSectionsRead(sections.value) : [],
    speech: attached.value.speech,
    known: administrator.value || (rosterAnswered.value && supply.value.known && memoryAnswered.value && headsAnswered.value && sectionsReady.value)
  }));
}

// Whether a read has answered once, either way; it stays answered as the read is asked again.
function useAnswered(status: Ref<string>): Ref<boolean> {
  const answered = ref(false);

  watch(
    status,
    (now) => {
      if (now === "success" || now === "error") answered.value = true;
    },
    { immediate: true }
  );

  return answered;
}

/** The key the administrator's read of every unit is kept under, which a change of a company's name reads again. */
export const ORGANIZATION_UNITS_KEY = "organization-units";

/** The organisations the reader may set something in, and what the screen needs to choose one. */
export interface Organizations {
  // Every company the reader may set anything in, in the tree's order; null until the reads that say so answer.
  list: ComputedRef<Organization[] | null>;
  // The units the tree holds under those companies, read with them; null until they answer.
  units: ComputedRef<TreeUnit[] | null>;
  // Why the read failed, empty while it has not.
  failure: ComputedRef<string>;
  // The company a unit stands in, where the reads hold it: an old link naming a unit lands in its organisation.
  companyOf: (unit: number) => number | null;
  reading: ComputedRef<boolean>;
  refresh: () => Promise<void>;
}

/**
 * The organisations the screen lists (docs/web.md, 「System and organisation」): every company for the administrator, read off
 * every unit; for a member the companies where they head a unit, manage the supply, write a unit's org memory or head
 * the company itself. Read once the page stands in the browser and kept while it stands.
 */
export function useOrganizations(failed: (error: unknown) => string): Organizations {
  const administrator = useAdministrator();
  const units = useFetch<UnitRow[]>("/api/organization/units", { key: ORGANIZATION_UNITS_KEY, lazy: true, server: false, immediate: false, default: () => [] });
  const invites = useFetch<InviteUnit[]>("/api/invites/units", { key: "invite-units", lazy: true, server: false, default: () => [] });
  const roster = useRosterCompanies();
  const supply = useSupplyReader();
  const supplied = useSupplyUnits();
  const memory = useOrgMemoryUnits();
  const invitesAnswered = useAnswered(invites.status);
  const rosterAnswered = useAnswered(roster.status);
  const memoryAnswered = useAnswered(memory.status);

  // The administrator's read is asked in the browser alone. Asked while the server draws the page, an answer that came
  // back before the drawing ended would ride to the browser in the page's payload as already read, and the browser
  // would never ask for the list itself.
  if (import.meta.client) {
    watch(
      administrator,
      (now) => {
        if (now && units.status.value === "idle") void units.execute();
      },
      { immediate: true }
    );
  }

  const list = computed<Organization[] | null>(() => {
    if (administrator.value) return units.status.value === "success" ? (units.data.value ?? []).filter(isCompany).map((one) => ({ id: one.id, name: one.name, ...(one.picture ? { picture: one.picture } : {}) })) : null;
    if (!invitesAnswered.value || !rosterAnswered.value || !supply.value.known || !memoryAnswered.value) return null;

    return memberOrganizations(invites.status.value === "success" ? (invites.data.value ?? []) : [], roster.companies.value, supplied.value, memory.units.value.map((one) => one.company));
  });
  const failure = computed(() => (administrator.value && units.error.value ? failed(units.error.value) : ""));
  const treeUnits = computed<TreeUnit[] | null>(() => {
    if (list.value === null) return null;
    if (administrator.value) return administratorTreeUnits(units.data.value ?? []);

    return memberTreeUnits(invites.status.value === "success" ? (invites.data.value ?? []) : [], memory.units.value);
  });

  function companyOf(unit: number): number | null {
    if (administrator.value) return unitPath(units.data.value ?? [], unit)[0]?.id ?? null;

    return [...(invites.data.value ?? []), ...memory.units.value].find((one) => one.id === unit)?.company.id ?? null;
  }

  return {
    list,
    units: treeUnits,
    failure,
    companyOf,
    reading: computed(() => units.status.value === "pending"),
    refresh: async () => {
      if (administrator.value) await units.refresh();
    }
  };
}

// The units tab's tree (docs/web.md, 「System and organisation」, its chart): companies at its top, each unit under its
// parent to any depth. A unit is read by its number, its name and its parent alone, so the tree stands on whatever
// row the service answers.
export interface UnitPlace {
  id: number;
  name: string;
  parent?: number | null;
}

export interface UnitBranch<Unit extends UnitPlace> {
  unit: Unit;
  children: UnitBranch<Unit>[];
}

// The mark a unit keeping no picture stands with: a company's building, and the people of a unit under it.
/** The mark of a company where it keeps no picture, a building. */
export const COMPANY_ICON = "i-material-symbols-domain";
/** The mark of a unit under a company where it keeps no picture, its people. */
export const UNIT_ICON = "i-material-symbols-groups-outline";

/** The console's address of a unit's picture, read off the address the account service carries on the unit's
 * reference (docs/accounts.md, 「A unit's picture」), its moment kept so a new picture is a new address. */
export function unitPictureAddress(picture: string): string {
  return `/api/organization${picture}`;
}

/** A unit's face: its picture where it keeps one, at the console's address `at` makes of a path, and its mark
 * otherwise. */
export function unitAvatar(unit: UnitPlace & { picture?: string | null }, at: (path: string) => string = appUrl): AvatarProps {
  return unitPicture(unit, at) ?? { icon: unitIcon(unit), alt: unit.name };
}

/** A unit's picture as a face, where it keeps one; none otherwise, so the place it stands in keeps its own mark. */
export function unitPicture(unit: { name: string; picture?: string | null }, at: (path: string) => string = appUrl): AvatarProps | undefined {
  return typeof unit.picture === "string" && unit.picture !== "" ? pictureMark(at(unitPictureAddress(unit.picture)), unit.name) : undefined;
}

/** What a unit's choice leads with in a list and on the control showing it chosen: its picture where it keeps one,
 * its mark otherwise. */
export type UnitLead = { avatar: AvatarProps; icon?: undefined } | { icon: string; avatar?: undefined };

/** A unit offered in a select: its words, its number as text and what it leads with. */
export type UnitChoiceItem = { label: string; value: string } & UnitLead;

/** What a unit leads with where it is listed or chosen. */
export function unitLead(unit: UnitPlace & { picture?: string | null }, at: (path: string) => string = appUrl): UnitLead {
  const face = unitPicture(unit, at);

  return face === undefined ? { icon: unitIcon(unit) } : { avatar: face };
}

/** What a select's control leads with for the unit chosen among its choices; nothing where none is chosen. */
export function chosenLead(items: readonly UnitChoiceItem[], value: string | null | undefined): UnitLead | Record<string, never> {
  const item = items.find((one) => one.value === value);

  return item === undefined ? {} : item.avatar === undefined ? { icon: item.icon } : { avatar: item.avatar };
}

/** A unit's mark where it keeps no picture: a company's building, a unit's people. */
export function unitIcon(unit: UnitPlace): string {
  return isCompany(unit) ? COMPANY_ICON : UNIT_ICON;
}

/** Whether a unit stands at the tree's top: a company, with no parent. */
export function isCompany(unit: UnitPlace): boolean {
  return unit.parent === undefined || unit.parent === null;
}

/**
 * The units as a tree in the order they are given: a company, or a unit whose parent is not among them, at the top,
 * and every other unit under its parent.
 */
export function unitBranches<Unit extends UnitPlace>(units: readonly Unit[]): UnitBranch<Unit>[] {
  const branches = new Map(units.map((unit) => [unit.id, { unit, children: [] as UnitBranch<Unit>[] }]));
  const roots: UnitBranch<Unit>[] = [];

  for (const branch of branches.values()) {
    const parent = isCompany(branch.unit) ? undefined : branches.get(branch.unit.parent!);

    (parent?.children ?? roots).push(branch);
  }

  return roots;
}

/** The units from the company down to the one named, itself last; none where it is not among them. */
export function unitPath<Unit extends UnitPlace>(units: readonly Unit[], id: number): Unit[] {
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  const path: Unit[] = [];
  let unit = byId.get(id);

  // A unit met twice ends the walk, so a parent that loops back cannot keep it going.
  while (unit !== undefined && !path.includes(unit)) {
    path.unshift(unit);
    unit = isCompany(unit) ? undefined : byId.get(unit.parent!);
  }

  return path;
}

/** The branches to open so a unit is in view: every unit above it, from its company down. */
export function branchesAbove(units: readonly UnitPlace[], id: number): number[] {
  return unitPath(units, id)
    .slice(0, -1)
    .map((unit) => unit.id);
}

// A move of several people into one unit (docs/web.md, 「System and organisation」, its chart): what the act will write,
// read off the units as they were last read, so the dialog shows who goes where before anything is written and the
// act names, for each person, the unit they stood in when it was shown.
export interface UnitStanding extends UnitPlace {
  heads: string[];
  members: string[];
  // The people holding a post in it.
  concurrent?: string[];
}

/** One person of a move: where they stand now and go, and whether they head the one and will head the other. */
export interface MoveRow {
  user: string;
  from: number;
  to: number;
  // Whether they are granted head of the unit they stand in now, and whether they will head the unit they go to.
  wasHead: boolean;
  head: boolean;
  // Whether the act takes away their head grant on the unit they leave.
  headDropped: boolean;
  // Whether the act ends the post they hold in the unit they go to, which becomes their home.
  postDropped: boolean;
  // Whether the act leaves them as they stand.
  unchanged: boolean;
}

/** What moving people into a unit, each heading it or not, writes for each; a person no unit holds is left out. */
export function movePlan(units: readonly UnitStanding[], people: readonly { user: string; head: boolean }[], to: number): MoveRow[] {
  return people.flatMap(({ user, head }) => {
    const from = units.find((unit) => unit.members.includes(user));

    if (from === undefined) return [];

    const wasHead = from.heads.includes(user);
    const moving = from.id !== to;

    const postDropped = moving && (units.find((unit) => unit.id === to)?.concurrent ?? []).includes(user);

    return [{ user, from: from.id, to, wasHead, head, headDropped: moving && wasHead, postDropped, unchanged: !moving && wasHead === head }];
  });
}
