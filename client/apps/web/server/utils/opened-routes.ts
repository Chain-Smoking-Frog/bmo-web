// What a user other than the platform administrator may reach on the console (docs/web.md, 「Access」):
// each route with the console section it serves and whether it reads or writes it. A route with no section
// is every signed-in login's; a route not here is the administrator's alone. Every route not here answers
// another login as if nothing stood there. The list is the boundary itself, so it is read in one place, and
// the absence test holds every route file to it.

/** The scope a route reads under: the signed-in user's own rows, or the rooms they may read. */
export type RouteScope = "user" | "room";

/** Whether a route reads its section or changes it. */
export type RouteAccess = "read" | "write";

export interface OpenedRoute {
  method: string;
  path: RegExp;
  scope: RouteScope;
  // The console sections the route serves; any one of them opens it. Absent where every signed-in login
  // reaches it and no section is asked.
  sections?: readonly string[];
  // Read where a route only reads; a route without one is read.
  access?: RouteAccess;
  // A route only the administrator reaches, though it stands beside the opened ones; listed here so the route
  // files stay held to one place.
  administrator?: true;
}

const ROOM = ["rooms"];
const LIVE = ["live"];
// Agent management's five parts, each its own permission, and the three whose rows open an agent's own page.
const SUPERVISORS = ["supervisors"];
const ROLES = ["roles"];
const REPOSITORIES = ["repositories"];
const MODELS = ["models"];
const MODEL_FILES = ["model-files"];
const AGENT_PARTS = ["supervisors", "roles", "repositories", "models", "model-files"];
const AGENT_DETAIL = ["supervisors", "roles", "repositories"];
const RESEARCH = ["research"];
const MONITOR = ["monitor"];
const DOCUMENTS = ["documents"];
const ACCOUNT = ["account"];
const SIREN = ["siren"];

// A section's GET routes read it, and every other method writes it.
function section(sections: readonly string[], method: string, path: RegExp): OpenedRoute {
  return { method, path, scope: "user", sections, access: method === "GET" ? "read" : "write" };
}

export const openedRoutes: readonly OpenedRoute[] = [
  // The session and the screens a unit brings, which every signed-in login reads.
  { method: "POST", path: /^\/api\/auth\/(login|logout)$/, scope: "user" },
  { method: "GET", path: /^\/api\/_auth\/session$/, scope: "user" },
  // What a browser tells the console's log of a screen it drew wrong or could not open.
  { method: "POST", path: /^\/api\/client-reports$/, scope: "user" },
  // The second factor's code and the pages with no sign-in — a reset asked, a reset link read and used, an email's
  // link used — which a signed-in login may open too (docs/web.md, 「Access」).
  { method: "POST", path: /^\/api\/auth\/(?:second-factor|password-resets)$/, scope: "user" },
  { method: "GET", path: /^\/api\/auth\/password-resets\/[^/]+$/, scope: "user" },
  { method: "POST", path: /^\/api\/auth\/(?:password-resets|email-verifications)\/[^/]+$/, scope: "user" },
  // One's own account's security: every signed-in login keeps their own (docs/web.md, 「Settings」, the account section's security).
  { method: "GET", path: /^\/api\/account\/security$/, scope: "user" },
  // A person's own messenger accounts, and the keeping of the rooms never added that those accounts read, each
  // reader's own (docs/web.md, 「Settings」, the messengers section).
  { method: "GET", path: /^\/api\/account\/messengers(?:\/keeping|\/[^/]+\/rooms)?$/, scope: "user" },
  { method: "PUT", path: /^\/api\/account\/messengers\/[^/]+(?:\/keeping|\/rooms\/-?\d+\/keeping)?$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/account\/messengers\/[^/]+$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/(?:email-verification|second-factor|second-factor\/confirm|second-factor\/off|recovery-codes|devices\/others)$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/account\/devices\/\d+$/, scope: "user" },
  // A person's account security read, their password and second factor reset, and whether a node asks a second factor:
  // every signed-in login asks, and the account service lets the administrator and the person's heads alone
  // (docs/accounts.md, 「Account security」).
  { method: "GET", path: /^\/api\/organization\/users\/\d+\/security$/, scope: "user" },
  { method: "POST", path: /^\/api\/organization\/users\/\d+\/password-reset$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/users\/\d+\/second-factor$/, scope: "user" },
  { method: "GET", path: /^\/api\/organization\/security$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/security$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/_auth\/session$/, scope: "user" },
  { method: "GET", path: /^\/api\/_nuxt_icon\/[^/]+\.json$/, scope: "user" },
  { method: "GET", path: /^\/api\/console-bundles(?:\/unread)?$/, scope: "user" },
  // Invitations: every signed-in login asks, and the account service decides what each may invite into; the join
  // page's reads, which stand with or without a session.
  { method: "GET", path: /^\/api\/invites(?:\/units)?$/, scope: "user" },
  { method: "POST", path: /^\/api\/invites$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/invites\/[0-9a-f]+$/, scope: "user" },
  // A company's default for its people's BMOs and who under a unit may personalise theirs: every signed-in login asks,
  // and the account service decides who heads what (docs/accounts.md, 「A person's BMO profile」).
  { method: "GET", path: /^\/api\/organization\/companies\/\d+\/agent$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/companies\/\d+\/agent$/, scope: "user" },
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/agent-permissions$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/(?:units|users)\/\d+\/agent-permission$/, scope: "user" },
  // The apps standing on under a unit and for the reader alone: every signed-in login asks, and the account service
  // decides who writes which link of the delegation chain (docs/accounts.md, 「Who changes a link」).
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/apps$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/units\/\d+\/apps\/[^/]+$/, scope: "user" },
  // The tools, skills and apps of a unit and of the reader, with who uses each: every signed-in login asks, and the account
  // service and the agency decide what each reaches (docs/web.md, 「System and organisation」, the apps tab).
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/platform-items$/, scope: "user" },
  { method: "GET", path: /^\/api\/account\/platform-items$/, scope: "user" },
  // An organisation's agents — its supply sources, the providers and models its people may use, its own keys and the
  // agents it declares for its people: every signed-in login asks, and the account service and the agency decide who heads what (docs/web.md, 「System and organisation」).
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/(?:supply|declarations)$/, scope: "user" },
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/declarations\/models\/[^/]+$/, scope: "user" },
  { method: "POST", path: /^\/api\/organization\/units\/\d+\/declarations$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/organization\/units\/\d+\/declarations\/[^/]+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/units\/\d+\/declarations\/[^/]+$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/units\/\d+\/(?:supply\/company|supply\/sources\/[a-z-]+|supply\/providers\/[a-z0-9-]+)$/, scope: "user" },
  { method: "POST", path: /^\/api\/organization\/units\/\d+\/supply\/keys$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/organization\/units\/\d+\/supply\/keys\/[^/]+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/units\/\d+\/supply\/keys\/[^/]+$/, scope: "user" },
  // The personal-account rule and the monthly credit allowance at a unit, each read from the chain on its own: every
  // signed-in login asks, and the account service decides who writes the unit's link, a reader it refuses seeing no
  // group (docs/web.md, 「System and organisation」, the supply tab; docs/accounts.md, 「The personal-account rule」 and
  // 「How an order is resolved」).
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/supply\/(?:accounts|allowance)$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/units\/\d+\/supply\/(?:accounts|allowance)$/, scope: "user" },
  // Where a unit's documents are kept: every signed-in login asks, and the account service decides who writes the
  // unit's link of the delegation chain, bmo-artifact judging the value (docs/web.md, 「System and organisation」, the storage tab).
  { method: "GET", path: /^\/api\/organization\/storage$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/storage$/, scope: "user" },
  // A node's mail servers and what the units below may do with them: every signed-in login asks, and the account
  // service decides who writes the node's link of the delegation chain, bmo-mail judging the servers (docs/web.md,
  // 「System and organisation」, the mail servers tab).
  { method: "GET", path: /^\/api\/organization\/mail-servers$/, scope: "user" },
  { method: "POST", path: /^\/api\/organization\/(?:mail-servers|mail-server-tests)$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/organization\/mail-servers$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/mail-servers$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/mail-servers$/, scope: "user" },
  // An organisation's agent settings — its instructions, its persona's choice, repository management — and its own
  // repositories: every signed-in login asks, and the account service and the agency decide who heads what
  // (docs/web.md, 「System and organisation」, the agents tab).
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/(?:agent-settings|repositories)$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/units\/\d+\/agent-settings$/, scope: "user" },
  { method: "POST", path: /^\/api\/organization\/units\/\d+\/repositories$/, scope: "user" },
  // A repository's removal is the administrator's alone, read and carried out (docs/web.md, 「Access」; the agency's
  // `docs/repositories.md`, 「Removing a repository」).
  { method: "DELETE", path: /^\/api\/organization\/units\/\d+\/repositories\/[^/]+$/, scope: "user", administrator: true },
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/repositories\/[^/]+\/removal$/, scope: "user", administrator: true },
  // A unit's repository read and changed whole, with what its dialog's choices offer: every signed-in login asks, the
  // console reading the unit's link of repository management as the reader and the agency judging the change by
  // whether they head the unit (docs/web.md, 「System and organisation」, the agents tab).
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/repositories\/[^/]+(?:\/models\/[^/]+)?$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/organization\/units\/\d+\/repositories\/[^/]+$/, scope: "user" },
  // A unit's secret space, the kinds its secret form is offered, its people's console sections and the brain layers
  // read for its people: every signed-in login asks, and the account service decides who heads the unit (docs/web.md,
  // 「System and organisation」, the secrets, org memory and permissions tabs).
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/(?:secret-kinds|secrets|people|brain-layers)$/, scope: "user" },
  { method: "POST", path: /^\/api\/organization\/units\/\d+\/secrets$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/units\/\d+\/secrets\/[^/]+$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/units\/\d+\/brain-layers$/, scope: "user" },
  // The organisation tree read and edited: every signed-in login asks, and the account service decides by its tree
  // editing rule who may make, change, open and delete a unit (docs/boundary.md, 「Organisation units」).
  { method: "GET", path: /^\/api\/organization\/companies\/\d+\/unit-tree$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/units\/\d+\/tree-edit$/, scope: "user" },
  { method: "POST", path: /^\/api\/organization\/units$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/organization\/units\/\d+$/, scope: "user" },
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/removal$/, scope: "user" },
  { method: "POST", path: /^\/api\/organization\/units\/\d+\/removal$/, scope: "user" },
  { method: "GET", path: /^\/api\/users\/\d+\/sections$/, scope: "user" },
  { method: "PUT", path: /^\/api\/users\/\d+\/sections$/, scope: "user" },
  // A company's own shared app recalled for a unit: every signed-in login asks, and the agency judges who heads it
  // (docs/web.md, 「System and organisation」, the apps tab).
  { method: "POST", path: /^\/api\/organization\/units\/\d+\/apps\/[^/]+\/recall$/, scope: "user" },
  // The supply sources and the persona's choice as they stand for the reader alone, a unit above deciding some of
  // them (docs/web.md, 「Settings」).
  { method: "GET", path: /^\/api\/account\/(?:supply-sources|agent-persona)$/, scope: "user" },
  { method: "PUT", path: /^\/api\/account\/agent-persona$/, scope: "user" },
  // The reader's own BMO made again or taken away, where their organisation lets them personalise it.
  { method: "POST", path: /^\/api\/account\/own-bmo$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/account\/own-bmo$/, scope: "user" },
  // The reader's own agents and instructions: every signed-in login asks for their own, the agency judging by the
  // delegation chain what they may change (docs/web.md, 「System and organisation」, the agents tab at the reader's own node).
  { method: "GET", path: /^\/api\/account\/(?:own-agents|own-instructions)$/, scope: "user" },
  // The reader's own repositories, and an add of one, which the agency judges by the delegation chain (docs/web.md,
  // 「Settings」, the own repositories).
  { method: "GET", path: /^\/api\/account\/own-repositories$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/own-repositories$/, scope: "user" },
  { method: "GET", path: /^\/api\/account\/own-agents\/models\/[^/]+$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/own-agents(?:\/[^/]+\/back)?$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/account\/own-agents\/[^/]+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/account\/own-agents\/[^/]+$/, scope: "user" },
  { method: "PUT", path: /^\/api\/account\/own-instructions$/, scope: "user" },
  // The reader's own roles and their changes over the supplied ones (docs/web.md, 「Settings」, the own-roles section).
  { method: "GET", path: /^\/api\/account\/own-roles$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/own-roles$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/account\/own-roles\/[^/]+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/account\/own-roles\/[^/]+$/, scope: "user" },
  // The reader's own automatic rest hours, the agency holding each account's apart (docs/web.md, 「Settings」).
  { method: "GET", path: /^\/api\/account\/rest-hours$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/rest-hours$/, scope: "user" },
  { method: "PUT", path: /^\/api\/account\/rest-hours$/, scope: "user" },
  { method: "PUT", path: /^\/api\/account\/rest-hours\/[^/]+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/account\/rest-hours\/[^/]+$/, scope: "user" },
  { method: "GET", path: /^\/api\/account\/apps$/, scope: "user" },
  { method: "PUT", path: /^\/api\/account\/apps\/[^/]+$/, scope: "user" },
  // The reader's personal apps: every signed-in login asks for their own, the agency holding each account's apart
  // (docs/web.md, 「Settings」, the personal apps section).
  { method: "GET", path: /^\/api\/account\/personal-apps$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/personal-apps\/[^/]+\/back$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/account\/personal-apps\/[^/]+$/, scope: "user" },
  // The reader's company's catalogue of shared personal apps: every signed-in login asks for their own account, the agency
  // judging what each sees and may do (docs/web.md, 「App catalogue」).
  { method: "GET", path: /^\/api\/account\/app-catalogue$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/app-catalogue(?:\/seen)?$/, scope: "user" },
  { method: "GET", path: /^\/api\/account\/app-catalogue\/[^/]+\/source$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/app-catalogue\/[^/]+\/(?:install|update|clone|withdraw|approve|promote|translate|listing)$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/account\/app-catalogue\/[^/]+\/install$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/app-catalogue\/github\/preview$/, scope: "user" },
  { method: "GET", path: /^\/api\/account\/app-catalogue\/registries(?:\/[^/]+\/search)?$/, scope: "user" },
  { method: "POST", path: /^\/api\/account\/app-catalogue\/registries\/[^/]+\/(?:preview|install)$/, scope: "user" },
  // The reader's skills: every signed-in login asks for their own, the agency holding each account's apart and judging
  // by the delegation chain who may make one (docs/web.md, 「Settings」, the skills section).
  { method: "GET", path: /^\/api\/account\/personal-skills(?:\/[^/]+)?$/, scope: "user" },
  { method: "PUT", path: /^\/api\/account\/personal-skills\/[^/]+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/account\/personal-skills\/[^/]+$/, scope: "user" },
  // What the reader attached to each of their agents: every signed-in login asks for their own (docs/web.md,
  // 「System and organisation」, the agents tab at the reader's own node).
  { method: "GET", path: /^\/api\/account\/attachments$/, scope: "user" },
  { method: "PUT", path: /^\/api\/account\/attachments\/[^/]+\/[^/]+$/, scope: "user" },
  // A person marked left: every signed-in login asks, and the account service lets the administrator and the person's
  // heads alone (docs/accounts.md, 「A person who leaves」).
  { method: "POST", path: /^\/api\/organization\/users\/\d+\/leave$/, scope: "user" },
  // A post given or taken and an acting head named or ended: every signed-in login asks, and the account service lets
  // the administrator and the unit's heads alone (docs/accounts.md, 「Concurrent posts」 and 「Acting」).
  { method: "PUT", path: /^\/api\/organization\/units\/\d+\/(?:posts\/\d+|acting)$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/units\/\d+\/(?:posts\/\d+|acting)$/, scope: "user" },
  // A person's machines and an organisation unit's nodes: every signed-in login asks, and agency, asked first in the
  // person's name, judges who may set a node record — a node's owners, the heads of a unit holding it, the account
  // itself on its own record — the account service following as `service:web`; a machine read is a member's
  // for a person the people roster lets them look through, and a designation taken away the account's own or the
  // administrator's (docs/accounts.md, 「Invitations and a person's machine」; agency's docs/person-nodes.md, 「An
  // organisation's nodes」).
  { method: "GET", path: /^\/api\/organization\/users\/\d+\/node$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/users\/\d+\/node\/co-owned$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/users\/\d+\/nodes\/[^/]+(?:\/default)?$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/users\/\d+\/nodes\/[^/]+$/, scope: "user" },
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/nodes$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/units\/\d+\/nodes\/[^/]+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/units\/\d+\/nodes\/[^/]+$/, scope: "user" },
  // The asks to share a machine: every signed-in login asks, and the account service lets the administrator, a head
  // of everyone on the machine and the machine's holder decide (docs/accounts.md, 「A machine shared at an
  // invitation's ask」).
  { method: "GET", path: /^\/api\/invites\/shares$/, scope: "user" },
  { method: "POST", path: /^\/api\/invites\/shares\/\d+\/(?:approve|refuse)$/, scope: "user" },
  // A company's roles and unit kinds: every signed-in login asks, and the account service lets anyone of the company
  // read them and the administrator and the company's heads write them (docs/accounts.md, 「Roles and unit kinds」).
  { method: "GET", path: /^\/api\/organization\/companies\/\d+\/(?:roles|unit-kinds)$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/companies\/\d+\/(?:roles|unit-kinds)$/, scope: "user" },
  // A unit's org memory, its proposals and who may write it: every signed-in login asks, and the account service says
  // whom each unit's memory is written by and who grants it (docs/accounts.md, 「A unit's org memory」).
  { method: "GET", path: /^\/api\/organization\/memory\/(?:units|own|\d+(?:\/writers)?)$/, scope: "user" },
  // What a person shares of themselves with their organisation, read, added and taken back by that person alone
  // (docs/web.md, 「Settings」; docs/accounts.md, 「A unit's org memory」).
  { method: "POST", path: /^\/api\/organization\/memory\/own$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/memory\/own\/\d+$/, scope: "user" },
  { method: "POST", path: /^\/api\/organization\/memory\/\d+(?:\/\d+\/accept)?$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/organization\/memory\/\d+\/\d+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/memory\/\d+\/\d+$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/memory\/\d+\/\d+\/fixed$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/memory\/\d+\/\d+\/fixed$/, scope: "user" },
  { method: "PUT", path: /^\/api\/organization\/memory\/\d+\/writers\/\d+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/organization\/memory\/\d+\/writers\/\d+$/, scope: "user" },
  // The people roster, its companies, a page of it, a person and their BMO: every signed-in login asks, and the account
  // service decides whom each looks through (docs/accounts.md, 「The people roster」). A person's rooms, agents, sessions
  // and runs are the administrator's alone.
  { method: "GET", path: /^\/api\/organization\/people(?:\/companies)?$/, scope: "user" },
  { method: "GET", path: /^\/api\/organization\/people\/\d+(?:\/bmo(?:\/picture)?)?$/, scope: "user" },
  // A person's machines, read-only: the roster's reach decides whose, and each row stays where the reader holds `admin`
  // on its node in the account service's relations.
  { method: "GET", path: /^\/api\/organization\/people\/\d+\/machines$/, scope: "user" },
  // A unit's picture, which every list that shows or chooses units draws for whoever reads it (docs/web.md, 「Profile
  // photos」); setting and deleting it stay the administrator's.
  { method: "GET", path: /^\/api\/organization\/units\/\d+\/picture$/, scope: "user" },
  { method: "GET", path: /^\/api\/join\/[0-9a-f]+$/, scope: "user" },
  { method: "POST", path: /^\/api\/join\/[0-9a-f]+\/(accept|proof|pair)$/, scope: "user" },
  // The desktop app's pairing, asked and read with or without a session, and approved by the login signed in on the
  // app's window for their own account.
  { method: "POST", path: /^\/api\/desktop\/pairings$/, scope: "user" },
  { method: "GET", path: /^\/api\/desktop\/pairings\/[A-Za-z0-9_-]+$/, scope: "user" },
  { method: "POST", path: /^\/api\/desktop\/pair\/[0-9A-Za-z-]+\/approve$/, scope: "user" },
  // The desktop app's current release, which its download page reads for every signed-in login, and the app itself
  // with no session.
  { method: "GET", path: /^\/api\/desktop\/release$/, scope: "user" },
  { method: "POST", path: /^\/api\/me\/machine\/proof$/, scope: "user" },
  // The reader's own machine, which the settings' machine section reads and takes away, declares co-owned and marks
  // the default node among, agency judging the last two in the reader's name; the readings of its nodes, a node of
  // theirs shown by another name and a node beside the bound machine taken off the list are the reader's own too.
  { method: "GET", path: /^\/api\/me\/machine$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/me\/machine$/, scope: "user" },
  { method: "GET", path: /^\/api\/me\/machine\/facts$/, scope: "user" },
  { method: "PUT", path: /^\/api\/me\/machine\/(?:co-owned|nodes\/[^/]+\/(?:default|label))$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/me\/machine\/nodes\/[^/]+$/, scope: "user" },
  // A node added to the reader's own account by an install line, its state polled, and the script the line fetches,
  // read with or without a session (docs/accounts.md, 「A node added by an install code」).
  { method: "POST", path: /^\/api\/me\/machine\/installs$/, scope: "user" },
  { method: "GET", path: /^\/api\/me\/machine\/installs\/[^/]+$/, scope: "user" },
  { method: "GET", path: /^\/api\/node-installs\/[^/]+\/[^/]+$/, scope: "user" },
  // The reader's own sections, which the navigation and the page guard read.
  { method: "GET", path: /^\/api\/me\/sections$/, scope: "user" },
  // The reader's own supervisors, whose log and run figures open to them.
  { method: "GET", path: /^\/api\/me\/agents$/, scope: "user" },
  // The reader's own start guide: where it stands, whether it opens by itself, its progress written, a source of the
  // reader's tried and the room its last step opens (docs/web.md, 「The start guide」). A local AI added there is a
  // member's own, or the platform's where the administrator adds it.
  { method: "GET", path: /^\/api\/me\/guide$/, scope: "user" },
  { method: "PUT", path: /^\/api\/me\/guide$/, scope: "user" },
  { method: "GET", path: /^\/api\/me\/guide\/(?:opens|room)$/, scope: "user" },
  { method: "POST", path: /^\/api\/me\/guide\/test$/, scope: "user" },
  { method: "POST", path: /^\/api\/me\/guide\/local-ai$/, scope: "user" },

  // The account's own surface.
  section(ACCOUNT, "POST", /^\/api\/account$/),
  // The language the account reads the console in, which every signed-in login reads and chooses, whatever it may open.
  { method: "GET", path: /^\/api\/account\/language$/, scope: "user" },
  { method: "PUT", path: /^\/api\/account\/language$/, scope: "user" },
  section(ACCOUNT, "GET", /^\/api\/account\/(palette|theme|presence|own-photo|room-thinking)$/),
  section(ACCOUNT, "PUT", /^\/api\/account\/(palette|theme|presence|own-photo|room-thinking)$/),
  // One's own picture, which the account service keeps and lets its person and an administrator change
  // (docs/web.md, 「Profile photos」).
  section(ACCOUNT, "PUT", /^\/api\/account\/picture$/),
  section(ACCOUNT, "DELETE", /^\/api\/account\/picture$/),
  // One's own BMO's profile, which the account service opens only to a person who may personalise it.
  section(ACCOUNT, "GET", /^\/api\/account\/agent(?:\/picture)?$/),
  section(ACCOUNT, "PUT", /^\/api\/account\/agent(?:\/picture)?$/),
  section(ACCOUNT, "DELETE", /^\/api\/account\/agent(?:\/picture)?$/),
  section(ACCOUNT, "GET", /^\/api\/users\/\d+\/profile$/),
  section(ACCOUNT, "PUT", /^\/api\/users\/\d+\/profile$/),
  // The reader's own usage items, whatever sections they hold: the agency keeps each person's apart and answers a
  // reader theirs alone (docs/web.md, 「Usage in the title bar」).
  { method: "GET", path: /^\/api\/usage-sources$/, scope: "user" },
  // The title bar's figures, whatever sections the reader holds: a member reads their own logins alone, as the agency
  // answers a person (docs/web.md, 「Usage in the title bar」).
  { method: "GET", path: /^\/api\/usage$/, scope: "user" },
  { method: "POST", path: /^\/api\/usage-sources$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/usage-sources\/\d+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/usage-sources\/\d+$/, scope: "user" },
  // The reader's own secrets, in their own space, and the kinds every person's form asks in; changing a kind is the
  // administrator's alone.
  section(ACCOUNT, "GET", /^\/api\/secrets$/),
  section(ACCOUNT, "POST", /^\/api\/secrets$/),
  section(ACCOUNT, "DELETE", /^\/api\/secrets\/[^/]+$/),
  // A person's own speech services and the platform's they may use; a call on the platform's registrations is the
  // administrator's, which each route judges by its `scope` (docs/web.md, 「Live talk」).
  section(ACCOUNT, "GET", /^\/api\/speech-services(?:\/providers)?$/),
  section(ACCOUNT, "POST", /^\/api\/speech-services(?:\/tests)?$/),
  section(ACCOUNT, "PATCH", /^\/api\/speech-services\/\d+$/),
  section(ACCOUNT, "DELETE", /^\/api\/speech-services\/\d+$/),
  section(ACCOUNT, "GET", /^\/api\/secret-kinds$/),
  // Where a reader put a pipeline's nodes, each login's own, which the editor lent to a unit's screen keeps whatever
  // the login's sections (docs/web.md, 「Lent editors」).
  { method: "GET", path: /^\/api\/tab-states\/pipeline-layouts$/, scope: "user" },
  { method: "PUT", path: /^\/api\/tab-states\/pipeline-layouts$/, scope: "user" },
  section(ACCOUNT, "GET", /^\/api\/tab-states\/[^/]+$/),
  section(ACCOUNT, "PUT", /^\/api\/tab-states\/[^/]+$/),
  // The rooms a reader pinned for themselves, each login's own (docs/accounts.md, 「A person's own pinned rooms」).
  section(ACCOUNT, "GET", /^\/api\/pinned-rooms$/),
  section(ACCOUNT, "PUT", /^\/api\/pinned-rooms$/),
  section(ACCOUNT, "PATCH", /^\/api\/pinned-rooms$/),
  // Whose sender is the account's and the room's; the account is what every reader keeps.
  section(ACCOUNT, "GET", /^\/api\/owner$/),
  // The people directory, its members list, a person's page and the organisations the room's
  // let-in search finds beside people are the account section's.
  section(ACCOUNT, "GET", /^\/api\/people\/search$/),
  section(ACCOUNT, "GET", /^\/api\/people\/units$/),
  section(ACCOUNT, "GET", /^\/api\/people\/members$/),
  section(ACCOUNT, "GET", /^\/api\/people\/\d+$/),

  // The rooms a reader may read, their messages, files, pictures and the stream that carries their news.
  { ...section(ROOM, "GET", /^\/api\/rooms$/), scope: "room" },
  { ...section(ROOM, "GET", /^\/api\/rooms\/unread$/), scope: "room" },
  // Adding a room and the tools that act on a room's registration are the administrator's alone.
  { method: "GET", path: /^\/api\/room-add(?:\/.*)?$/, scope: "user", administrator: true },
  { method: "GET", path: /^\/api\/rooms\/-?\d+\/remove$/, scope: "user", administrator: true },
  { method: "POST", path: /^\/api\/rooms\/-?\d+\/remove$/, scope: "user", administrator: true },
  { method: "GET", path: /^\/api\/rooms\/-?\d+\/providers$/, scope: "user", administrator: true },
  { method: "GET", path: /^\/api\/rooms\/-?\d+\/supervisors$/, scope: "user", administrator: true },
  { method: "PUT", path: /^\/api\/rooms\/-?\d+\/supervisors$/, scope: "user", administrator: true },
  { method: "POST", path: /^\/api\/rooms\/-?\d+\/pin$/, scope: "user", administrator: true },
  { method: "POST", path: /^\/api\/rooms\/-?\d+\/messages\/-?\d+\/forward$/, scope: "user", administrator: true },
  // A group room opened in the console; adding one from a chat service stays the administrator's, refused in the route.
  section(ROOM, "POST", /^\/api\/rooms$/),
  // A shared room made, or come into by an invite code, and the room two people talk in alone.
  section(ROOM, "POST", /^\/api\/rooms\/(shared|join|direct)$/),
  { ...section(ROOM, "GET", /^\/api\/rooms\/-?\d+\/messages$/), scope: "room" },
  { ...section(ROOM, "POST", /^\/api\/rooms\/-?\d+\/read$/), scope: "room" },
  // A live talk's socket says words in the room, so opening it writes; it judges the room itself as it opens.
  { ...section(ROOM, "GET", /^\/api\/rooms\/-?\d+\/live$/), access: "write" },
  { ...section(ROOM, "GET", /^\/api\/rooms\/-?\d+\/.+$/), scope: "room" },
  { ...section(ROOM, "POST", /^\/api\/rooms\/-?\d+\/.+$/), scope: "room" },
  { ...section(ROOM, "PUT", /^\/api\/rooms\/-?\d+\/.+$/), scope: "room" },
  { ...section(ROOM, "PATCH", /^\/api\/rooms\/-?\d+\/.+$/), scope: "room" },
  { ...section(ROOM, "DELETE", /^\/api\/rooms\/-?\d+\/.+$/), scope: "room" },
  { ...section(ROOM, "GET", /^\/api\/images\/-?\d+\/-?\d+$/), scope: "room" },
  { ...section(ROOM, "GET", /^\/api\/media\/[^/]+\/-?\d+\/-?\d+$/), scope: "room" },
  section(ROOM, "GET", /^\/api\/avatars(?:\/[^/]+\/[^/]+)?$/),
  // A room's picture is set and let go by whoever governs the room, which the receiver judges (docs/web.md, 「Access」);
  // the route keeps a person's and an agent's the administrator's.
  section(ROOM, "PUT", /^\/api\/avatars\/[^/]+\/[^/]+$/),
  section(ROOM, "DELETE", /^\/api\/avatars\/[^/]+\/[^/]+$/),
  // A tab saying what it shows, which is every signed-in account's presence whatever it may read; the route refuses a
  // room the account does not read.
  { method: "POST", path: /^\/api\/push\/watching$/, scope: "room", access: "read" },
  // The receiver's stream carries the news of what runs now as well.
  { method: "GET", path: /^\/api\/events$/, scope: "room", sections: ["rooms", "live"], access: "read" },

  // What is running now, its queue, its deployment and the items it works on.
  // A job's questions are read, answered, talked over and paused under the same section.
  section(LIVE, "GET", /^\/api\/(status|control|deploy|deploy\/log|queue-pause)$/),
  section(LIVE, "POST", /^\/api\/(deploy-hold-release|queue-pause)$/),
  section(LIVE, "GET", /^\/api\/todos(?:\/.*)?$/),
  section(LIVE, "POST", /^\/api\/todos(?:\/.*)?$/),
  section(LIVE, "GET", /^\/api\/questions$/),
  section(LIVE, "POST", /^\/api\/(questions|question-pause)$/),

  // Agent management, a permission to each of its five parts (docs/web.md, 「Access」). An agent's own page and
  // the shared reads a chooser or a mark makes open under any part; what the roles' agents are doing now stands
  // on the roles' tab and on every agents table, and the provider switches and the fallback are read beside every part and written as a
  // supervisor's.
  section(AGENT_DETAIL, "GET", /^\/api\/agents\/[^/]+(?:\/.*)?$/),
  // The agent list every signed-in login reads, narrowed by the route to their own agents and those filed under a
  // unit, so every screen names an agent by its label (docs/web.md, 「Access」).
  { method: "GET", path: /^\/api\/agents$/, scope: "user" },
  // What the agents are doing now, read by every signed-in login for the state cells of their own agents, narrowed by
  // the route to the agents their list holds.
  { method: "GET", path: /^\/api\/agent-runs$/, scope: "user" },
  // The reader's own agents resting at peak hours, narrowed by the route to those (docs/web.md, 「What each agent is
  // doing now」).
  { method: "GET", path: /^\/api\/peak-rest$/, scope: "user" },
  section(SUPERVISORS, "GET", /^\/api\/supervisors(?:\/.*)?$/),
  section(SUPERVISORS, "POST", /^\/api\/supervisors(?:\/.*)?$/),
  section(SUPERVISORS, "PATCH", /^\/api\/supervisors(?:\/.*)?$/),
  section(SUPERVISORS, "DELETE", /^\/api\/supervisors(?:\/.*)?$/),
  section(ROLES, "GET", /^\/api\/roles(?:\/.*)?$/),
  section(ROLES, "POST", /^\/api\/roles(?:\/.*)?$/),
  section(ROLES, "PATCH", /^\/api\/roles(?:\/.*)?$/),
  section(ROLES, "DELETE", /^\/api\/roles(?:\/.*)?$/),
  // A repository's removal is the administrator's alone, both its read and the call that carries it out
  // (docs/web.md, 「Access」; the agency's `docs/repositories.md`, 「Removing a repository」).
  { method: "GET", path: /^\/api\/repositories\/[^/]+\/removal$/, scope: "user", administrator: true },
  { method: "DELETE", path: /^\/api\/repositories(?:\/.*)?$/, scope: "user", administrator: true },
  section(REPOSITORIES, "GET", /^\/api\/(repositories|work-nodes)(?:\/.*)?$/),
  section(REPOSITORIES, "POST", /^\/api\/repositories(?:\/.*)?$/),
  section(REPOSITORIES, "PATCH", /^\/api\/repositories(?:\/.*)?$/),
  section(MODELS, "GET", /^\/api\/models(?:\/.*)?$/),
  section(MODELS, "POST", /^\/api\/models(?:\/.*)?$/),
  section(MODELS, "PATCH", /^\/api\/models(?:\/.*)?$/),
  section(MODELS, "DELETE", /^\/api\/models(?:\/.*)?$/),
  section(MODEL_FILES, "GET", /^\/api\/model-catalogue(?:\/.*)?$/),
  section(MODEL_FILES, "POST", /^\/api\/model-catalogue(?:\/.*)?$/),
  section(SUPERVISORS, "GET", /^\/api\/(chat-documents|default-answerer)(?:\/.*)?$/),
  section(SUPERVISORS, "PATCH", /^\/api\/chat-documents(?:\/.*)?$/),
  // What every part's chooser reads. The provider switches and the fallback are the settings dialog's, which only
  // the administrator opens, so their writes stand with the routes not opened to a member.
  section(AGENT_PARTS, "GET", /^\/api\/fallback(?:\/.*)?$/),
  // The providers and their models every login's road chooser reads, a member's own supervisor's among them.
  { method: "GET", path: /^\/api\/(provider-models|providers)(?:\/.*)?$/, scope: "user" },
  // Each agent's face and its picture, narrowed by the route to the reader's own agents (docs/web.md, 「Profile photos」).
  { method: "GET", path: /^\/api\/agent-faces(?:\/[^/]+)?$/, scope: "user" },
  // What an agent's own page sends, and the stop a run's row offers.
  section(AGENT_DETAIL, "POST", /^\/api\/(launch|worker-word)(?:\/.*)?$/),
  section(["live", "supervisors", "roles"], "POST", /^\/api\/run-stop(?:\/.*)?$/),

  // The research unit's queue, runs and sources, and the settings every run is held to.
  section(RESEARCH, "GET", /^\/api\/research(?:\/.*)?$/),
  section(RESEARCH, "PUT", /^\/api\/research-settings$/),
  section(RESEARCH, "GET", /^\/api\/research-settings$/),
  section(RESEARCH, "POST", /^\/api\/research\/(queue|sources|topics)$/),
  section(RESEARCH, "PATCH", /^\/api\/research\/(queue\/[^/]+|sources\/[^/]+|topics\/[^/]+|state)$/),
  section(RESEARCH, "PUT", /^\/api\/research\/presets\/[^/]+$/),
  section(RESEARCH, "DELETE", /^\/api\/research\/(sources|topics|presets)\/[^/]+$/),

  // Every machine's hardware and the card master's board.
  section(MONITOR, "GET", /^\/api\/(hardware\/machines\/[^/]+|hardware\/machines\/[^/]+\/(history|live)|cards\/(state|events))$/),
  // The nodes a repository's jobs run on are named on its tab as well as on the monitor.
  section(["monitor", "repositories"], "GET", /^\/api\/nodes$/),
  section(MONITOR, "POST", /^\/api\/hardware\/(tracking|cpu-limit)$/),

  // The console's own database, read as tables and rows.
  section(["db"], "GET", /^\/api\/db\/.*$/),
  section(["db"], "POST", /^\/api\/db\/(query|stop)$/),

  // The documents the viewer reads and their translation.
  section(DOCUMENTS, "GET", /^\/api\/documents(?:\/.*)?$/),
  section(DOCUMENTS, "POST", /^\/api\/documents\/.*$/),
  // A text read in the reader's language on view, which every signed-in login meets: a store item's text and the
  // reader's own screens' names among them (docs/web.md, 「The original, and its translation in its place」).
  { method: "POST", path: /^\/api\/translations$/, scope: "user" },

  // What the provider's prompt cache did, as the siren on this machine saw it.
  section(SIREN, "GET", /^\/api\/siren$/),

  // Supply (docs/web.md, the supply sections): the relay stands as one spread of route files under `/api/supply`,
  // one method each, so no path of it stands apart to be opened apart. Every method of it is opened whole under
  // the plain user scope, and the relay itself answers each head as absent to the login it does not belong to —
  // the platform row, the plans and the credits to the administrator alone, the reader's own view, setting,
  // logins and keys to the account section, and every unit and person read to the account service's own
  // judgement of the reader.
  { method: "GET", path: /^\/api\/supply\/.+$/, scope: "user" },
  { method: "POST", path: /^\/api\/supply\/.+$/, scope: "user" },
  { method: "PUT", path: /^\/api\/supply\/.+$/, scope: "user" },
  { method: "PATCH", path: /^\/api\/supply\/.+$/, scope: "user" },
  { method: "DELETE", path: /^\/api\/supply\/.+$/, scope: "user" }
];

/** The opened route a request asks, or null where it asks one the administrator alone reaches. */
export function openedRoute(method: string, path: string): OpenedRoute | null {
  const bare = path.split("?")[0] ?? path;

  return openedRoutes.find((route) => route.method === method.toUpperCase() && route.path.test(bare)) ?? null;
}

/**
 * Who a call taken with no sign-in is judged as: `public:anyone`, whoever asks, or a `link`, the holder of a bearer link
 * whose SHA-256 is the subject (`link:<hash>`) and which the unit that made it keeps. The `public:anyone` calls are the
 * subject of lines the repository's `relations.toml` declares on the console's own objects, and each stands by `viewer`;
 * a `link` is no subject a declaration may name, since the link is made at run time, so it has no declared line. No call
 * reaches the door open by default: a route the list does not name is refused with no sign-in.
 */
export type NoSignInSubject = "public:anyone" | "link";

/** A call the console takes with no sign-in: its method and path, and the standing it is judged by. */
export interface NoSignInRoute {
  method: string;
  path: RegExp;
  subject: NoSignInSubject;
  // The object of the console's own namespace the standing is on.
  object: string;
}

const SIGN_IN = "web/sign-in:root";
const PUBLIC_AUTH = "web/console-route:public-auth";
const PAIRING = "web/desktop-pairing:*";
const RELEASE = "web/desktop-release:current";
const PUBLIC_PAGE = "web/console-page:public";

// The calls the console takes with no sign-in, one list beside the opened routes and held to it the same way. Each
// stands outside the door because it answers what stands before any login (`public:anyone`) or is judged by the link
// it carries (`link`): an invitation's, a reset's or an email's (docs/web.md, 「Access」 and 「Pages with no sign-in」;
// docs/boundary.md, 「The public address」). A pairing, an install code and a webhook's signature are judged by the
// server or unit the route reaches, and the route is open to anyone. Every other `/api/` call of a request nobody
// signed in the door refuses with 401 and one sentence from the pack, before any route runs.
export const noSignInRoutes: readonly NoSignInRoute[] = [
  // The sign-in's own calls, and the session the browser reads for every page, which the sign-in's own module answers.
  { method: "POST", path: /^\/api\/auth\/(?:login|second-factor)$/, subject: "public:anyone", object: SIGN_IN },
  { method: "GET", path: /^\/api\/_auth\/session$/, subject: "public:anyone", object: SIGN_IN },
  // The three pages' calls: a reset asked, a reset link read and used, an email's link used.
  { method: "POST", path: /^\/api\/auth\/password-resets$/, subject: "public:anyone", object: PUBLIC_AUTH },
  { method: "GET", path: /^\/api\/auth\/password-resets\/[^/]+$/, subject: "link", object: PUBLIC_AUTH },
  { method: "POST", path: /^\/api\/auth\/password-resets\/[^/]+$/, subject: "link", object: PUBLIC_AUTH },
  { method: "POST", path: /^\/api\/auth\/email-verifications\/[^/]+$/, subject: "link", object: PUBLIC_AUTH },
  // The join page's reads and acts, each judged by the invitation's link (docs/web.md, 「The join page」).
  { method: "GET", path: /^\/api\/join\/[0-9a-f]+(?:\/share)?$/, subject: "link", object: PUBLIC_AUTH },
  { method: "POST", path: /^\/api\/join\/[0-9a-f]+\/(?:accept|connection|pair|proof|share)$/, subject: "link", object: PUBLIC_AUTH },
  // The desktop app's pairing asked and read, and its release read, which the app checks a server by
  // (docs/web.md, 「Access」).
  { method: "POST", path: /^\/api\/desktop\/pairings$/, subject: "public:anyone", object: PAIRING },
  { method: "GET", path: /^\/api\/desktop\/pairings\/[A-Za-z0-9_-]+$/, subject: "public:anyone", object: PAIRING },
  { method: "GET", path: /^\/api\/desktop\/release$/, subject: "public:anyone", object: RELEASE },
  // A node install's script, fetched by the install line by its code (docs/web.md, 「Access」).
  { method: "GET", path: /^\/api\/node-installs\/[^/]+\/[^/]+$/, subject: "public:anyone", object: PUBLIC_AUTH },
  // GitHub's webhook deliveries, judged by their signature (docs/web.md, 「Access」).
  { method: "POST", path: /^\/api\/github\/deliveries$/, subject: "public:anyone", object: PUBLIC_AUTH },
  // What another server of a shared room asks, judged by its server's signature (docs/web.md, 「Access」).
  { method: "GET", path: /^\/api\/federation\/v1\/.+$/, subject: "public:anyone", object: PUBLIC_AUTH },
  { method: "PUT", path: /^\/api\/federation\/v1\/.+$/, subject: "public:anyone", object: PUBLIC_AUTH },
  { method: "POST", path: /^\/api\/federation\/v1\/.+$/, subject: "public:anyone", object: PUBLIC_AUTH },
  // What stands before any login: the bundle a share page asked for stands under, and the icon collections the
  // cards on no shell draw.
  { method: "GET", path: /^\/api\/console-bundles$/, subject: "public:anyone", object: PUBLIC_PAGE },
  { method: "GET", path: /^\/api\/_nuxt_icon\/[^/]+\.json$/, subject: "public:anyone", object: PUBLIC_PAGE }
];

/** The no-sign-in call a request asks, or null where nobody signed in may not reach it. */
export function noSignInRoute(method: string, path: string): NoSignInRoute | null {
  const bare = path.split("?")[0] ?? path;

  return noSignInRoutes.find((route) => route.method === method.toUpperCase() && route.path.test(bare)) ?? null;
}

/** What the reads with no sign-in the relay lets through stand by, which the manifest names and the relay judges
 * again: a share read is the holder of its link, and a bundle's module and stylesheet are read by anyone. */
export const relayNoSignIn: Readonly<Record<"share" | "bundle-file", { subject: NoSignInSubject; object: string }>> = {
  share: { subject: "link", object: PUBLIC_AUTH },
  "bundle-file": { subject: "public:anyone", object: "web/bundle:*" }
};

/** Whatever else the console serves with no sign-in outside the door's `/api/`: the web app's manifest, and this
 * server's key document at `.well-known/bmo-federation`. */
const OUTSIDE_THE_DOOR: readonly { subject: "public:anyone"; object: string }[] = [
  { subject: "public:anyone", object: "web/console-route:manifest" },
  { subject: "public:anyone", object: PUBLIC_AUTH }
];

/**
 * The distinct lines the console declares for what it serves with no sign-in, as `relations.toml` states them
 * (subject, relation, object), in a stable order: those whose subject is `public:anyone`, each `viewer`.
 */
export function noSignInLines(): { subject: "public:anyone"; relation: "viewer"; object: string }[] {
  const objects = new Set<string>();

  for (const one of [...noSignInRoutes, ...Object.values(relayNoSignIn), ...OUTSIDE_THE_DOOR]) {
    if (one.subject === "public:anyone") objects.add(one.object);
  }

  return [...objects].sort().map((object) => ({ subject: "public:anyone", relation: "viewer", object }));
}
