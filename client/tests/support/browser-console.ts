// A console of its own for the browser tests that drive one (docs/checks.md, 「How the suite runs the tests」):
// the account service on a scratch database of the test server, a stand-in for every unit the console reads, the
// fixture account each of those tests signs in with, and the console's development server on top of them, the
// one console that serves the screen-measuring module; with `BMO_CONSOLE_TEST_BUILT=1`, the console's production
// build and its server in the development server's place. It prints the console's address once the console answers,
// and stands until it is told to stop, then stops everything it started and drops the database.
//
// Usage, from `client/`: `bun tests/support/browser-console.ts`, on the checkout's own server build, or on the
// binary `BMO_WEB_SERVER_BIN` names.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { SQL } from "bun";
import { LAYER_VERSION } from "bmo-ui/shared/console-manifest";
import sharp from "sharp";

import { linkSender } from "../../apps/web/server/utils/account-service";
import { connectionOf } from "../../apps/web/server/utils/db";
import { bringModelIntoForce, serverBinary } from "./account-model";
import { WatchedChildren } from "./children";
import { inMemoryScope } from "./dev-scope";
import { manifestFields } from "./console-manifest";
import { HARNESS_NAMED_UNIT, HARNESS_SCREEN_UNITS, harnessNamedTitle } from "./harness-screens";
import { jobLogAnswer } from "./job-log";
import { mailServersAnswer } from "./mail-servers";
import { orgBrainAnswer } from "./org-brain";
import { capturedMachines, capturedReadings } from "./node-machines";
import { rawNumber } from "./raw-number";
import { roleLogAnswer } from "./role-log";
import { HIGH_ALBUM, HIGH_ANSWERED, HIGH_FILE, HIGH_FILE_NAME, HIGH_FILE_WORDS, HIGH_LINE, HIGH_PICTURE, HIGH_ROOM, highSent, highWords } from "./high-room";
import { UNREAD_LINE, UNREAD_ROOM } from "./unread-room";
import { INVITE_ACCOUNTS, INVITE_ROOM, LEAVER_SENDER, inviteRoom, inviteRoomListed, inviteRoomMade, inviteRoomsOf } from "./invite-room";
import { SYSTEM_ROOM, systemRoom } from "./system-room";
import { ASKED_RUN, askedRunLogAnswer } from "./asked-run";
import { addressOf, BROWSER_CONSOLE_PREFIX, dropScratchDatabase, ScratchDatabase, sweepScratchDatabases } from "./web-database";
import { LABELS } from "./media-labels";
import { removalAnswer } from "./removal-units";
import { usageItemsAnswer } from "./usage-items";

const CLIENT = new URL("../..", import.meta.url).pathname;
const CONSOLE_DIR = join(CLIENT, "apps/web");
const SERVER_DIR = join(CLIENT, "../server");
const TOKEN = "browser-console-token-0123456789";

// The accounts the console-driven tests sign in with, each by the name and password its file names. Each is a
// platform administrator, so its screen reaches every section. The first is the owner's account too: the data move
// takes it as the move's administrator and links the owner's sender to it, so a file that reads the owner's words as
// the reader's own signs in with it (docs/accounts.md, 「The owner's account」).
const ACCOUNTS: readonly [string, string][] = [
  ["agent-topbar", "fixture-password-1558"],
  ["home-repository", "fixture-password-3052"],
  ["agents-general", "fixture-password-2301"],
  ["agents-repo-removal", "fixture-password-4618"],
  ["agents-state", "fixture-password-3049"],
  ["agents-rest", "fixture-password-4417"],
  ["agents-labels", "fixture-password-5126"],
  ["prompt-release", "fixture-password-4592"],
  ["agent-credentials", "fixture-password-4731"],
  ["todo-job-wait", "fixture-password-6127"],
  ["todo-wait-reason", "fixture-password-4791"],
  ["todo-queue-chips", "fixture-password-5185"],
  ["bubble-wrap", "fixture-password-1477"],
  ["composer-view", "fixture-password-2170"],
  ["live-talk", "fixture-password-5239"],
  ["console-ids", "fixture-password-789"],
  ["item-reports", "fixture-password-2251"],
  ["room-unread", "fixture-password-2252"],
  ["room-unread-tabs", "fixture-password-2253"],
  ["room-read-desk", "fixture-password-2953"],
  ["room-read-phone", "fixture-password-2954"],
  ["room-copy", "fixture-password-2254"],
  ["room-members", "fixture-password-2995"],
  ["room-info", "fixture-password-3755"],
  ["agent-room", "fixture-password-3961"],
  // The reader whose own BMO's private room the stand-in names, for the room screen's overlay entry
  // (tests/browser/room-overlay.test.ts).
  ["room-overlay", "fixture-password-5317"],
  ["agents-listed", "fixture-password-2255"],
  ["briefing-chip", "fixture-password-2256"],
  ["bundle-bar", "fixture-password-2258"],
  ["draft-close", "fixture-password-2259"],
  ["prompt-wrap", "fixture-password-1575"],
  ["room-feed", "fixture-password-1457"],
  // The reader who hides their own photo and shows it again (tests/browser/own-photo.test.ts).
  ["own-photo", "fixture-password-5146"],
  ["room-find", "fixture-password-2261"],
  ["room-past", "fixture-password-2943"],
  ["system-lines", "fixture-password-4127"],
  ["pictures", "fixture-password-2262"],
  ["messenger-nodes", "fixture-password-4010"],
  // The reader whose own messenger accounts on both chat services keep their rooms never added or not
  // (tests/browser/settings-messenger-keeping.test.ts), and one who reaches a single node (tests/browser/settings-messengers.test.ts).
  ["messenger-keeping", "fixture-password-4406"],
  ["messenger-one-node", "fixture-password-4407"],
  // One whose accounts on both chat services name a node they no longer reach (tests/browser/settings-messengers.test.ts).
  ["messenger-gone-node", "fixture-password-4408"],
  ["stickers", "fixture-password-3303"],
  ["skeleton259", "fixture-password-259"],
  ["stepper", "fixture-password-2206"],
  ["title-bar", "fixture-password-2318"],
  ["todo-hold", "fixture-password-3236"],
  ["todo-item-head", "fixture-password-3767"],
  ["todo-tabs-line", "fixture-password-3849"],
  ["todo-order-handle", "fixture-password-3961"],
  ["todo-order-tab", "fixture-password-4835"],
  ["topbar-square", "fixture-password-1444"],
  ["desktop-window", "fixture-password-3811"],
  // One signed in on the desktop app's window who asks the login for another account (tests/browser/login-desktop.test.ts).
  ["login-other", "fixture-password-4712"],
  ["briefing-autoplay", "fixture-password-2331"],
  ["mention-agents", "fixture-password-2346"],
  ["brain-translation", "fixture-password-2355"],
  ["voice-transcript", "fixture-password-2361"],
  ["voice-print", "fixture-password-5290"],
  ["high-room", "fixture-password-2963"],
  ["room-moved", "fixture-password-4498"],
  ["room-attach", "fixture-password-2364"],
  ["agent-names", "fixture-password-2371"],
  ["sidebar-sections", "fixture-password-3051"],
  ["personal-apps", "fixture-password-4101"],
  ["personal-screens", "fixture-password-4102"],
  ["app-catalogue", "fixture-password-4103"],
  ["personal-names", "fixture-password-4104"],
  ["monitor-polling", "fixture-password-2372"],
  ["monitor-nodes", "fixture-password-3688"],
  ["monitor-logs", "fixture-password-3689"],
  ["todo-models", "fixture-password-2298"],
  ["todo-assign", "fixture-password-2765"],
  ["todo-testbed", "fixture-password-2771"],
  ["todo-row-unfold", "fixture-password-2784"],
  ["todo-stage-chip", "fixture-password-4578"],
  ["org-settings", "fixture-password-2666"],
  ["settings-hearing", "fixture-password-6128"],
  // The head of a company whose units keep pictures, who reads its BMO permission rows
  // (tests/browser/organization-unit-picture-lists.test.ts).
  ["picture-head", "fixture-password-4505"],
  ["org-agents", "fixture-password-3901"],
  // The administrator of a platform with no working source, whom the start guide leads through its flow
  // (tests/browser/start-guide.test.ts).
  ["guide-admin", "fixture-password-4201"],
  ["org-group", "fixture-password-3903"],
  ["org-storage", "fixture-password-3921"],
  ["org-mail", "fixture-password-3931"],
  ["org-groups", "fixture-password-3905"],
  ["org-kept-view", "fixture-password-4845"],
  ["copy-marks", "fixture-password-3291"],
  ["machine-unbind", "fixture-password-3583"],
  ["permanent-delete", "fixture-password-3611"],
  ["todo-run-figures", "fixture-password-2826"],
  ["todo-stage-figures", "fixture-password-4591"],
  ["todo-job-record", "fixture-password-4240"],
  ["todo-workspace", "fixture-password-4246"],
  ["todo-unknown-words", "fixture-password-4261"],
  ["todo-state-spin", "fixture-password-3877"],
  ["state-word-board", "fixture-password-4601"],
  ["todo-title-reading", "fixture-password-4315"],
  ["todo-sticky-tabs", "fixture-password-4317"],
  ["todo-queue-chips", "fixture-password-5185"],
  ["work-view", "fixture-password-2311"],
  ["tool-clock", "fixture-password-3071"],
  ["record-verdicts", "fixture-password-3145"],
  ["screen-stands", "fixture-password-2411"],
  ["hidden-inputs", "fixture-password-2412"],
  ["secret-request", "fixture-password-2649"],
  ["agent-log-open", "fixture-password-2809"],
  ["agent-log-job-lines", "fixture-password-3055"],
  ["row-add", "fixture-password-2885"],
  ["custom-providers", "fixture-password-4303"],
  ["provider-secrets", "fixture-password-3037"],
  ["deploy-flush", "fixture-password-3842"],
  ["notice-settings", "fixture-password-4519"],
  ["provider-usage", "fixture-password-3768"],
  ["todo-raise", "fixture-password-2871"],
  ["todo-words", "fixture-password-4419"],
  ["todo-unfinished", "fixture-password-3832"],
  ["supervisor-road", "fixture-password-2921"],
  ["builder-model", "fixture-password-2926"],
  ["sidebar-rooms", "fixture-password-2941"],
  ["room-head", "fixture-password-3051"],
  ["person-name", "fixture-password-3096"],
  ["supply-signin", "fixture-password-4411"],
  // The administrator whose Claude logins the screen numbers within their own account, at each width
  // (tests/browser/supply-login-numbers.test.ts).
  ["supply-numbers", "fixture-password-4412"],
  // The reader whose own supply screen must open while their secret list cannot be read
  // (tests/browser/supply-secret-list-failing.test.ts).
  ["supply-store", "fixture-password-4496"],
  // The administrator who adds their own Anthropic API key and gives the platform's Claude accounts to a unit and lends
  // them (tests/browser/supply-api-keys.test.ts).
  ["supply-keys", "fixture-password-4414"],
  ["console-load", "fixture-password-3127"],
  ["deploy-truth", "fixture-password-3187"],
  ["room-presence", "fixture-password-3124"],
  ["room-bottom", "fixture-password-3188"],
  // The reader whose room shows what a thinking round says of itself (tests/browser/room-reasoning.test.ts).
  ["room-reasoning", "fixture-password-4117"],
  ["people-presence", "fixture-password-3293"],
  ["sidebar-agent-rows", "fixture-password-3165"],
  ["person-tabs", "fixture-password-3363"],
  ["date-escape", "fixture-password-3374"],
  ["opened-with", "fixture-password-3376"],
  // The administrator who reads what lies over what with a sheet open (tests/browser/layers.test.ts).
  ["layers", "fixture-password-3377"],
  // The administrator whose phone opens the side drawers (tests/browser/side-drawer-press.test.ts).
  ["side-drawer-press", "fixture-password-4738"],
  ["side-drawer-kept", "fixture-password-4739"],
  // The administrator who reads a supervisor's settings in their tabs (tests/browser/supervisor-settings-tabs.test.ts).
  ["supervisor-tabs", "fixture-password-3378"],
  // The administrator who reads a person's agents and removes one (tests/browser/person-agents.test.ts).
  ["person-agents", "fixture-password-3370"],
  ["choice-select", "fixture-password-3413"],
  ["input-menu-name", "fixture-password-3562"],
  ["qa-admin", "fixture-password-3765"],
  ["app-screens", "fixture-password-3901"],
  ["apps-admin", "fixture-password-3911"],
  ["todo-awaiting", "fixture-password-3826"],
  ["notice-checks", "fixture-password-5172"],
  ["notice-held", "fixture-password-5173"],
  ["four-languages", "fixture-password-4401"],
  ["browser-language", "fixture-password-4402"],
  ["shared-info", "fixture-password-4113"],
  ["own-agents", "fixture-password-4114"],
  // The administrator whose own node holds no agent at all (tests/browser/own-agents-empty.test.ts).
  ["own-agents-none", "fixture-password-4116"],
  ["session-acts", "fixture-password-4115"],
  ["axis-admin", "fixture-password-4121"],
  ["tree-admin", "fixture-password-4611"],
  ["join-signed-in", "fixture-password-4131"],
  // The administrator whose tab signs out and hands over to a member's login (tests/browser/sign-in-sidebar.test.ts).
  ["sign-in-admin", "fixture-password-5201"],
  // The administrator who resets a person's password on the people tab (tests/browser/account-security.test.ts).
  ["security-admin", "fixture-password-5100"],
  // The administrator who opens an address no page answers (tests/browser/error-page.test.ts).
  ["error-page", "fixture-password-4404"],
  // The administrator who sets a supervisor's research model (tests/browser/supervisor-research-road.test.ts).
  ["research-road", "fixture-password-4532"],
  // The administrator who edits a job pipeline's node graph with a finger (tests/browser/pipeline-editor.test.ts).
  ["pipeline-editor", "fixture-password-5388"],
  // The administrator who works the pipeline screen's checks tab (tests/browser/work-checks.test.ts).
  ["work-checks", "fixture-password-5234"],
  // The administrator who reads their own usage items under the accounts (tests/browser/usage-items.test.ts).
  ["usage-items", "fixture-password-4662"],
  // The administrator who reads the platform's second factor requirement (tests/browser/organization-security.test.ts).
  ["second-factor-follow", "fixture-password-4711"],
  // The administrator who saves a pipeline to a file and imports one (tests/browser/pipeline-transfer.test.ts).
  ["pipeline-transfer", "fixture-password-5139"],
  // The administrator who saves a node preset to a file and imports one (tests/browser/research-preset-transfer.test.ts).
  ["preset-transfer", "fixture-password-5140"]
];

// The account security files' members, by the name and password each signs in with; each keeps the email
// `<name>@example.test`, verified through the mail the stand-in bmo-mail keeps.
const SECURITY_MEMBERS: readonly [string, string][] = [
  ["security-forgot-1280", "fixture-password-5101"],
  ["security-forgot-360", "fixture-password-5102"],
  ["security-factor-1280", "fixture-password-5103"],
  ["security-factor-360", "fixture-password-5104"],
  ["security-target-1280", "fixture-password-5105"],
  ["security-target-360", "fixture-password-5106"]
];

// The member accounts a test signs in with to read a section by its permission rather than as the administrator,
// each with the console sections it is given once the console answers (docs/accounts.md, 「Console sections」).
// A member is made by the user script without the administrator flag, and its sections are written whole as the
// administrator's screen writes them.
const MEMBERS: readonly { name: string; password: string; sections: readonly { section: string; read: boolean; write: boolean }[] }[] = [
  {
    name: "room-writer",
    password: "fixture-password-2401",
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true }
    ]
  },
  // A member who keeps usage items of their own (tests/browser/usage-items.test.ts).
  {
    name: "usage-items-member",
    password: "fixture-password-4663",
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true }
    ]
  },
  {
    name: "tester",
    password: "fixture-password-3766",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // A person with a BMO of their own and its private room, whose profile names the BMO (tests/browser/agent-room.test.ts).
  {
    name: "agent-room-person",
    password: "fixture-password-3962",
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true }
    ]
  },
  // A member whose login is an email address, as an invitation takes one (docs/accounts.md, 「Users and senders」).
  {
    name: "email-member@example.com",
    password: "fixture-password-4501",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The people the permanent delete's file deletes for good, one at each width (tests/browser/permanent-delete.test.ts).
  ...["removal-target-1280", "removal-target-360"].map((name, index) => ({
    name,
    password: `fixture-password-36${20 + index}`,
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  })),
  // The member who adds a repository of their own, for whom no repositories table stands at their own node
  // (tests/browser/own-repositories.test.ts).
  {
    name: "own-repositories",
    password: "fixture-password-4139",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  {
    name: "org-member",
    password: "fixture-password-2667",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // A head of a unit under a company that locks its mail servers, who reads the lock and may change nothing
  // (tests/browser/organization-mail-servers.test.ts).
  {
    name: "mail-head",
    password: "fixture-password-3932",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // A person under a company whose heads decide their agents' settings, who owns a BMO of their own (docs/web.md,
  // 「Settings」, the supply and own-BMO sections).
  {
    name: "org-group-person",
    password: "fixture-password-3904",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The person whose runs only their own supply can carry, who sets up a login of their own before they start
  // (docs/web.md, 「The join page」).
  {
    name: "agent-login",
    password: "fixture-password-3902",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The member a tab signs in as once another login has signed out of it, and the new members whose first sign-in
  // the start guide holds, one for each width, whose runs only their own supply can carry
  // (tests/browser/sign-in-sidebar.test.ts).
  ...["sign-in-member", "first-sign-in-1280", "first-sign-in-360"].map((name, at) => ({
    name,
    password: `fixture-password-${5202 + at}`,
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  })),
  // The person who brings a local AI of their own, whose own supply is all that carries their runs and whose PC the
  // agency reaches (docs/web.md, 「The start guide」 and 「System and organisation」, the supply tab's local AIs at the
  // reader's own node).
  {
    name: "local-ai-member",
    password: "fixture-password-4203",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The person whose organisation supplies their runs, who may add their own beside it or put it off in the start
  // guide (docs/web.md, 「The start guide」).
  {
    name: "guide-member",
    password: "fixture-password-4202",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The invite room's people (tests/support/invite-room.ts): its opener and a member who write there, a member whose
  // rooms section only reads, the guests let in and the members who leave it.
  ...[INVITE_ACCOUNTS.opener, INVITE_ACCOUNTS.writer, ...INVITE_ACCOUNTS.guests, ...INVITE_ACCOUNTS.leavers].map(({ name, password }) => ({
    name,
    password,
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true }
    ]
  })),
  {
    ...INVITE_ACCOUNTS.reader,
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  {
    name: "room-reader",
    password: "fixture-password-2402",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The person who gives their own name on their account's profile.
  {
    name: "name-member",
    password: "fixture-password-3097",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The person whose settings' machine section is read, who holds no section but their account.
  {
    name: "pair-member",
    password: "fixture-password-3080",
    sections: [{ section: "account", read: true, write: true }]
  },
  // The people the organisation chart moves into another unit together, who never sign in.
  ...["org-move-a", "org-move-b", "org-move-c"].map((name, at) => ({
    name,
    password: `fixture-password-286${at}`,
    sections: [{ section: "account", read: true, write: true }]
  })),
  // The head of a company who reads one of its people's tabs, and that person, who never signs in.
  // The person whose agents an administrator reads and removes one of, who never signs in.
  {
    name: "person-agents-subject",
    password: "fixture-password-3371",
    sections: [{ section: "account", read: true, write: true }]
  },
  ...["person-tabs-head", "person-tabs-subject"].map((name, at) => ({
    name,
    password: `fixture-password-336${at + 4}`,
    sections: [{ section: "account", read: true, write: true }]
  })),
  // The members of the company, read by a member who reads their account section.
  {
    name: "people-reader",
    password: "fixture-password-2801",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: false }
    ]
  },
  // The people whose presence the receiver's stand-in tells in a room nobody else stands in: one of the fixture's
  // company, one of it who turned their presence off, and one moved into a company of their own.
  ...["presence-here", "presence-hidden", "presence-other"].map((name, at) => ({
    name,
    password: `fixture-password-329${at}`,
    sections: [{ section: "account", read: true, write: true }]
  })),
  // The person an app is turned off for by their organisation, and the head of their company who turns it off.
  ...["app-member", "app-head"].map((name, at) => ({
    name,
    password: `fixture-password-390${at + 2}`,
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  })),
  // A head of a unit, who gives its people only the sections they hold, and a person of that unit, on the organisation
  // screen's secrets and permissions tabs.
  {
    name: "tree-head",
    password: "fixture-password-4612",
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true },
      { section: "research", read: true, write: false }
    ]
  },
  {
    name: "tree-member",
    password: "fixture-password-4613",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The head of a unit and a person under it, for the agent tabs' reach at the nodes of one organisation
  // (tests/browser/organization-agent-reaches.test.ts): the head reads the supervisors, the repositories and the
  // models of its unit and the units under it, and adds a repository there; the person reads supervisors alone, of
  // their own; no head grant and no part of a company stands for either until a test gives one.
  {
    name: "reach-head",
    password: "fixture-password-4620",
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true },
      { section: "supervisors", read: true, write: false },
      { section: "repositories", read: true, write: true },
      { section: "models", read: true, write: false }
    ]
  },
  {
    name: "reach-person",
    password: "fixture-password-4621",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true },
      { section: "supervisors", read: true, write: false }
    ]
  },
  // The head of a team who edits the units under it once the head above allowed it, and a person standing in a unit
  // under that team, which the head is refused deleting (tests/browser/organization-unit-editor.test.ts).
  {
    name: "editor-head",
    password: "fixture-password-4622",
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true }
    ]
  },
  {
    name: "editor-member",
    password: "fixture-password-4623",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The heads the administrator names on the companies the organisation files make for their run, who keep each
  // company's settings, so the administrator heads no unit of another company the file made
  // (docs/accounts.md, 「Who names a unit's heads」).
  {
    name: "group-head",
    password: "fixture-password-3906",
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true },
      { section: "supervisors", read: true, write: true },
      { section: "repositories", read: true, write: true }
    ]
  },
  {
    name: "axis-head",
    password: "fixture-password-4123",
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true },
      { section: "supervisors", read: true, write: true }
    ]
  },
  {
    name: "agents-head",
    password: "fixture-password-3907",
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true },
      { section: "supervisors", read: true, write: true },
      { section: "models", read: true, write: true }
    ]
  },
  // The person an app is offered to, recalled from and switched for themselves on the organisation screen's apps tab.
  {
    name: "apps-reader",
    password: "fixture-password-3912",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The person whose own agents and supply stand at their own node on the organisation screen, reached through the settings' doors.
  {
    name: "axis-reader",
    password: "fixture-password-4122",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // A member with no account section, who borrows the editors on a unit's screen (tests/browser/lent-editors.test.ts).
  {
    name: "lent-editors",
    password: "fixture-password-5358",
    sections: [{ section: "rooms", read: true, write: false }]
  },
  // The research screen opened to a member, research the first section they read.
  {
    name: "research-reader",
    password: "fixture-password-2880",
    sections: [
      { section: "research", read: true, write: false },
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: false }
    ]
  },
  // Each of the console's own screens opened to a member who reads its section.
  {
    name: "section-reader",
    password: "fixture-password-2881",
    sections: [
      { section: "siren", read: true, write: false },
      { section: "db", read: true, write: false },
      { section: "documents", read: true, write: false },
      { section: "supervisors", read: true, write: false },
      { section: "research", read: true, write: false },
      { section: "monitor", read: true, write: false },
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: false }
    ]
  },
  // The account security files' members, each with a verified email: one who forgets their password, one who sets up a
  // second factor and one whose password the administrator resets, at each width (tests/browser/account-security.test.ts).
  ...SECURITY_MEMBERS.map(([name, password]) => ({
    name,
    password,
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true }
    ]
  }))
];

// The owner's room, which the receiver's stand-in names as theirs and lists, and a room an account meets two behind.
const OWNER_CHAT = 42;
// The sender the receiver's stand-in names as each signed-in person's own record identity.
const OWNER_SENDER = 1;
const UNREAD_CHAT = UNREAD_ROOM;
// A room the console made on the record road, its words standing under no chat service: the owner's under their own
// sender, the chat agent's under no number at all.
const RECORD_CHAT = -9_000_000_000_099;
// A room whose messages carry what a messenger sends besides words: an album of three tall pictures, an animated
// sticker, an animation, reactions of several people with their pictures, two videos, and three kept files that stand
// as file lines: a document under a caption, a sound in a form no browser plays, and a document that could not be
// received; then a lone square picture under a caption of several lines from person-b, and one from the account that reads
// the room.
const MEDIA_CHAT = 44;
// A room of stickers and emoticons from two chat services, each standing as the picture alone (docs/web.md, the room screen's
// wordless messages): a still sticker and a video sticker kept as files, a moving emoticon kept as the message's picture whose
// file plays it once, a GIF sticker kept as a file that plays once, the same emoticon sent with words, an animated
// sticker's scene, the emoticon sent with a word by the account that reads the room, so it stands on the right, and an
// APNG sticker kept as a file that plays once.
const STICKER_CHAT = 45;
// A room of messages that are one picture and nothing else, each standing alone, and pictures that keep their bubbles
// beside them (docs/web.md, the room screen's wordless messages; LONE_PICTURES).
const LONE_CHAT = 46;
// A room of two shared places (docs/web.md, the room screen's place card): another person's live location and a venue
// the account that reads the room shared, each with the line the archive writes for it.
const PLACE_CHAT = 48;
// A room a chat service numbered and listed, which the owner speaks in but never added, allowed or gave an agent: the
// console leaves it out of the room list until it is added from the room add dialog, and once its registration is removed
// it is a room never added again, so a file adding and removing it runs again on the same console. Whether it is added
// is what the receiver's stand-in last did with it.
const NUMBERED_CHAT = -9_002_000_000_001;
const numbered: { added: boolean } = { added: false };
// A room the chat service's account is in that was never added and stands on no list, for a reader's choice of
// whether such rooms are kept; and the choices the stand-in keeps, each person's own on a chat service, by the
// service and the account, and a room's own (the receiver's docs/receiver.md, 「Keeping a room never added」).
const QUIET_CHAT = -9_002_000_000_009;
const serviceKeeping = new Map<string, boolean>();
const roomKeeping = new Map<number, boolean>();
// Two rooms of more than two pages, read back to their oldest line: one a chat service numbers past 2^53, a thousand
// apart as such a service spaces its numbers, on that service, which reads a room's past back, and on a second, which
// reads nothing back; and one numbered from 1 on the second alone. Each answers a page by the place its cursor stands in the line, as the receiver does,
// so a cursor naming no line it holds reads nothing.
const PAST_CHAT = -9_002_000_000_002;
const PAST_LINE = Array.from({ length: 75 }, (_, at) => String(3_973_000_000_000_000_177n + BigInt(at) * 1_000n));
const PAGED_CHAT = -9_002_000_000_003;
// The largest file the second chat service declares it takes, a million bytes.
const CHAT_B_FILE_BYTES = 1_000_000;
const PAGED_LINE = Array.from({ length: 70 }, (_, at) => String(at + 1));
// Whose private room each room is, as the receiver keeps it (its `docs/api.md`, 「Rooms」): another account's private room
// with its own BMO, which the fixture administrator reads and changes nothing of, and the owner's private chat, sealed
// where the console is stood up with `BROWSER_CONSOLE_SEALED_OWNER=1`, as it stands while his sender is linked to no
// account. Every other room is no one's. A write naming an account it is not that account's, or any account in a sealed
// room, is refused 403 `private-room`, as the receiver refuses it.
const PRIVATE_CHAT = -9_003_000_000_001;
const PRIVATE_ACCOUNT = 9_003_001;
// The private room of the fixture account `room-overlay` itself, with its own BMO: on the record alone, and the
// reader's own (tests/browser/room-overlay.test.ts). Its account's number stands only once the users are made.
const OVERLAY_CHAT = -9_003_000_000_002;
let overlayAccount: number | null = null;
// The account that leads the record room, so the room information's picture setting stands for it.
let roomInfoAccount: number | null = null;
// The account that leads the pictures room, so the room menus offer it what a room's leader may do (tests/browser/session-acts.test.ts).
let sessionAccount: number | null = null;
// The account that reads the room of shared places, by its membership.
let placesAccount: number | null = null;
// The account of the sidebar rooms test: it reads the unread room, and the numbered room while that room is added.
let sidebarAccount: number | null = null;
// A room only the presence fixture's people stand in, whose presence the receiver's stand-in tells as its stream opens:
// each of the three online, written once their accounts stand. No fixture account shares the room with them.
const PRESENCE_CHAT = -9_004_000_000_001;
// A person's own BMO's private room, titled on the receiver by the person, its BMO labelled with the person's name and
// its profile naming it `Dear`; the person's account is known once the accounts stand.
const OWN_BMO_CHAT = -9_006_000_000_001;
const OWN_BMO = "agent-room-bmo";
const OWN_BMO_PERSON = "agent-room-person";
let ownBmoAccount: number | null = null;
// The nodes each account reaches, as the agency's `GET /person-nodes` answers them across every account (its
// docs/api.md): the messengers section's readers' records, written once the accounts stand.
const personNodes: { ownerAccount: string; node: string; own: boolean; coOwned: boolean; default: boolean; setAt: number; linked: boolean }[] = [];
// The account whose own node the agency's stand-in supplies no agent on, so its table stands empty.
const OWN_NONE_PERSON = "own-agents-none";
let ownNoneAccount: string | null = null;

// The account service's address and the platform administrator, kept once the harness stands, so the agency's
// stand-in can read a unit's subtree as the agency does when a scoped list is asked below a unit; and the person
// whose own BMO one of the agent lists' scoped reads answers at their node.
let accountService = "";
let adminUser: number | null = null;
// The fixture accounts that administer, by their users, and the member who holds a Claude login of their own: the
// agency answers a person their own logins alone (its `docs/api.md`, 「accounts」), and an administrator the platform's.
const adminUsers = new Set<string>();
let usageMember: string | null = null;
let reachPerson: number | null = null;
// The person the person-agents file reads, who never signs in and holds supervisors: one the deployment seeded, and
// one the administrator removes at each width the file reads (tests/browser/person-agents.test.ts).
let agentsSubject: number | null = null;
const AGENTS_SUBJECT_SUPERVISORS = [
  { name: "subject-seeded", label: "Subject Seeded", seeded: true },
  { name: "subject-spare-1280", label: "Subject Spare 1280", seeded: false },
  { name: "subject-spare-360", label: "Subject Spare 360", seeded: false }
] as const;
const supervisorsGone = new Set<string>();

function subjectSupervisors(): Record<string, unknown>[] {
  if (agentsSubject === null) return [];

  return AGENTS_SUBJECT_SUPERVISORS.filter((one) => !supervisorsGone.has(one.name)).map((one) => supervisor(one.name, one.label, { ownerAccount: agentsSubject, seeded: one.seeded }));
}
const PRESENCE_PEOPLE = ["presence-here", "presence-hidden", "presence-other"] as const;
const presence = { frames: "" };
// Every fixture room stands under a number of its own: the receiver's stand-in answers a room's reads by its number, so
// two rooms on one number would hand one of them the other's line. The harness refuses to stand where two share one.
// The number a member's own item stands under: past every item the console's board reads, the account added to it.
const OWN_ITEM_BASE = 900_000;

// A member's own item as bmo-job holds it, labelled with the account whose supervisor filed it.
function ownItem(account: number): Record<string, unknown> {
  return {
    id: OWN_ITEM_BASE + account,
    title: `Own item of ${account}`,
    brief: "A member's own item.",
    goal: null,
    background: null,
    conversation: [],
    state: "open",
    queueName: "todo",
    position: 1,
    priority: 0,
    assigneeName: null,
    requesterName: null,
    scope: null,
    labels: { account: String(account) },
    approvals: [{ kind: "approval", callerName: "chat", at: Date.now() }],
    mergedInto: null,
    leaseId: null,
    hold: null,
    noticesOff: null,
    raisedBy: null,
    rejections: 0,
    createdAt: Date.now(),
    changedAt: Date.now(),
    endedAt: null
  };
}

// Where an item stands, answered by the agency's one route and read by the console's server for the board's rows
// and the item's page (docs/web.md, the TODO panel's section). These few items and answers stand only while the
// environment names a mode file (BMO_STATE_WORD_MODE_FILE, tests/browser/todo-state-word.test.ts): with it absent
// the job stand-in boards nothing and the agency serves no such route, as every other test knows it. With it set,
// the file holds one word — `answered`, `refused` or `late` — read again at every call, and the agency answers the
// board's question that way: `answered` answers every item it has a row for (and none for the one item left
// answerless, which the console wears as unread), `refused` answers the call 503, and `late` answers after a wait
// long enough for the rows to have drawn without it.
const STATE_WORD_BASE = 460_100;
const MODE_FILE = process.env.BMO_STATE_WORD_MODE_FILE ?? null;

function stateWordMode(): string {
  return MODE_FILE === null ? "off" : readFileSync(MODE_FILE, "utf8").trim() || "answered";
}

const STATE_WORD_AT = Date.now();

// One board fixture as bmo-job holds it. Its state is the queue's own; where it stands comes from the agency alone.
function stateWordItem(suffix: number, state: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: STATE_WORD_BASE + suffix,
    title: `State word ${suffix}`,
    brief: "A board row read with the agency's one answer.",
    goal: null,
    background: null,
    conversation: [],
    state,
    queueName: "todo",
    position: 1,
    priority: 0,
    assigneeName: "agent-a",
    requesterName: null,
    scope: null,
    labels: {},
    approvals: [],
    mergedInto: null,
    leaseId: state === "leased" ? 9_100 + suffix : null,
    hold: null,
    noticesOff: null,
    raisedBy: null,
    rejections: 0,
    createdAt: STATE_WORD_AT - 7_200_000,
    changedAt: STATE_WORD_AT,
    endedAt: null,
    ...over
  };
}

const STATE_WORD_ITEMS = [
  // A close merged its commit and the change waits for its repository's batch.
  stateWordItem(101, "leased"),
  // Set aside by a hand, and its place says nothing but the hold.
  stateWordItem(102, "held"),
  // Set aside by its job only until its close's commit goes live.
  stateWordItem(103, "held"),
  // A job at work on its plan's second stage, its live stage standing at three.
  stateWordItem(104, "leased"),
  // An item the agency has no row for: the console must say what it can of it all the same.
  stateWordItem(108, "leased")
];

const PLACE_BASE = {
  job: null, stage: null, stages: null, liveStage: null, reviewWaits: null,
  repository: null, commit: null, waitingCommits: [], wait: null, waitReason: null, jobWaiting: null, jobStalled: null, jobLooping: null, heldBy: null, at: null
};

const STATE_WORD_PLACES: Record<number, Record<string, unknown>> = {
  [STATE_WORD_BASE + 101]: {
    item: STATE_WORD_BASE + 101, state: "awaiting-deploy", ...PLACE_BASE,
    repository: "repo-a", commit: "0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f",
    waitingCommits: [{ repository: "repo-a", commit: "0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f" }]
  },
  [STATE_WORD_BASE + 102]: { item: STATE_WORD_BASE + 102, state: "held", ...PLACE_BASE, heldBy: "chat" },
  [STATE_WORD_BASE + 103]: {
    item: STATE_WORD_BASE + 103, state: "awaiting-deploy", ...PLACE_BASE,
    repository: "repo-a", commit: "1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e",
    waitingCommits: [{ repository: "repo-a", commit: "1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e" }]
  },
  [STATE_WORD_BASE + 104]: {
    item: STATE_WORD_BASE + 104, state: "reviewing", ...PLACE_BASE,
    job: 900_104, stage: 2, stages: 3, liveStage: 3, reviewWaits: "close"
  }
  // Item 108 keeps no row on purpose: the agency answering none for an item is one of the readings here.
};

const FIXTURE_ROOMS: Record<string, number> = { OWNER_CHAT, UNREAD_CHAT, RECORD_CHAT, MEDIA_CHAT, STICKER_CHAT, LONE_CHAT, PLACE_CHAT, NUMBERED_CHAT, PAST_CHAT, PAGED_CHAT, PRIVATE_CHAT, OVERLAY_CHAT, PRESENCE_CHAT, HIGH_ROOM, SYSTEM_ROOM, INVITE_ROOM, OWN_BMO_CHAT };
const sharedRooms = Object.entries(FIXTURE_ROOMS).filter(([, id], at, all) => all.findIndex(([, other]) => other === id) !== at);

if (sharedRooms.length > 0) {
  throw new Error(`fixture rooms share a number: ${sharedRooms.map(([name, id]) => `${name} on ${id}`).join(", ")}`);
}
// The person whose activity a person's tabs show (docs/web.md, 「System and organisation」, the people tab): one room they read, the
// last scout seat filed under their account, and one run and one session of that seat, written once their account
// stands. No other account reads the room by membership, and the seat's other agents keep their rows as they were.
const ACTIVITY_PERSON = "person-tabs-subject";
const ACTIVITY_AGENT = "scout-12";
const activity = { account: 0 };

// The Claude accounts the agency holds, with what each has left (docs/web.md, 「System and organisation」, the providers tab):
// two accounts on, one with a weekly window nearly spent and one with both windows, a third off, and a fourth whose CLI
// was never signed in on the agency's machine; the provider list
// beside them keeps a road with a balance and a request allowance. A fifth belongs to the activity person,
// the rest to the platform.
function usageFallback(): Record<string, unknown> {
  const now = Math.floor(LINE_AT / 1000);
  const account = (id: string, name: string, place: number, over: Record<string, unknown> = {}) => ({
    id, name, place, enabled: true, credentialKind: "directory", credentialPath: `/srv/claude/${id}`, login: "standing", loginEndsAt: null,
    restUntil: null, ...over
  });

  return {
    active: { provider: "claude-code", account: "acct-b", accountName: "claude-02", accounts: 2, session: null, week: null, balance: null },
    routes: [{ name: "claude-code", label: "Claude Code" }],
    accounts: [
      account("acct-a", "claude-01", 1, { restUntil: now + 2 * 86_400 }),
      account("acct-b", "claude-02", 2),
      account("acct-c", "claude-03", 3, { enabled: false }),
      account("acct-d", "claude-04", 4, { login: "none" }),
      account("acct-e", "claude-05", 5, { userId: activity.account })
    ]
  };
}

// The model gateway's members (the agency's `docs/api.md`, 「providers, models and model files」): the DeepSeek road's
// two, both the activity person's, so the road is theirs alone, and the registered road's one, the platform's.
function gatewayMembers(): Record<string, unknown> {
  const member = (name: string, road: string, provider: string, account: number | null) => ({ name, road, label: name, provider, account });

  return {
    items: [
      member("deepseek-pro", "deepseek", "deepseek", activity.account),
      member("deepseek-flash", "deepseek", "deepseek", activity.account),
      member("model-a", "registered", "openai", null)
    ]
  };
}

// Whether an agency call is a person's own logins alone: a person's who does not administer, or anyone's read asked
// `owned`, which holds what the relations say they own and nothing the administrator sees besides.
function personAsking(request: Request): string | null {
  const asker = request.headers.get("owner-key");
  const owned = new URL(request.url).searchParams.get("owned") === "true";

  return asker !== null && (owned || !adminUsers.has(asker)) ? asker : null;
}

// A person's own Claude logins as the agency answers them, under the names it gives a person's: their account in front
// and their own number after (the agency's docs/supply.md), one of them addressed by an id its name does not repeat, as
// a login the agency named before it named a person's so. The usage member holds two, and anyone else none.
function ownLogins(person: string): { id: string; name: string; session: number; week: number }[] {
  return person === usageMember
    ? [
        { id: `u${person}-claude-01`, name: `u${person}-claude-01`, session: 0.4, week: 0.7 },
        { id: "claude-09", name: `u${person}-claude-02`, session: 0.1, week: 0.2 }
      ]
    : [];
}

function usageAccounts(person: string | null = null): Record<string, unknown> {
  const now = Math.floor(LINE_AT / 1000);
  const window = (name: string, utilization: number, resetsIn: number) => ({ name, utilization, resetsAt: now + resetsIn, seenAt: now, durationMinutes: null, limitName: null });

  if (person !== null) {
    return {
      items: ownLogins(person).map((one) => ({ id: one.id, provider: "claude-code", userId: Number(person), session: window("five_hour", one.session, 3_600), week: window("seven_day", one.week, 3 * 86_400) })),
      more: false
    };
  }

  return {
    items: [
      { id: "acct-a", provider: "claude-code", session: null, week: window("seven_day", 0.97, 2 * 86_400 + 3_600) },
      { id: "acct-b", provider: "claude-code", session: window("five_hour", 0.25, 2 * 3_600), week: window("seven_day", 0.16, 6 * 86_400) },
      { id: "acct-c", provider: "claude-code", session: null, week: window("seven_day", 0.5, 86_400) },
      { id: "acct-e", provider: "claude-code", userId: activity.account, session: window("five_hour", 0.7, 3_600), week: window("seven_day", 0.45, 4 * 86_400) }
    ],
    more: false
  };
}
const SEALED_OWNER = process.env.BROWSER_CONSOLE_SEALED_OWNER === "1";

// The activity person's run, ended an hour after it began, and its seat's session in the room they read.
function activityRun(): Record<string, unknown> {
  return { id: 9_005_001, name: "scheduled-check", agentName: ACTIVITY_AGENT, startedAt: LINE_AT - 3_600_000, endedAt: LINE_AT - 3_540_000, roomId: UNREAD_CHAT, state: "closed", outcome: "ok" };
}

function activitySession(): Record<string, unknown> {
  return { id: "session-activity", agentName: ACTIVITY_AGENT, scope: "room", roomId: UNREAD_CHAT, provider: "claude-code", model: "claude-sonnet-5", context: { carried: 12_000, window: 200_000 } };
}

function privacyOf(chat: number): { privateOf: number | null; sealed: boolean } {
  if (chat === OVERLAY_CHAT) return { privateOf: overlayAccount, sealed: false };

  return { privateOf: chat === PRIVATE_CHAT ? PRIVATE_ACCOUNT : chat === OWN_BMO_CHAT ? ownBmoAccount : null, sealed: chat === OWNER_CHAT && SEALED_OWNER };
}

// The rooms each supervisor answers, in the receiver's order, each answered alone for the people of its own room:
// the rooms that name no supervisor stand under the default answerer, and every private room under the BMO of the
// account it is whose. One branch of the receiver's stand-in reads this for any supervisor asked.
const ANSWERED_ROOMS: Record<string, { id: number; title: string | null }[]> = {
  "agent-a": [{ id: OWNER_CHAT, title: null }, { id: UNREAD_CHAT, title: "unread-room" }],
  "overlay-bmo": [{ id: OVERLAY_CHAT, title: null }],
  "private-bmo": [{ id: PRIVATE_CHAT, title: null }]
};

// The rooms a write to the receiver changes, and the account it names in its query, its body or the relay's
// `Owner-Key`; null where it changes no room.
async function writeOf(path: string, request: Request): Promise<{ rooms: number[]; account: number | null } | null> {
  if (request.method === "GET" || request.method === "HEAD") return null;

  const url = new URL(request.url);
  const body = (request.headers.get("content-type") ?? "").includes("application/json") ? ((await request.clone().json().catch(() => null)) as Record<string, unknown> | null) : null;
  const named = [url.searchParams.get("account"), body?.account, request.headers.get("owner-key")].map((one) => Number(one ?? NaN)).find(Number.isSafeInteger) ?? null;
  const room = /^\/(?:rooms|pinned-rooms|avatars\/room)\/(-?\d+)/.exec(path)?.[1] ?? (path === "/pinned-rooms" ? body?.room : null);
  const rooms = [room, path.endsWith("/forwards") ? body?.to : null].map(Number).filter(Number.isSafeInteger);

  return rooms.length === 0 ? null : { rooms, account: named };
}

// The receiver's refusal of a write in another account's private room or a sealed one, or null where it stands.
async function privateRefusal(path: string, request: Request): Promise<Response | null> {
  const write = await writeOf(path, request);

  if (write === null || write.account === null) return null;

  for (const room of write.rooms) {
    const { privateOf, sealed } = privacyOf(room);

    if (sealed || (privateOf !== null && privateOf !== write.account)) {
      return Response.json({ code: "private-room", error: "another account's private room", room, account: write.account ?? 0 }, { status: 403 });
    }
  }

  return null;
}
// What an account said into the KakaoTalk-sized room (tests/support/high-room.ts), each with the name it is shown by
// and the message it answers, and the reaction each of the room's messages carries, kept for as long as the console
// stands. A reaction stands as the room's other person's, so a press always sets it and a run of a file again finds
// the same.
const high: { said: { id: string; name: string; text: string; replyTo: string | null }[]; reactions: Map<string, string> } = { said: [], reactions: new Map() };
// The sender the receiver's stand-in files an account's words in that room under, a number no other fixture sender
// stands under.
const HIGH_SPEAKER = 9;
// A tall picture, as a phone's screenshot stands: drawn as an SVG of that size.
const TALL = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="591" height="1280"><rect width="591" height="1280" fill="#3a6"/></svg>');
// A square picture, as a profile picture or a drawing stands, larger than a bubble may be.
const SQUARE = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#36a"/></svg>');
// The lone pictures of the media room, each square.
const SQUARE_PICTURES = [16, 17];
// The sender linked to the account the media room's file signs in with, so the picture it sent stands on the right.
const PICTURES_SENDER = 9;
// What bmo-explorer's link preview answers for the pages the media room's link messages lead to, by the path of the
// address on the receiver's stand-in (docs/web.md, the link previews rule): one page declaring its title, description,
// site and picture for sharing, and one declaring its title and description alone.
const LINK_PREVIEWS: Record<string, (origin: string) => Record<string, string | null>> = {
  "/link-page": (origin) => ({
    title: "A page worth reading", description: "What the page says of itself, in a sentence or two.", siteName: "Example Site", image: `${origin}/link-page/picture.png`
  }),
  "/link-page/plain": () => ({ title: "Plain page title", description: "The page's meta description.", siteName: null, image: null })
};
// The picture the first page names, as bmo-explorer's picture entry answers it cut to a card's square: a JPEG of that
// square.
const LINK_PICTURE = await sharp({ create: { width: 240, height: 240, channels: 3, background: "#3366aa" } }).jpeg().toBuffer();
// An animated sticker: a one-second Lottie scene of one square turning at an even pace, gzipped as Telegram keeps it.
const STICKER = Bun.gzipSync(new TextEncoder().encode(JSON.stringify({
  v: "5.5.2", fr: 30, ip: 0, op: 30, w: 512, h: 512, layers: [{
    ty: 4, ind: 1, ip: 0, op: 30, st: 0, ks: { o: { a: 0, k: 100 }, r: { a: 1, k: [{ t: 0, s: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: 30, s: [360] }] }, p: { a: 0, k: [256, 256] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] } },
    shapes: [{ ty: "rc", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [200, 200] }, r: { a: 0, k: 0 } }, { ty: "fl", c: { a: 0, k: [0.2, 0.6, 0.9, 1] }, o: { a: 0, k: 100 } }]
  }]
})));
// Two videos a person sent: a wide one and a tall one, each three seconds of a moving test picture as WebM, which the
// test browser plays, and the shape the chat service described each in, as a phone's recording states it.
const VIDEOS: Record<number, { name: string; bytes: Uint8Array<ArrayBuffer>; shape: { width: number; height: number } }> = {
  11: { name: "clip-wide.webm", bytes: new Uint8Array(await Bun.file(new URL("./room-video-wide.webm", import.meta.url)).arrayBuffer()), shape: { width: 1280, height: 720 } },
  12: { name: "clip-tall.webm", bytes: new Uint8Array(await Bun.file(new URL("./room-video-tall.webm", import.meta.url)).arrayBuffer()), shape: { width: 720, height: 1280 } }
};
// The sticker room's sticker files, by message, and the emoticon two of its messages keep as their picture.
const fixture = async (name: string): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await Bun.file(new URL(`./${name}`, import.meta.url)).arrayBuffer());
const STICKER_FILES: Record<number, { name: string; type: string; bytes: Uint8Array<ArrayBuffer> }> = {
  1: { name: "sticker-still.webp", type: "image/webp", bytes: await fixture("room-sticker-still.webp") },
  2: { name: "sticker-video.webm", type: "video/webm", bytes: await fixture("room-sticker.webm") },
  4: { name: "sticker-once.gif", type: "image/gif", bytes: await fixture("room-sticker-once.gif") },
  6: { name: "sticker-scene.tgs", type: "application/x-tgsticker", bytes: STICKER },
  8: { name: "sticker-once.png", type: "image/png", bytes: await fixture("room-sticker-once.png") }
};
const EMOTICON = await fixture("room-emoticon-once.webp");
// The sticker room's message whose sticker the chat service is still gathering: it stands under its mark, with no
// file yet, and its metadata names the emoji it was sent for.
const GATHERING_STICKER = 9;
const GATHERING_EMOJI = "\u{1F4AD}";
// The sender linked to the account the sticker room's file signs in with.
const STICKERS_SENDER = 10;
// The sender of the account that works a room's record from the room menus, who has said something in the pictures
// room (tests/browser/session-acts.test.ts).
const SESSION_SENDER = 31;
// The lone picture room's messages, by message: an emoticon a chat service handed over as a plain square picture with
// no words, a photo under its mark alone, a GIF under its mark with the shape the chat service said, a photo with no
// words from the account that reads the room, so it stands on the right, a photo with a caption, a photo with no words
// answering another message, and words from the reader; then lines a chat client handed over with its own label for what
// they carried as their whole words, as the record keeps them: a photo under the picture label, one under the count of
// pictures, one under the lower-case English label, a video under the video label and a file under its own name, and a
// photo whose words hold the picture label among more. Each picture is an SVG of its size, and the GIF and the video are
// a short WebM clip.
const svgPicture = (width: number, height: number, fill: string): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${fill}"/></svg>`);
const LONE_PICTURES: Record<number, { text: string; picture?: Uint8Array<ArrayBuffer>; animation?: { width: number; height: number }; filed?: { kind: "video" | "document"; name: string }; senderId?: number; replyTo?: number }> = {
  9: { text: "", picture: svgPicture(360, 360, "#e94") },
  10: { text: "[Photo]", picture: svgPicture(1280, 960, "#49e") },
  11: { text: "[GIF 0:01]", animation: { width: 800, height: 600 } },
  12: { text: "", picture: svgPicture(600, 1280, "#4a6"), senderId: STICKERS_SENDER },
  13: { text: "[Photo] a caption under the photo", picture: svgPicture(1280, 960, "#a4e") },
  14: { text: "[Photo]", picture: svgPicture(1280, 960, "#e4a"), replyTo: 10 },
  15: { text: "ok", senderId: STICKERS_SENDER },
  16: { text: LABELS.picture, picture: svgPicture(960, 1280, "#6ae") },
  17: { text: LABELS.pictures, picture: svgPicture(1280, 960, "#ea6") },
  18: { text: "photo", picture: svgPicture(1280, 960, "#a6e") },
  19: { text: LABELS.video, filed: { kind: "video", name: "1-0.webm" } },
  20: { text: "20261118_071900.mp4", filed: { kind: "document", name: "20261118_071900.mp4" } },
  21: { text: `${LABELS.picture} from the trip`, picture: svgPicture(1280, 960, "#6ea") }
};
const EMOTICON_MESSAGES = [3, 5, 7];
// The kept files that stand as file lines, by message, as the receiver lists each.
const FILE_LINES: Record<number, { kind: string; name: string; size: number; type: string; kept: boolean }> = {
  13: { kind: "document", name: "meeting-notes-and-follow-up-actions.pdf", size: 1_258_291, type: "application/pdf", kept: true },
  14: { kind: "audio", name: "memo.amr", size: 20_480, type: "audio/amr", kept: true },
  15: { kind: "document", name: "report.zip", size: 0, type: "application/zip", kept: false }
};
// The person number the chat agent's own words stand under in the owner's room, whose picture is its face.
const AGENT_FACE = 501;
// A picture's bytes: one grey pixel.
const PIXEL = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
// When that room's line was said, fixed for the harness's life so a mark on it stays where it was made.
const LINE_AT = Date.now();
// The base path the console is served under; the tests read theirs off the address they are given.
const BASE = "/console/";

// A message's formatting entities as the chat service hands them: each phrase located by its offset into the
// words in UTF-16 code units, in the order given, with whatever else the entity type carries.
function formatEntities(words: string, placed: readonly [phrase: string, type: string, extra?: Record<string, unknown>][]): Record<string, unknown>[] {
  let from = 0;

  return placed.map(([phrase, type, extra]) => {
    const offset = words.indexOf(phrase, from);

    if (offset < 0) throw new Error(`browser-console: ${JSON.stringify(phrase)} not found in ${JSON.stringify(words)} from ${from}`);

    from = offset + phrase.length;

    return { type, offset, length: phrase.length, ...extra };
  });
}

const SCRATCH_PREFIX = "bmo-web-browser-console-";
// How long a scratch folder that names no console is left before a sweep takes it: past any console's run.
const UNNAMED_SCRATCH_MS = 24 * 3_600_000;

// Every other console's scratch folder whose console is gone taken away, however that console ended: one naming a
// process that no longer runs here, and one naming none that last changed past a day ago (docs/checks.md, 「Running
// the console-driven browser files」). A folder it cannot take is named on the error stream and left.
function sweepScratchFolders(own: string): void {
  for (const name of readdirSync(tmpdir())) {
    const folder = join(tmpdir(), name);

    if (!name.startsWith(SCRATCH_PREFIX) || folder === own) continue;

    try {
      const named = readFileSync(join(folder, "console.pid"), "utf8").trim();
      const gone = /^\d+$/.test(named)
        ? !existsSync(`/proc/${named}`)
        : Date.now() - statSync(folder).mtimeMs > UNNAMED_SCRATCH_MS;

      if (gone) rmSync(folder, { recursive: true, force: true });
    } catch (error) {
      const unnamed = (error as NodeJS.ErrnoException).code === "ENOENT";

      try {
        if (unnamed && Date.now() - statSync(folder).mtimeMs > UNNAMED_SCRATCH_MS) rmSync(folder, { recursive: true, force: true });
      } catch (left) {
        console.error(`the scratch sweep leaves ${folder}: ${left}`);
      }
    }
  }
}

const scratch = mkdtempSync(join(tmpdir(), SCRATCH_PREFIX));

// The process this console runs as, kept in its scratch folder, so a later console takes the folder once this one is
// gone, however it ended.
writeFileSync(join(scratch, "console.pid"), `${process.pid}\n`);
sweepScratchFolders(scratch);
const servers: { stop: (force?: boolean) => void }[] = [];
// The stand-in bmo-mail's address, once it stands.
let mailAddress = "";
const database = `${BROWSER_CONSOLE_PREFIX}${process.pid}`;
const databaseUrl = addressOf(database);
// The database this harness makes for its own console and drops again, declared here: what the account model step
// may clear is limited to it (docs/checks.md, 「The account model on a scratch console」).
const consoleDatabase = new ScratchDatabase(databaseUrl);

// A port nothing listens on now, taken by listening once and letting go.
function freePort(): number {
  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response(null) });
  const port = probe.port;

  probe.stop(true);

  if (port === undefined) {
    throw new Error("no port was given to listen on");
  }

  return port;
}

// A process that ends before the harness stops leaves the console unable to answer, so the harness stops
// everything with a failure naming it, keeping the scratch folder whose logs say why.
const children = new WatchedChildren(({ name, code, signal }) => {
  console.error(`the ${name} process ended (${signal ?? `exit ${code}`}); its log is in ${join(scratch, `${name}.log`)}`);
  void stop(true, 1);
});

function start(command: string, args: string[], env: Record<string, string>, cwd: string, name: string): void {
  children.start({ command, args, env, cwd, name, log: join(scratch, `${name}.log`) });
}

async function run(command: string, args: string[], env: Record<string, string>, cwd: string): Promise<void> {
  const ran = Bun.spawn([command, ...args], { cwd, env: { ...process.env, ...env }, stdout: "pipe", stderr: "pipe" });

  if ((await ran.exited) !== 0) {
    throw new Error(`${command} ${args.join(" ")} ended ${ran.exitCode}: ${await new Response(ran.stderr).text()}`);
  }
}

// A login's cookie as a browser would hold it, taken from the console's own sign-in.
async function signIn(name: string, password: string, at: string): Promise<string> {
  const reply = await fetch(`${at}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, password })
  });

  if (!reply.ok) throw new Error(`${name} could not sign in: ${reply.status}`);

  return reply.headers.get("set-cookie")!.split(";")[0]!;
}

async function answering(what: string, address: string, seconds: number): Promise<void> {
  const end = Date.now() + seconds * 1000;

  while (Date.now() < end) {
    try {
      if ((await fetch(address)).ok) {
        return;
      }
    } catch {
      // Not listening yet.
    }

    await Bun.sleep(500);
  }

  throw new Error(`${what} did not answer at ${address} within ${seconds}s; its log is in ${scratch}`);
}

// An event stream that stays open, says what stands of the present where it is given, and nothing more.
function silentStream(present = ""): Response {
  return new Response(new ReadableStream({ start: (controller) => controller.enqueue(new TextEncoder().encode(`: open\n\n${present}`)) }), {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" }
  });
}

// One supervisor as the agency's supervisor resource serves it: the default answerer, whose sends its window makes, and
// a supervisor of the room scope, whose sends its settings' pieces make.
// The owner parameters of a scoped list read by the agency's stand-in (its `docs/api.md`, 「Who a caller acts for」,
// as the agency really reads them): one account, or one unit and — where the read asks for the subtree — every unit
// under it, taken from the account service in the platform administrator's name.
function ownerAsked(request: Request): { account: number | null; unit: number | null; subtree: boolean } {
  const said = new URL(request.url).searchParams;
  const whole = (value: string | null): number | null => (value !== null && /^[1-9][0-9]*$/.test(value) ? Number(value) : null);

  return { account: whole(said.get("ownerAccount")), unit: whole(said.get("unit")), subtree: said.get("unitSubtree") === "true" };
}

// The units a scoped list reaches, read as the reader the request names, as the agency reads them, the administrator
// standing in where it names none: a reader is answered the units below one only where they head it.
async function unitSpan(unit: number, subtree: boolean, request: Request): Promise<Set<number>> {
  const reader = request.headers.get("owner-key") ?? (adminUser === null ? null : String(adminUser));

  if (!subtree || accountService === "" || reader === null) return new Set([unit]);

  const listed = await fetch(`${accountService}/units/${unit}/subtree`, { headers: { authorization: `Bearer ${TOKEN}`, "owner-key": reader } }).catch(() => null);

  if (listed === null || !listed.ok) return new Set([unit]);

  const { units } = (await listed.json()) as { units: { id: number }[] };

  return new Set(units.map((one) => one.id));
}

function supervisor(name: string, label: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return onItsRoad({
    name, label, ownerAccount: null, aliases: null, icon: null, sessionScope: "room", promptShape: "pieces",
    brainFolder: `agents/${name}`, repository: "repo-a", provider: "claude-code", model: "claude-opus-5-5", effort: "high", thinking: null,
    answerTokens: null, warming: { "claude-code": true, deepseek: false }, foldRatio: 0.8, gates: null, voice: null, sampling: null, seeded: false,
    resetPoint: null, researchRoad: { kind: "agent" }, ...extra
  });
}

// A row's list as the agency answers it: the one road its own fields name, in use, or none.
function onItsRoad(row: Record<string, unknown>): Record<string, unknown> {
  const { provider, model, effort, thinking, answerTokens, advisor = null } = row;

  return { ...row, roads: provider === null ? [] : [{ provider, account: null, model, effort, thinking, answerTokens, advisor }], roadInUse: 0 };
}

// What the tests changed of a supervisor through the agency's `PATCH /supervisors/{name}`, laid over the row the
// stand-in serves, so a road changed on the screen is read back as changed.
const supervisorChanges = new Map<string, Record<string, unknown>>();

// The supervisors the stand-in holds: the default answerer, whose sends its window makes, and a supervisor of the room
// scope, whose sends its settings' pieces make, each with what the tests changed of it. They are the deployment's own,
// which the agency files under the administrator's account (its `docs/role-agents.md`, 「What an agent is」); every
// fixture login is a platform administrator, so each is filed under the administrator asking, the first fixture
// account where the read names none.
function heldSupervisor(name: string, request?: Request): Record<string, unknown> {
  const base = name === "agent-c"
    ? supervisor("agent-c", "Agent C", { foldRatio: 0.85, provider: "deepseek", model: "deepseek-v4-pro", effort: null })
    : supervisor(name, name === "agent-a" ? "Agent A" : name, { sessionScope: "agent", promptShape: "window" });

  return onItsRoad({ ...base, ownerAccount: administratorAsking(request), ...supervisorChanges.get(name) });
}

// The administrator a read is made for: the account its `Owner-Key` names, else the first fixture account.
function administratorAsking(request?: Request): number | null {
  const key = request?.headers.get("owner-key") ?? null;

  return key !== null && /^[1-9][0-9]*$/.test(key) ? Number(key) : adminUser;
}

// A repository or role agent the stand-in keeps under no account and no unit, as the agency files the deployment's
// own: under the administrator asking, the first fixture account where the read names none, since a row of neither is
// nobody's and no list names it (docs/web.md, 「Access」).
function filedUnderAdministrator(row: Record<string, unknown>, request: Request): Record<string, unknown> {
  const filed = (row.ownerAccount ?? null) !== null || (row.ownerUnit ?? null) !== null;

  return filed ? row : { ...row, ownerAccount: administratorAsking(request) };
}

// A supervisor's change as the agency takes it (its docs/api.md, 「supervisors」): a body naming an order, a quota share
// or a forced provider is refused, and a changed provider or model drops the effort, thinking, answer ceiling and
// advisor the body does not name.
async function changeSupervisor(name: string, request: Request): Promise<Response> {
  const body = (await request.json()) as Record<string, unknown>;
  const gone = ["order", "quotaShare", "active"].find((field) => field in body);

  if (gone !== undefined) return Response.json({ code: "unknown-field", field: gone, error: `The field ${gone} is not taken.` }, { status: 400 });

  const held = heldSupervisor(name, request);
  const roadMoved = ("provider" in body && body.provider !== held.provider) || ("model" in body && body.model !== held.model);
  const dropped = roadMoved ? { effort: null, thinking: null, answerTokens: null, advisor: null } : {};

  supervisorChanges.set(name, { ...supervisorChanges.get(name), ...dropped, ...body });

  return Response.json(heldSupervisor(name, request));
}

// A role's agents as the agency's role resource serves them: `count` seats of the role on one road, or on none where
// the road is null, the first `carrying` of them with a run let in.
function seats(role: string, count: number, road: [string, string, string | null] | null, carrying = 0): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, index) => ({
    name: `${role}-${String(index + 1).padStart(2, "0")}`, role, provider: road?.[0] ?? null, model: road?.[1] ?? null, effort: road?.[2] ?? null, thinking: null,
    answerTokens: null, enabled: true, position: index + 1, keepsCache: false, sessions: "keep", foldRatio: null, prompt: null, bundles: null, skills: null,
    followsSupervisor: road === null, carries: index < carrying
  }));
}

// One role as the agency's role resource serves it, with its agents and how many of its runs go and wait: two seats on
// one road where it names no agents of its own.
function role(name: string, label: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const agents = (extra.agents as Record<string, unknown>[] | undefined) ?? seats(name, 2, ["claude-code", "claude-sonnet-5", "medium"]);

  return {
    name, code: name, label, prompt: null, description: null, providerPrompts: {}, promptFollowsRelease: true, promptDiffersFromRelease: false, providerPromptsFollowing: [], providerPromptsDiffering: [], bundles: [{ name: "web.read", code: "web-read", label: "Web reading" }],
    line: "worker", maxConcurrent: agents.filter((one) => one.enabled === true).length, followsSupervisor: agents.length > 0 && agents.every((one) => one.provider === null),
    running: 0, waiting: 0, provider: agents.length === 0 ? null : "claude-code", waitingFor: null, ...extra, agents
  };
}

// One repository as the agency's repository resource serves it, with its checkouts and the job holding one.
function repository(name: string, label: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name, label, icon: null, ownerAccount: null, path: `/srv/checkouts/${name}`, nodeName: null, umbrella: false,
    prefixDocuments: [], preamble: null, rules: null, devCommand: null, pin: null, downgradeHeal: true, sampling: null,
    samplingSettings: [
      { name: "temperature", min: 0, max: 2 }, { name: "top_p", min: 0, max: 1, aboveMin: true }, { name: "top_k", min: 0, max: null, whole: true },
      { name: "preserve_thinking", switch: true }
    ],
    checkouts: [{ name, path: `/srv/checkouts/${name}`, nodeName: null, kind: "base", job: null }], ...extra
  };
}

// The repositories the agency keeps: one a job holds a checkout of, with a support checkout and a node checkout; one
// pinned; one standing on a node; and an umbrella, which takes no node checkouts. A repository added through the
// agency's route stands beside them, and a confirmed removal takes it away — the list is what the store holds, read
// again after each call (tests/browser/agents-repository-removal.test.ts).
const agencyRepositories = new Map<string, Record<string, unknown>>(
  [
    repository("repo-a", "Repository A", {
      prefixDocuments: ["docs/a.md"],
      checkouts: [
        { name: "repo-a", path: "/srv/checkouts/repo-a", nodeName: null, kind: "base", job: { jobId: 7, itemId: 12, role: "worker" } },
        { name: "repo-a-w2", path: "/srv/checkouts/repo-a-w2", nodeName: null, kind: "support", job: null },
        { name: "repo-a@node-a", path: "/srv/node-a/checkouts/repo-a-node-a", nodeName: "node-a", kind: "node", job: null }
      ]
    }),
    repository("repo-b", "Repository B", { pin: { provider: "registered", model: "model-a" }, downgradeHeal: false, sampling: { temperature: 0.6, preserve_thinking: true } }),
    repository("repo-c", "Repository C", { nodeName: "node-a" }),
    repository("repo-u", "Repository U", { umbrella: true })
  ].map((one) => [String(one.name), one] as const)
);

function heldRepositories(): Record<string, unknown>[] {
  return [...agencyRepositories.values()];
}

// The confirmations a removal's first call answered and no second call has used yet, by token, each standing for one
// repository and the checkouts the first call listed (the agency's `docs/repositories.md`, 「Removing a repository」).
const removalConfirmations = new Map<string, { repository: string; checkouts: unknown }>();

// One provider as the agency's provider resource serves it, with its switch, its lines and its quota.
function provider(name: string, label: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name, code: name, label, enabled: true, registered: false, coworker: true, gateway: false, ownersEngine: true, lines: ["chat", "worker", "search", "browse"],
    quota: { left: 0.6, window: "week", balance: null, resetsAt: null }, reason: null, reasonCode: null, foldRatioDefault: 0.85,
    takesAdvisor: false, advisorWords: [], builtIn: true, road: name, protocol: "openai", addresses: null, models: null, ...extra
  };
}

// The custom providers the agency's stand-in keeps, in the order they were added (the agency's docs/providers.md):
// each on the registry's road, its addresses and the models it lists its own, added, changed field by field and
// removed as the agency does; an address not ending with its protocol's path is refused under the addresses.
const customProviders = new Map<string, Record<string, unknown>>();

function customProvider(body: Record<string, unknown>, held: Record<string, unknown> | null): Record<string, unknown> {
  const listed = (keys: unknown) => (Array.isArray(keys) ? keys : []).map((key) => ({ key: String(key), label: `Model ${String(key)}`, model: String(key), contextTokens: 8_192, answerTokens: 4_096, thinking: false }));
  const name = String(held?.name ?? body.name);

  return {
    ...provider(name, String(body.label ?? held?.label ?? name), { registered: true, gateway: true, quota: null }),
    ...(held ?? {}),
    ...("label" in body && body.label !== null ? { label: body.label } : {}),
    builtIn: false,
    road: "registered",
    protocol: body.protocol ?? held?.protocol,
    keyFile: "keyFile" in body ? body.keyFile : (held?.keyFile ?? null),
    addresses: body.addresses ?? held?.addresses,
    models: "models" in body ? listed(body.models) : held?.models,
    enabled: body.enabled ?? held?.enabled ?? true
  };
}

function customRefusal(body: Record<string, unknown>): Response | null {
  const addresses = Array.isArray(body.addresses) ? (body.addresses as { url?: unknown }[]) : [];
  const path = body.protocol === "anthropic" ? "/v1/messages" : "/chat/completions";
  const at = addresses.findIndex((one) => !String(one.url ?? "").endsWith(path));

  return at === -1 ? null : Response.json({ code: "bad-request", error: "an address ends with its protocol's path", field: `addresses[${at}].url` }, { status: 400 });
}

// The windows of peak hours the agency's stand-in keeps, by provider (the agency's docs/peak-hours.md). Each one's
// occurrence is read on UTC's clock from a fixed Monday, so a test writes its windows in UTC.
const peakHours = new Map<string, Record<string, unknown>[]>();
let peakIds = 0;

function peakWindow(body: Record<string, unknown>, id: unknown): Record<string, unknown> {
  const monday = (clock: unknown) => Date.parse(`2030-01-07T${String(clock)}:00Z`) / 1000;
  const startsAt = monday(body.starts);
  const endsAt = monday(body.ends);

  return { ...body, id, startsAt, endsAt: endsAt > startsAt ? endsAt : endsAt + 86_400 };
}

// The credentials a road may name, as the agency answers them (its `docs/api.md`, 「The credentials a road may name」):
// for a person, a Claude login and two DeepSeek keys of their own, the second switched off, and a unit's DeepSeek key
// their supply order keeps them off, read for the caller or the person `account` names; with `unit`, that unit's one
// key, open.
const CREDENTIAL_UNIT = 4_101;

function credentialsAnswer(request: Request): Record<string, unknown> {
  const unit = Number(new URL(request.url).searchParams.get("unit") ?? "");
  const person = Number(new URL(request.url).searchParams.get("account") ?? "") || Number(request.headers.get("owner-key") ?? "") || null;
  const item = (reference: string, provider: string, kind: string, name: string | null, place: number, state: string, owner: Record<string, unknown>, closed: string | null = null) => ({
    reference, provider, kind, name, place, state, ownerAccount: null, ownerUnit: null, ...owner, closed
  });
  const ofUnit = { owner: "unit", ownerUnit: CREDENTIAL_UNIT };

  if (Number.isInteger(unit) && unit > 0) {
    return { holder: "unit", account: null, unit, units: [unit], order: null, items: [item("key:44", "deepseek", "key", null, 1, "open", { owner: "unit", ownerUnit: unit })] };
  }

  const own = { owner: "person", ownerAccount: person };

  return {
    holder: "person", account: person, unit: null, units: [CREDENTIAL_UNIT], order: ["personal"],
    items: [
      item("acct-cred-a", "claude-code", "directory", "claude-01", 1, "open", own),
      item("key:41", "deepseek", "key", null, 1, "open", own),
      item("key:42", "deepseek", "key", null, 2, "off", own),
      item("key:43", "deepseek", "key", null, 1, "open", ofUnit, "the road names key:43, whose source organisation the person's supply order does not hold")
    ]
  };
}

// The roads of the agent whose roads name credentials, kept as the agency keeps them: a road's credential changed one
// at a time, a reference the caller may not name on that road's provider refused as the agency refuses it.
const CREDENTIAL_AGENT = "keyed-01";
const credentialRoads = [
  { provider: "claude-code", account: null as string | null, model: "claude-opus-5-5", effort: "high", thinking: null, answerTokens: null, advisor: null },
  { provider: "deepseek", account: null as string | null, model: "deepseek-flash", effort: null, thinking: null, answerTokens: null, advisor: null }
];

const ROLES = [
  role("worker", "Worker", { running: 2, waiting: 1, agents: seats("worker", 3, ["claude-code", "claude-opus-5-5", "high"], 2) }),
  role(ASKED_RUN.role, "Seeker", { running: 1, agents: seats(ASKED_RUN.role, 2, null, 1) }),
  role("producer", "Producer", { agents: [] }),
  role("builder", "Builder", { agents: seats("builder", 8, ["claude-code", "claude-sonnet-5", "medium"]) }),
  role("scout", "Scout", { agents: seats("scout", 12, ["claude-code", "claude-sonnet-5", "medium"]).map((one) => ({ ...one, sessions: "fresh" })) }),
  role("voyager", "Voyager", { line: "search", bundles: [{ name: "web.sites", code: "web-sites", label: "Site tools" }], agents: seats("voyager", 4, ["claude-code", "claude-sonnet-5", "medium"]) })
];

// One model file as the agency's model resource serves it, and the catalogue as a whole.
function catalogueEntry(name: string, engine: string, registration: string): Record<string, unknown> {
  return {
    name, label: `Entry ${name}`, file: `${name}.gguf`, bytes: 1_000_000_000, sha256: "a".repeat(64),
    source: "https://example.invalid/model.gguf", engine, registration, nodes: ["node-a"], note: null,
    thinking: false, temperature: 0.7, topP: 0.9, presencePenalty: 0, maxTokens: 4_096, serving: false
  };
}

// The registered models and model files the agency's stand-in holds, so the two model sections of the
// agents screen render their lists and their changes as they would against the service.
const models = new Map<string, Record<string, unknown>>([
  ["model-a", { key: "registered::model-a", name: "model-a", provider: "registered", model: "model-a-7b", cardService: null, roleFiles: false, tier: null, healthy: true, lastAnsweredAt: null, usedBy: ["repository repo-b"] }],
  ["model-b", { key: "registered::model-b", name: "model-b", provider: "registered", model: "model-b-7b", cardService: "service-b", roleFiles: true, tier: null, healthy: false, lastAnsweredAt: null, usedBy: [] }]
]);
// The agency's own settings, so the providers tab reads and changes the secrets its tools read, the deploy queue's
// flush minutes and the queue notices' spans and sizes; a secret whose name starts with `refused-` is refused as the
// agency refuses a name, and a figure that is no positive whole number or one below its least as it refuses them, each
// naming the field it was asked for. A figure set to null reads as its default.
const POLICY_FLUSH_MINUTES = 60;
const FIGURE_SETTINGS: Record<string, { byDefault: number | null; least: number }> = {
  deployFlushMinutes: { byDefault: POLICY_FLUSH_MINUTES, least: 1 },
  standingMostItems: { byDefault: null, least: 1 },
  standingFreshSeconds: { byDefault: 300, least: 1 },
  noticeRetellSeconds: { byDefault: 300, least: 5 },
  noticeOweGraceSeconds: { byDefault: 120, least: 31 },
  waitRetellSeconds: { byDefault: 900, least: 1 },
  waitRaiseSeconds: { byDefault: 3600, least: 1 },
  startingSeconds: { byDefault: 900, least: 1 },
  deployStaleMinutes: { byDefault: 360, least: 1 },
  deployJournalLines: { byDefault: 20, least: 1 }
};
const agencySettings: Record<string, unknown> = {
  researchSupervisor: null,
  downgradeReturn: null,
  deepseekCardSecret: null,
  deepseekLoginSecret: null,
  ...Object.fromEntries(Object.entries(FIGURE_SETTINGS).map(([field, { byDefault }]) => [field, byDefault]))
};
const entries = new Map<string, Record<string, unknown>>([
  ["entry-a", catalogueEntry("entry-a", "engine-a", "model-a")],
  ["entry-b", catalogueEntry("entry-b", "engine-b", "model-b")]
]);
const uses: Record<string, unknown>[] = [];

// A unit that brings a screen of its own under the console's title bar (docs/web.md, 「Screens a unit brings」, 「The
// title bar」): its manifest, its words and its module, whose one route asks for the console's bar. The screen notes
// whether it found the console's offer and the bar standing under its own name when it mounted, and stands its action
// in its own row under the bar, as bmo-ui's contract asks, redrawing it every few frames. Its module reads
// `process.env` where it stands, as a library inside a unit's build does, so the module ends before its routes
// stand unless the console owes a `process` to it. Opened with `?styles=on` it also lays a plain rule for the
// `input` element on the page as it runs, unlayered, as an editor library inside a unit's bundle does: what a
// console control hidden by an attribute is measured against (docs/web.md, 「Screens a unit brings」). Opened with
// `?menu=on` it also draws an input menu from the console's own copy of Nuxt UI, imported by the path a unit's bundle
// imports it by (docs/web.md, 「Wording and the language pack」). The services its manifest names under `calls` are the
// ones its pages reach besides its own.
// What the stand-in screen hands a borrowed editor (tests/browser/lent-editors.test.ts): an owner's list of one item of
// its own and one shared, the calls made of its functions kept on the page.
const LENT_EDITORS = `
function lentEditor(kind, editable, offered) {
  const calls = (globalThis.__lentCalls = []);
  const call = (name, value) => { calls.push([name, ...value]); return Promise.resolve(); };
  const node = (key) => ({ key, name: key, kind: "work", agent: "coder", instruction: "", tool: null, repeat: null, commits: false, seat: null, declare: null, aside: false });
  const definition = { node: [node("a"), node("b")], edge: [{ from: "a", to: "b", when: "always", max: null }] };
  const record = (name) => ({ ...definition, name, version: 1, default: false, shared: name === "shared-flow", versions: [{ version: 1, writtenBy: "tester", writtenAt: 0 }] });
  const preset = (name) => ({ name, purpose: name + " purpose", updatedAt: 0, map: { nodes: [{ key: "a", ko: "a", en: "a", holds: "one", optional: false }], links: [] } });
  const api = kind === "pipelines"
    ? {
        list: () => Promise.resolve({ default: null, pipelines: [{ name: "own-flow", version: 1 }], shared: [{ name: "shared-flow", version: 1 }] }),
        read: (name) => Promise.resolve(record(name)),
        create: (body) => call("create", [body]).then(() => record(body.name)),
        change: (name, body) => call("change", [name, body]).then(() => record(name)),
        remove: (name) => call("remove", [name]),
        setDefault: (name) => call("setDefault", [name]),
        choices: () => Promise.resolve({ roles: [{ name: "coder", label: "coder" }], agents: [] })
      }
    : {
        list: () => Promise.resolve({ default: { name: "shared-preset", shared: true }, presets: [preset("own-preset")], shared: [preset("shared-preset")] }),
        put: (name, body) => call("put", [name, body]),
        remove: (name) => call("remove", [name]),
        setDefault: (name) => call("setDefault", [name])
      };
  const props = kind === "pipelines" ? { api, editable, layoutPrefix: "project:7/", onDirty: (dirty) => (globalThis.__lentDirty = dirty) } : { api, editable };

  return () => h("div", { "data-lent": kind, style: "display:flex;flex-direction:column;height:calc(100dvh - 7rem);min-width:0" }, [h(offered.component, props)]);
}
`;

function screenUnit(name: string, path: string, calls: readonly string[] = [], fields: Record<string, unknown> = {}, words: Record<string, string> = { title: name }): Response | null {
  if (path === "/console-manifest") {
    return Response.json(manifestFields(name, { icon: "i-material-symbols-widgets", calls, ...fields }));
  }

  if (path === "/console/words") return Response.json({ ko: { [name]: words }, en: { [name]: words } });

  if (path === "/console/bundle.js") {
    const source = `import { defineComponent, h, inject, onBeforeUnmount, onMounted, ref } from "vue";
import InputMenu from "@nuxt/ui/components/InputMenu.vue";

// What a library inside a unit's build reads at the top of its module, before any of its own code runs.
const built = process.env.NODE_ENV;

${LENT_EDITORS}
const Screen = defineComponent({
  setup() {
    const asked = new URLSearchParams(window.location.search);
    const borrowed = asked.get("editor");
    const editors = { pipelines: inject("bmo-console-pipeline-editor", null), presets: inject("bmo-console-preset-editor", null) };
    if (borrowed !== null) return lentEditor(borrowed, asked.get("edit") !== "off", editors[borrowed]);

    const ticks = ref(0);
    const offered = inject("bmo-console-title-bar", null) !== null;
    // Asked for rows, the screen lends the side panel a tab that holds the console's job queue rows; asked for
    // \`tabs=on\`, two tabs of its own ahead of it that hold none, the first one \`own\`.
    const listed = new URLSearchParams(window.location.search).get("rows");
    const own = new URLSearchParams(window.location.search).get("tabs") === "on";
    const rows = inject("bmo-console-todo-rows", null);
    const side = inject("bmo-console-side-panel", null);
    let release = null;
    let timer = null;

    onMounted(() => {
      const lent = [];

      if (own) {
        lent.push({ value: "own", label: "own", icon: "i-material-symbols-widgets", component: defineComponent(() => () => h("p", "own tab")) });
        lent.push({ value: "other", label: "other", icon: "i-material-symbols-widgets", component: defineComponent(() => () => h("p", "other tab")) });
      }
      if (listed !== null) {
        lent.push({ value: "rows", label: "rows", icon: "i-material-symbols-widgets", component: rows.component, props: { items: listed.split(",").map(Number) } });
      }
      if (lent.length > 0) release = side.lend(() => lent);
    });
    onBeforeUnmount(() => release?.());

    onMounted(() => {
      // A rule for the element itself, laid on the page unlayered as the screen mounts: the position an
      // editor library inside a unit's bundle takes, above every rule the console lays in a layer.
      if (new URLSearchParams(window.location.search).get("styles") === "on" && document.querySelector("[data-bundle-styles]") === null) {
        const laid = document.createElement("style");

        laid.setAttribute("data-bundle-styles", "on");
        laid.textContent = "input { display: flex }";
        document.head.append(laid);
      }

      const named = [...document.querySelectorAll("[data-title-bar] [data-slot=title]")].some((title) => title.textContent.trim() === ${JSON.stringify(name)});

      (globalThis.__screenMounts ??= []).push({ screen: ${JSON.stringify(name)}, offered, bar: named });
      timer = setInterval(() => (ticks.value += 1), 50);
    });
    onBeforeUnmount(() => clearInterval(timer));

    const menu = new URLSearchParams(window.location.search).get("menu") === "on";

    return () => h("div", { "data-screen": ${JSON.stringify(name)}, "data-build": String(built) }, [
      h("div", { "data-screen-row": ${JSON.stringify(name)} }, [h("button", { type: "button", "data-screen-action": ${JSON.stringify(name)} }, "act " + ticks.value)]),
      h("p", ${JSON.stringify(name)} + " " + ticks.value),
      menu ? h("div", { "data-screen-menu": ${JSON.stringify(name)} }, [h(InputMenu, { items: ["choice-a", "choice-b"], "aria-label": "choice" })]) : null
    ]);
  }
});

export default { routes: [{ path: "/${name}", name: ${JSON.stringify(name)}, component: Screen, meta: { consoleTitleBar: true } }] };
`;

    return new Response(source, { headers: { "content-type": "text/javascript" } });
  }

  return null;
}

// A unit that brings a screen and is released while the console runs (docs/web.md, 「Screens a unit brings」): its
// module carries its release in its name, as a content-hashed file does, and a release serves its own module alone.
// A `POST /release` releases it once more, as a deployment would between two of the console's readings of its
// manifest.
let release = 1;

function releasedUnit(name: string, path: string, request: Request): Response | null {
  const module = `/console/bundle-${release}.js`;

  if (path === "/release" && request.method === "POST") {
    release += 1;

    return Response.json({ release });
  }

  if (path === "/console-manifest") return Response.json(manifestFields(name, { icon: "i-material-symbols-widgets", bundle: module }));
  if (path === module) return screenUnit(name, "/console/bundle.js");
  if (path === "/console/bundle.js") return null;

  return screenUnit(name, path);
}

const catalogueView = () => ({ entries: [...entries.values()], uses });
const notFound = () => Response.json({ code: "not-found", error: "not served by this stand-in" }, { status: 404 });

// A unit's own supply as the agency's stand-in keeps it, by unit (the agency's `docs/api.md`, 「accounts, rest and
// usage」): open for every unit, its items added, switched and removed as the agency keeps them.
const unitSupply = new Map<number, { id: string; road: string; secret: string; enabled: boolean; refusedAt: number | null }[]>();
let unitSupplyNext = 1;
// The user who owns the BMO the deployment's own read of the supervisors holds, once the users are made.
let ownedBmo: number | null = null;
// The repositories units own, by name, as the agency's stand-in keeps them.
const unitRepositories = new Map<string, Record<string, unknown>>();
// The people the agency's stand-in answers as able to run on their own supply alone, holding none of their own.
const ownSupplyOnly = new Set<string>();
// The people who may add a local AI of their own, their chain allowing it and a PC of theirs reached, and the local AIs
// each keeps, by the name they gave it (the agency's `docs/supply.md`, 「A person's local AI」).
const localAiOwners = new Set<string>();
const localAis = new Map<string, Record<string, unknown>[]>();
// The address a local AI standing in answers at, as a person's PC reaches it; any other the PC does not reach.
const LOCAL_AI_HOST = "localhost:11434";

// Whether an address is the local AI standing in.
function localAiAnswers(url: unknown): boolean {
  if (typeof url !== "string") return false;

  try {
    return new URL(url).host === LOCAL_AI_HOST;
  } catch {
    return false;
  }
}
// Each person's own gateway keys as the agency's stand-in keeps them, by their owner key: a person holding one holds
// supply of their own that is on.
const personalKeys = new Map<string, Record<string, unknown>[]>();
// The administrator the stand-in answers a platform with no working source: every provider but Claude Code unable to
// answer, and no Claude account (docs/web.md, 「The start guide」).
let guideAdministrator: string | null = null;
// The account service's port, which the agency's stand-in asks the chain at as the agency does.
let accountServicePort = 0;

async function organisationSupplyAnswer(path: string, request: Request): Promise<Response | null> {
  const named = /^\/organisation-supply\/(\d+)(?:\/([^/]+))?$/.exec(path);

  if (named === null) return null;

  const unit = Number(named[1]);
  const items = unitSupply.get(unit) ?? [];
  const page = () => Response.json({ unit, open: true, items });

  unitSupply.set(unit, items);

  if (named[2] === undefined && request.method === "GET") return page();
  if (named[2] === undefined && request.method === "POST") {
    const body = (await request.json()) as { road: string; secret: string };
    const item = { id: `key-${unitSupplyNext++}`, road: body.road, secret: body.secret, enabled: true, refusedAt: null };

    items.push(item);

    return Response.json(item, { status: 201 });
  }

  const at = items.findIndex((one) => one.id === decodeURIComponent(named[2] ?? ""));

  if (at < 0) return Response.json({ code: "unknown-supply", error: "no such supply" }, { status: 404 });
  if (request.method === "PATCH") {
    items[at]!.enabled = ((await request.json()) as { enabled: boolean }).enabled;

    return page();
  }
  if (request.method === "DELETE") {
    items.splice(at, 1);

    return new Response(null, { status: 204 });
  }

  return null;
}

// The declarations as the agency's stand-in keeps them (the agency's `docs/api.md`, 「declarations」): each link's —
// a unit's, or the platform's where none is named — added, changed and removed, every caller answered as speaking
// for the link, a new one named as the agency names it, each holding the groups its people may not change and whether
// it locks its role. A unit's declaration or change of a role a platform declaration locks is refused 403
// `declaration-locked`; the stand-in reads no unit's links above, so the platform's lock is the one it holds to.
const DECLARATION_GROUPS = ["roads", "switch", "instructions", "extensions", "settings"] as const;

interface HeldDeclaration {
  name: string;
  role: string;
  ownerUnit: number | null;
  provider: string | null;
  model: string | null;
  effort: string | null;
  enabled: boolean;
  fixed: string[];
  locked: boolean;
}

// A declaration as the agency answers it, `editable` true where it holds no group fixed.
function declarationRow(held: HeldDeclaration): HeldDeclaration & { editable: boolean } {
  return { ...held, editable: held.fixed.length === 0 };
}

// The groups a body holds fixed: its `fixed`, or every group where it says `editable` false.
function fixedOf(body: { fixed?: unknown; editable?: unknown }, held: string[]): string[] {
  if (Array.isArray(body.fixed)) return DECLARATION_GROUPS.filter((group) => (body.fixed as unknown[]).includes(group));
  if (typeof body.editable === "boolean") return body.editable ? [] : [...DECLARATION_GROUPS];

  return held;
}

// The refusal of a unit's declaration of a role a platform declaration locks.
function lockedAbove(unit: number | null, role: string): Response | null {
  if (unit === null || !DECLARATIONS.some((one) => one.ownerUnit === null && one.role === role && one.locked)) return null;

  return Response.json({ code: "declaration-locked", error: `A link above locks the role ${role}` }, { status: 403 });
}

const DECLARATIONS: HeldDeclaration[] = [];

async function declarationsAnswer(path: string, request: Request): Promise<Response | null> {
  if (path === "/declarations") {
    if (request.method === "GET") {
      const named = new URL(request.url).searchParams.get("unit");
      const unit = named === null ? null : Number(named);

      return Response.json({ link: unit === null ? "platform" : `unit:${unit}`, writable: true, items: DECLARATIONS.filter((one) => one.ownerUnit === unit).map(declarationRow) });
    }
    if (request.method !== "POST") return null;

    const body = (await request.json()) as { unit?: number | null; role?: string; editable?: boolean; fixed?: unknown; locked?: boolean };
    const role = ROLES.find((one) => one.name === body.role);

    if (role === undefined) return Response.json({ code: "unknown-role", error: `No role is named ${body.role}` }, { status: 422 });

    const unit = body.unit ?? null;
    const refused = lockedAbove(unit, role.name as string);

    if (refused !== null) return refused;

    const base = unit === null ? `${role.name}-p` : `${role.name}-n${unit}`;
    let name = base;

    for (let index = 2; DECLARATIONS.some((one) => one.name === name); index += 1) name = `${base}-${index}`;

    const made: HeldDeclaration = { name, role: role.name as string, ownerUnit: unit, provider: null, model: null, effort: null, enabled: true, fixed: fixedOf(body, []), locked: body.locked === true };

    DECLARATIONS.push(made);

    return Response.json(declarationRow(made), { status: 201 });
  }

  const named = path.match(/^\/declarations\/([^/]+)$/);

  if (named === null) return null;

  const at = DECLARATIONS.findIndex((one) => one.name === decodeURIComponent(named[1]!));

  if (at < 0) return Response.json({ code: "not-found", error: "No declaration is named so" }, { status: 404 });
  if (request.method === "DELETE") {
    DECLARATIONS.splice(at, 1);

    return new Response(null, { status: 204 });
  }
  if (request.method !== "PATCH") return null;

  const body = (await request.json()) as Partial<HeldDeclaration> & { editable?: boolean };
  const held = DECLARATIONS[at]!;
  const refused = lockedAbove(held.ownerUnit, held.role);

  if (refused !== null) return refused;

  const changed: HeldDeclaration = {
    ...held,
    provider: body.provider === undefined ? held.provider : body.provider,
    model: body.model === undefined ? held.model : body.model,
    effort: body.effort === undefined ? held.effort : body.effort,
    enabled: body.enabled ?? held.enabled,
    fixed: fixedOf(body, held.fixed),
    locked: body.locked ?? held.locked
  };

  DECLARATIONS[at] = changed;

  return Response.json(declarationRow(changed));
}

// The providers the agency's build carries, each declaring its two kinds on the chain as the agency does, and the few
// its stand-in lists models of for the withheld models; every other provider lists none.
const ARCHIVE_PROVIDERS = ["claude-code", "codex", "openrouter", "registered", "deepseek", "anthropic"] as const;
const WITHHELD_LISTS: readonly { provider: string; label: string; models: readonly string[] }[] = [
  { provider: "claude-code", label: "Claude Code", models: ["claude-opus-5-5", "claude-sonnet-5", "claude-haiku-5"] },
  { provider: "deepseek", label: "DeepSeek", models: ["deepseek-v4-pro", "deepseek-flash"] }
];

// The models the chain withholds as the agency's stand-in answers them (the agency's `docs/api.md`, withheld models):
// every listed provider's models with whether a link of the unit's chain names it, read off the account service's
// chain as the agency reads it, the outermost link naming it its `from`; and a list judged as the agency judges it —
// each a model the provider lists, named once, in the provider's order — for the console to put on its own chain.
async function withheldModelsAnswer(path: string, request: Request): Promise<Response | null> {
  const service = `http://127.0.0.1:${accountServicePort}`;

  if (path === "/withheld-models" && request.method === "GET") {
    const unit = new URL(request.url).searchParams.get("unit");

    if (unit === null || !/^\d+$/.test(unit)) return Response.json({ code: "bad-request", error: "Name a unit or a person, one of them" }, { status: 400 });

    const providers = await Promise.all(
      WITHHELD_LISTS.map(async ({ provider, label, models }) => {
        const resolved = (await (await fetch(`${service}/chain/kinds/provider.${provider}.withheld-models/resolve?unit=${unit}`, { headers: { authorization: `Bearer ${TOKEN}` } })).json()) as {
          layers?: { link: string; value: { withheld?: unknown } | null }[];
        };
        const from = (id: string): string | null => (resolved.layers ?? []).find((layer) => Array.isArray(layer.value?.withheld) && layer.value.withheld.includes(id))?.link ?? null;

        return { provider, label, models: models.map((id) => ({ id, withheld: from(id) !== null, from: from(id) })) };
      })
    );

    return Response.json({ subject: `unit:${unit}`, providers });
  }

  if (path !== "/withheld-models/judge" || request.method !== "POST") return null;

  const body = (await request.json()) as { provider?: unknown; value?: unknown };
  const listed = ARCHIVE_PROVIDERS.includes(body.provider as never) ? (WITHHELD_LISTS.find((one) => one.provider === body.provider)?.models ?? []) : null;

  if (listed === null) return Response.json({ code: "unknown-provider", error: `No provider named ${JSON.stringify(body.provider)} in this build` }, { status: 422 });
  if (body.value === null || body.value === undefined) return Response.json({ value: null });

  const asked = (body.value as { withheld?: unknown }).withheld;

  if (typeof body.value !== "object" || !Array.isArray(asked) || asked.some((id) => typeof id !== "string")) {
    return Response.json({ code: "bad-value", error: 'A list of withheld models is { "withheld": [<model id>, …] }' }, { status: 422 });
  }

  const unknown = (asked as string[]).find((id) => !listed.includes(id));

  if (unknown !== undefined) return Response.json({ code: "unknown-model", error: `${body.provider} lists no model ${JSON.stringify(unknown)}` }, { status: 404 });

  return Response.json({ value: { withheld: listed.filter((id) => (asked as string[]).includes(id)) } });
}

// A person's own rest hours (the agency's `docs/peak-hours.md`): one provider with two default windows, and the list
// each account wrote over them.
const restHours = new Map<string, Record<string, unknown>[]>();
const REST_DEFAULTS = [["01:00", "04:00"], ["06:00", "10:00"]].map(([starts, ends], at) => peakWindow({ days: [1, 2, 3, 4, 5, 6, 7], starts, ends, timezone: "UTC" }, at + 1));

async function restHoursAnswer(path: string, request: Request): Promise<Response | null> {
  const asked = /^\/own-agents\/(\d+)\/rest-hours(?:\/([^/]+))?$/.exec(path);

  if (asked === null) return null;

  const [, account, provider] = asked;
  const entry = () => {
    const own = restHours.get(account!);

    return { name: "deepseek", label: "DeepSeek", own: own !== undefined, windows: own ?? REST_DEFAULTS, defaults: REST_DEFAULTS };
  };

  if (provider === undefined) return Response.json({ providers: [entry()] });
  if (request.method === "DELETE") restHours.delete(account!);
  else restHours.set(account!, ((await request.json()) as { windows: Record<string, unknown>[] }).windows.map((one) => peakWindow(one, null)));

  return Response.json(entry());
}

// A person's own roles as the agency's stand-in answers them (the agency's `docs/api.md`, 「own-roles」): a worker role
// their jobs run on and a seeker role, both supplied, and the roles they make. Every change is kept for the next read.
type OwnStandInRole = Record<string, unknown> & { name: string };
const OWN_ROLES = new Map<string, { layers: Map<string, Record<string, unknown>>; own: OwnStandInRole[] }>();
const SUPPLIED_ROLES = [
  { name: "worker", label: "worker", line: "worker", description: "Carries out jobs", prompt: "Carry out the job.", bundles: ["web.read"], skills: null },
  { name: "seeker", label: "seeker", line: "search", description: "Finds things", prompt: "Search well.", bundles: ["web.read", "web.sites"], skills: null }
];

async function ownRolesAnswer(path: string, request: Request): Promise<Response | null> {
  const asked = /^\/own-roles\/(\d+)(?:\/([^/]+))?$/.exec(path);

  if (asked === null) return null;

  const [, account, named] = asked;
  const held = OWN_ROLES.get(account!) ?? { layers: new Map<string, Record<string, unknown>>(), own: [] };
  const name = named === undefined ? null : decodeURIComponent(named);
  const own = held.own.find((one) => one.name === name);

  OWN_ROLES.set(account!, held);

  if (request.method === "GET") {
    const roles = SUPPLIED_ROLES.map((role) => {
      const { off = false, ...layer } = held.layers.get(role.name) ?? {};

      return { ...role, layer: held.layers.has(role.name) ? { description: null, prompt: null, bundles: null, skills: null, ...layer } : null, off, offFrom: off === true ? `person:${account}` : null, needed: role.name === "worker", locked: null, fixed: [] };
    });

    return Response.json({ account: Number(account), change: { allowed: true, from: null }, roles, own: held.own, most: 20, nameMost: 24, bundles: [{ name: "web.read", code: "web-read", label: "Web reading" }, { name: "web.sites", code: "web-sites", label: "Site tools" }], skills: ["notes"], lines: ["worker", "search"] });
  }

  if (request.method === "DELETE") {
    if (own === undefined) held.layers.delete(name!);
    else held.own.splice(held.own.indexOf(own), 1);

    return new Response(null, { status: 204 });
  }

  const body = (await request.json()) as Record<string, unknown>;

  if (request.method === "POST") {
    const made: OwnStandInRole = { prompt: null, description: null, skills: null, followsAsker: true, ...body, name: `${body.name as string}-u${account}` };

    held.own.push(made);

    return Response.json(made, { status: 201 });
  }

  if (own !== undefined) Object.assign(own, body);
  else held.layers.set(name!, { ...held.layers.get(name!), ...body });

  return Response.json({ name });
}

// A person's own agents as the agency's stand-in answers them (the agency's `docs/api.md`, 「own-agents」): a worker
// seat their company declares, on a road its declaration names, a scout seat their company declares fixed, which the
// agency refuses their changes of, and a seeker seat the platform declares; the
// producer role turned off by the company; adding agents and choosing roads allowed, their own instructions withheld
// by the company, a unit the account service does not hold. Every change is kept in the stand-in for the next read.
// An agent holds its road first and those after it, each with its advisor (the agency's `docs/api.md`, 「roles」).
type OwnStandInRoad = { provider: string; model: string; effort: string | null; advisor?: string | null; subagentModel?: string | null };
const OWN = {
  agents: new Map<string, { role: string; label?: string; road: OwnStandInRoad | null; advisor?: string | null; subagentModel?: string | null; then?: OwnStandInRoad[]; enabled: boolean; projectUse: boolean; supplied: boolean }>(),
  all: "Answer in short lines." as string | null,
  made: 0
};
const OWN_SUPPLIED: Record<string, { role: string; road: { provider: string; model: string; effort: string | null } | null; then?: OwnStandInRoad[]; advisor?: string; from: string | null; fixed?: string[] }> = {};

function ownSeat(account: string, role: string): string {
  return `${role}-u${account}`;
}

function ownRoads(name: string): OwnStandInRoad[] {
  const held = OWN.agents.get(name);

  if (held === undefined || held.road === null) return [];

  return [{ ...held.road, advisor: held.advisor ?? null, subagentModel: held.subagentModel ?? null }, ...(held.then ?? [])].map((road) => ({ ...road, advisor: road.advisor ?? null, subagentModel: road.subagentModel ?? null }));
}

async function ownAgentsAnswer(path: string, request: Request): Promise<Response | null> {
  // One road of a person's agent added, given another advisor or subagent model, moved or removed, the changes of the settings' road list
  // the file makes. A list emptied leaves the agent following its asker.
  const road = /^\/role-agents\/([^/]+)\/roads(?:\/(\d+)(\/move)?)?$/.exec(path);
  const owned = road === null ? undefined : OWN.agents.get(decodeURIComponent(road[1]!));

  if (road !== null && owned !== undefined) {
    const name = decodeURIComponent(road[1]!);
    const body = (request.method === "DELETE" ? {} : await request.json()) as Partial<OwnStandInRoad> & { to?: number };
    const roads = ownRoads(name);
    const at = Number(road[2]);

    if (road[2] === undefined) roads.push({ provider: body.provider!, model: body.model!, effort: body.effort ?? null, advisor: body.advisor ?? null });
    else if (request.method === "DELETE") roads.splice(at, 1);
    else if (road[3] === undefined) roads[at] = { ...roads[at]!, ...body };
    else roads.splice(body.to!, 0, ...roads.splice(at, 1));

    const [first, ...then] = roads;

    Object.assign(owned, { road: first === undefined ? null : { provider: first.provider, model: first.model, effort: first.effort }, advisor: first?.advisor, subagentModel: first?.subagentModel, then });

    return Response.json({ name, roads: ownRoads(name) });
  }

  const asked = /^\/own-(agents|instructions)\/(\d+)(?:\/(.*))?$/.exec(path);

  if (asked === null) return null;

  const [, kind, account, rest = ""] = asked;
  const none = account === ownNoneAccount;
  const worker = ownSeat(account!, "worker");
  const seeker = ownSeat(account!, ASKED_RUN.role);
  // A unit no account service holds, so the screen says it as an organisation it cannot name.
  const company: number | null = 999_999;

  if (OWN.agents.size === 0) {
    OWN_SUPPLIED[worker] = { role: "worker", road: { provider: "claude-code", model: "claude-opus-5-5", effort: "high" }, from: company === null ? null : `unit:${company}` };
    OWN_SUPPLIED[seeker] = { role: ASKED_RUN.role, road: null, from: null };
    OWN_SUPPLIED[ownSeat(account!, "scout")] = { role: "scout", road: { provider: "claude-code", model: "claude-sonnet-5", effort: "medium" }, advisor: "opus", from: company === null ? null : `unit:${company}`, fixed: ["roads", "switch", "instructions", "extensions", "settings"] };
    // A second seat of a declaration that holds only its switch fixed, leaving its road the reader's.
    OWN_SUPPLIED[`${ownSeat(account!, "scout")}-2`] = { role: "scout", road: { provider: "claude-code", model: "claude-sonnet-5", effort: "medium" }, from: company === null ? null : `unit:${company}`, fixed: ["switch"] };
    // The worker seat holds a second road, on a provider that takes no advisor.
    OWN_SUPPLIED[worker]!.then = [{ provider: "deepseek", model: "deepseek-flash", effort: null }];
    for (const [name, seat] of Object.entries(OWN_SUPPLIED)) OWN.agents.set(name, { role: seat.role, road: seat.road, advisor: seat.advisor, then: seat.then, enabled: true, projectUse: true, supplied: true });
  }

  const view = (name: string) => {
    const held = OWN.agents.get(name);
    const supplied = OWN_SUPPLIED[name];
    const changed = held !== undefined && supplied !== undefined && (!held.enabled || !held.projectUse || JSON.stringify(held.road) !== JSON.stringify(supplied.road));

    return {
      name,
      agent: held === undefined ? null : { name, label: held.label ?? null, role: held.role, ...(held.road ?? { provider: null, model: null, effort: null }), enabled: held.enabled, projectUse: held.projectUse, carries: false, roads: ownRoads(name) },
      supplied: supplied === undefined ? null : { road: supplied.road, from: supplied.from, declaration: `${supplied.role}-n${company}`, editable: (supplied.fixed ?? []).length === 0, fixed: supplied.fixed ?? [] },
      changed
    };
  };

  if (kind === "agents" && request.method === "GET" && rest === "") {
    const roles = ROLES.map((role) => ({
      role: role.name,
      label: role.label,
      description: null,
      line: role.line,
      off: role.name === "producer",
      offFrom: role.name === "producer" && company !== null ? `unit:${company}` : null,
      most: 8,
      agents: none ? [] : [...OWN.agents.entries()].filter(([, held]) => held.role === role.name).map(([name]) => view(name))
    }));

    return Response.json({
      account: Number(account),
      add: { allowed: true, from: null },
      road: { allowed: true, from: null },
      roles,
      providers: [{ name: "claude-code", label: "Claude Code", lines: ["chat", "worker", "search"] }, { name: "deepseek", label: "DeepSeek", lines: ["chat", "worker"] }, { name: "openrouter", label: "OpenRouter", lines: ["chat", "worker"], off: "owner" }]
    });
  }

  const models = /^models\/([^/]+)$/.exec(rest);

  if (kind === "agents" && models !== null) {
    const ids = models[1] === "deepseek" ? [["deepseek-v4-pro", true], ["deepseek-flash", false]] : [["claude-opus-5-5", true], ["claude-sonnet-5", true]];

    return Response.json({ provider: models[1], models: ids.map(([id, supplied]) => ({ id, efforts: ["low", "medium", "high"], inService: true, supplied })) });
  }

  if (kind === "agents" && request.method === "POST" && rest === "") {
    const body = (await request.json()) as { role: string; label?: string };

    // A name another of the person's agents is shown by is refused, as the agency refuses it.
    if (body.label !== undefined && [...OWN.agents.values()].some((held) => held.label === body.label)) {
      return Response.json({ code: "label-taken", field: "label", error: `an agent is shown as ${body.label} already` }, { status: 409 });
    }

    OWN.made += 1;

    const made = `${body.role}-u${account}-${OWN.made + 1}`;

    OWN.agents.set(made, { role: body.role, ...(body.label === undefined ? {} : { label: body.label }), road: null, enabled: true, projectUse: true, supplied: false });

    return Response.json(view(made), { status: 201 });
  }

  const one = /^([^/]+)(\/back)?$/.exec(rest);
  const name = one?.[1] === undefined ? "" : decodeURIComponent(one[1]);

  if (kind === "agents" && one !== null && one[2] !== undefined && request.method === "POST") {
    const supplied = OWN_SUPPLIED[name];

    if (supplied === undefined) return Response.json({ code: "not-supplied", error: "no seat" }, { status: 404 });
    OWN.agents.set(name, { role: supplied.role, road: supplied.road, then: supplied.then, enabled: true, projectUse: true, supplied: true });

    return Response.json(view(name));
  }

  if (kind === "agents" && one !== null && request.method === "PATCH") {
    const held = OWN.agents.get(name);

    if (held === undefined) return Response.json({ code: "not-found", error: "no agent" }, { status: 404 });
    const body = (await request.json()) as { provider?: string | null; model?: string | null; effort?: string | null; enabled?: boolean; projectUse?: boolean };
    const fixed = OWN_SUPPLIED[name]?.fixed ?? [];

    if ((fixed.includes("roads") && "provider" in body) || (fixed.includes("switch") && ("enabled" in body || "projectUse" in body))) {
      return Response.json({ code: "declared-fixed", error: `${name} is given of a declaration that holds this fixed` }, { status: 403 });
    }

    if (body.model === "deepseek-flash") return Response.json({ code: "road-not-supplied", error: "not carried", field: "model" }, { status: 409 });
    if ("provider" in body) held.road = body.provider === null || body.provider === undefined ? null : { provider: body.provider, model: body.model!, effort: body.effort ?? null };
    if (typeof body.enabled === "boolean") held.enabled = body.enabled;
    if (typeof body.projectUse === "boolean") held.projectUse = body.projectUse;

    return Response.json(view(name));
  }

  if (kind === "agents" && one !== null && request.method === "DELETE") {
    if (OWN_SUPPLIED[name] !== undefined) return Response.json({ code: "supplied-agent", error: "supplied" }, { status: 409 });
    OWN.agents.delete(name);

    return new Response(null, { status: 204 });
  }

  if (kind === "instructions") {
    // The judging the console asks before it writes the instructions on its chain.
    if (request.method === "POST" && rest === "judge") return Response.json({ code: "instructions-withheld", error: "withheld" }, { status: 403 });

    return Response.json({
      allowed: { allowed: false, from: company === null ? null : `unit:${company}` },
      all: OWN.all,
      agents: {},
      named: [{ name: `u${account}`, label: "My BMO", kind: "supervisor", role: null }, ...[...OWN.agents.entries()].map(([agent, held]) => ({ name: agent, label: null, kind: "agent", role: held.role }))],
      organisation: company === null ? [] : [{ from: `unit:${company}`, text: "Never share a customer's files outside the company." }],
      mostCharacters: 20000
    });
  }

  return null;
}

// The storage places as bmo-artifact's stand-in answers them (its `docs/api.md`, 「Storage places」): the local place and
// a SharePoint library with the settings it takes, and a link's value judged — a SharePoint value naming its site, drive
// and a folder naming the document's number — and put on the account service's chain in the caller's name, naming
// bmo-artifact as the kind's declarer; any other value refused 400 `bad-request`.
async function storageAnswer(path: string, request: Request): Promise<Response | null> {
  if (path === "/storage-places" && request.method === "GET") {
    return Response.json({
      places: [
        { name: "local", description: "local", fields: [] },
        {
          name: "sharepoint",
          description: "sharepoint",
          fields: [
            { key: "site", shape: "text", required: true },
            { key: "drive", shape: "text", required: true },
            { key: "folder", shape: "text", required: true },
            { key: "account", shape: "number", required: false }
          ]
        }
      ]
    });
  }

  const link = /^\/storage\/([^/]+)$/.exec(path)?.[1];

  if (link === undefined || request.method !== "PUT") return null;

  const { value } = (await request.json()) as { value: Record<string, unknown> | null };
  const judged = value === null || value.place === "local" || (value.place === "sharepoint" && typeof value.site === "string" && typeof value.drive === "string" && String(value.folder ?? "").includes("{document}"));

  if (!judged) return Response.json({ code: "bad-request", error: "the storage value does not read" }, { status: 400 });

  return await fetch(`http://127.0.0.1:${accountServicePort}/chain/kinds/artifact.storage/links/${link}/value`, {
    method: "PUT",
    headers: { authorization: `Bearer ${TOKEN}`, "owner-key": request.headers.get("owner-key") ?? "", "declared-by": "artifact", "content-type": "application/json" },
    body: JSON.stringify({ value })
  });
}

// A reader's own screen (docs/web.md, 「A reader's own screens」): the personal-screens account's one, `weekly_notes`,
// whose screen session the agency's stand-in issues for that account alone and whose list, files and calls the tool
// host's stand-in answers on its app face under that session's token (bmo-pocket's `docs/api.md`, 「Personal
// screens」). The module is addressed by the digest of its index, as a placed version's is. Its tool answers the week's
// notes, and its `pc_switch` entry turns the PC the account's screens run on off and on, so a test meets the screen
// with the PC off once it has turned it off through the screen itself.
let personalAccount: string | null = null;
let personalPc = true;
// Another account's own screen, its words in English alone, which a reader of another language reads by its reading.
let namesAccount: string | null = null;

const PERSONAL_WORDS = Object.fromEntries(
  ["ko", "en", "ja", "zh-CN"].map((locale) => [locale, { "my-weekly-notes": { title: "Weekly notes", action: { load: "Load", off: "Turn the PC off" } } }])
);

const PERSONAL_MODULE = `import { defineComponent, h, ref } from "vue";
import { useI18n } from "vue-i18n";
import UButton from "@nuxt/ui/components/Button.vue";
import { relayCall } from "bmo-ui/app/domain/relay";

const Notes = defineComponent({
  setup() {
    const { t } = useI18n();
    const said = ref("");
    const call = (entry, body) => relayCall("my-weekly-notes", "/tools/" + entry, { method: "POST", body });
    const load = async () => {
      const answered = await call("weekly_notes", { week: "47" });
      said.value = answered.result.content[0].text;
    };
    const off = async () => {
      await call("pc_switch", { on: false });
      said.value = "off";
    };

    return () => h("div", { "data-personal-screen": "my-weekly-notes", class: "flex flex-col items-start gap-3 p-4" }, [
      h(UButton, { label: t("my-weekly-notes.action.load"), "data-personal-load": "", onClick: load }),
      h(UButton, { label: t("my-weekly-notes.action.off"), "data-personal-off": "", color: "neutral", variant: "subtle", onClick: off }),
      h("p", { "data-personal-said": "" }, said.value)
    ]);
  }
});

export default { routes: [{ path: "/my/weekly-notes", name: "my-weekly-notes", component: Notes, meta: { consoleTitleBar: true } }] };
`;

const sha256 = (text: string) => new Bun.CryptoHasher("sha256").update(text).digest("hex");
const PERSONAL_INDEX = JSON.stringify({ "module.js": sha256(PERSONAL_MODULE) });
const PERSONAL_DIGEST = sha256(PERSONAL_INDEX);

// The tool host's app face as its stand-in answers it, or null for a path it does not serve.
async function personalFace(path: string, request: Request): Promise<Response | null> {
  if (!path.startsWith("/screens")) return null;

  if (namesAccount !== null && request.headers.get("authorization") === `Bearer screen-${namesAccount}`) {
    if (path !== "/screens") return Response.json({ code: "not-found", error: "no such screen" }, { status: 404 });

    const item = {
      tool: "ticket_board",
      version: "1763900000000-c3d4e5",
      name: "my-ticket-board",
      screenPath: "/my/ticket-board",
      title: "my-ticket-board.title",
      icon: "i-material-symbols-apps",
      layer: LAYER_VERSION,
      words: { en: { "my-ticket-board": { title: "Ticket board" } } },
      digest: PERSONAL_DIGEST,
      module: `/screens/ticket_board/${PERSONAL_DIGEST}/module.js`,
      stylesheet: null
    };

    return Response.json({ items: [item], reached: true });
  }

  if (personalAccount === null || request.headers.get("authorization") !== `Bearer screen-${personalAccount}`) {
    return Response.json({ code: "unauthorized", error: "no session" }, { status: 401 });
  }

  if (path === "/screens") {
    const item = {
      tool: "weekly_notes",
      version: "1763900000000-b2c3d4",
      name: "my-weekly-notes",
      screenPath: "/my/weekly-notes",
      title: "my-weekly-notes.title",
      icon: "i-material-symbols-sticky-note-2-outline",
      layer: LAYER_VERSION,
      words: PERSONAL_WORDS,
      digest: PERSONAL_DIGEST,
      module: `/screens/weekly_notes/${PERSONAL_DIGEST}/module.js`,
      stylesheet: null
    };

    return Response.json({ items: [item], reached: personalPc });
  }

  if (path === `/screens/weekly_notes/${PERSONAL_DIGEST}/module.js`) {
    if (!personalPc) return Response.json({ code: "runner-unreached", error: "the PC does not answer" }, { status: 502 });

    return new Response(PERSONAL_MODULE, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "private, max-age=31536000, immutable" } });
  }

  if (path === "/screens/weekly_notes/calls" && request.method === "POST") {
    const asked = (await request.json()) as { name: string; input: { week?: string; on?: boolean } };
    const answer = (text: string) => Response.json({ namespace: "my", name: asked.name, result: { content: [{ type: "text", text }], isError: false }, spentMs: 1 });

    if (asked.name === "weekly_notes") return answer(`notes of week ${asked.input.week ?? "now"}`);

    if (asked.name === "pc_switch") {
      personalPc = asked.input.on === true;

      return answer(personalPc ? "on" : "off");
    }
  }

  return Response.json({ code: "not-found", error: "no such screen" }, { status: 404 });
}

// What each unit's stand-in answers, read from that unit's documented routes; anything else is the unit's own
// not-found. The tests serve the rest of what they measure through the page's routes themselves.
const UNITS: Record<string, (path: string, request: Request) => Response | null | Promise<Response | null>> = {
  AGENCY: async (path, request) => {
    if (path === "/person-nodes") return Response.json({ items: personNodes, more: false });
    // Where the state-word fixtures stand, as one reading of the mode file says (tests/browser/todo-state-word.test.ts).
    if (MODE_FILE !== null && path === "/item-states") {
      const mode = stateWordMode();

      if (mode === "refused") return Response.json({ code: "unavailable", error: "stood in as refused" }, { status: 503 });

      const ids = (new URL(request.url).searchParams.get("itemIds") ?? "").split(",").map(Number).filter(Number.isSafeInteger);

      if (mode === "late") await Bun.sleep(1_500);

      return Response.json({ items: ids.map((id) => STATE_WORD_PLACES[id]).filter((place) => place !== undefined), readAt: Date.now() });
    }

    // A reader's own screens' session, issued for the personal-screens and personal-names accounts alone.
    const screened = /^\/personal-apps\/([^/]+)\/screen-session$/.exec(path)?.[1];

    if (screened !== undefined && request.method === "POST") {
      return screened === personalAccount || screened === namesAccount
        ? Response.json({ token: `screen-${screened}`, expiresAt: Date.now() + 600_000 }, { status: 201 })
        : Response.json({ code: "no-runner", error: "the account has no PC its personal apps run on" }, { status: 409 });
    }

    // A long job's log, read by the job from the TODO panel (tests/support/job-log.ts).
    const jobLog = jobLogAnswer(new URL(request.url));

    if (jobLog !== null) return jobLog;

    // A role's log of several agents, one of them running a job, read from its agent's state cell (tests/support/role-log.ts).
    const roleLog = roleLogAnswer(new URL(request.url));

    if (roleLog !== null) return roleLog;

    // The seeker role's log, which its asked run in the sidebar opens at that run (tests/support/asked-run.ts).
    const askedLog = askedRunLogAnswer(new URL(request.url));

    if (askedLog !== null) return askedLog;

    const organisationSupply = await organisationSupplyAnswer(path, request);

    if (organisationSupply !== null) return organisationSupply;

    const declarations = await declarationsAnswer(path, request);

    if (declarations !== null) return declarations;

    const withheld = await withheldModelsAnswer(path, request);

    if (withheld !== null) return withheld;

    const own = (await restHoursAnswer(path, request)) ?? (await ownAgentsAnswer(path, request)) ?? (await ownRolesAnswer(path, request));

    if (own !== null) return own;

    // A person's own usage items (tests/support/usage-items.ts).
    const usageItems = await usageItemsAnswer(path, request);

    if (usageItems !== null) return usageItems;

    // A person's own keys, added, listed and taken away as the agency keeps them.
    const owner = request.headers.get("owner-key") ?? "";

    if (path === "/personal-supply" && request.method === "GET") return Response.json({ items: personalKeys.get(owner) ?? [] });
    if (path === "/personal-supply" && request.method === "POST") {
      const body = (await request.json()) as { road?: string; secret?: string };
      const held = personalKeys.get(owner) ?? [];
      const added = { id: `key-${owner}-${held.length + 1}-${Date.now()}`, road: body.road ?? "", secret: body.secret ?? "", place: held.length + 1, enabled: true, refusedAt: null, addedAt: Date.now() };

      personalKeys.set(owner, [...held, added]);

      return Response.json(added, { status: 201 });
    }
    const personalKey = /^\/personal-supply\/([^/]+)$/.exec(path)?.[1];

    if (personalKey !== undefined && request.method === "DELETE") {
      personalKeys.set(owner, (personalKeys.get(owner) ?? []).filter((one) => one.id !== decodeURIComponent(personalKey)));

      return new Response(null, { status: 204 });
    }

    if (path === "/supply-sources") {
      const only = ownSupplyOnly.has(owner);
      const own = (personalKeys.get(owner) ?? []).length + (localAis.get(owner) ?? []).length > 0;

      return Response.json({ personal: true, platform: !only, organisation: false, organisationSupply: false, personalOnly: only, ownSupply: own, localAi: localAiOwners.has(owner) });
    }

    // A source tried for the start guide: the stand-in's providers always answer; a person's local AI answers where it
    // is the one standing in, tried before it is kept or named as one they keep.
    if (path === "/supply-test" && request.method === "POST") {
      const body = (await request.json()) as { road?: string; model?: string; local?: { url?: string } };

      if (body.road === "registered" && localAiOwners.has(owner)) {
        // A registration is named by its key or by its name alone, as the agency reads either.
        const kept = (localAis.get(owner) ?? []).find((one) => one.model === body.model || one.model === `registered::${body.model ?? ""}`);
        const ok = body.local !== undefined ? localAiAnswers(body.local.url) : kept !== undefined;
        const reasonCode = ok ? null : body.local !== undefined ? "unreachable" : "no-source";

        return Response.json({ road: body.road, ok, reasonCode, reason: ok ? null : reasonCode });
      }

      return Response.json({ road: body.road ?? "", ok: true, reasonCode: null, reason: null });
    }

    // A person's own local AIs, kept, switched and taken away as the agency keeps them.
    if (path === "/personal-models" && request.method === "GET") {
      return Response.json({ allowed: localAiOwners.has(owner), items: localAis.get(owner) ?? [] });
    }

    const localAi = /^\/personal-models\/([^/]+)$/.exec(path)?.[1];

    if (localAi !== undefined) {
      const name = decodeURIComponent(localAi);
      const held = localAis.get(owner) ?? [];

      if (request.method === "PUT") {
        if (!localAiOwners.has(owner)) return Response.json({ error: "withheld", code: "personal-local-ai-withheld" }, { status: 403 });

        const body = (await request.json()) as { url?: string; modelName?: string; keyName?: string | null };
        const kept = { name, model: `registered::u${owner}-${name}`, url: body.url ?? "", modelName: body.modelName ?? "", keyName: body.keyName ?? null, contextTokens: 32768, enabled: true, addedAt: Math.floor(Date.now() / 1000) };

        localAis.set(owner, [...held.filter((one) => one.name !== name), kept]);

        return Response.json(kept, { status: held.some((one) => one.name === name) ? 200 : 201 });
      }

      if (request.method === "PATCH") {
        const body = (await request.json()) as { enabled?: boolean };
        const changed = held.map((one) => (one.name === name ? { ...one, enabled: body.enabled === true } : one));

        localAis.set(owner, changed);

        return Response.json(changed.find((one) => one.name === name) ?? {});
      }

      if (request.method === "DELETE") {
        localAis.set(owner, held.filter((one) => one.name !== name));

        return new Response(null, { status: 204 });
      }
    }

    // The account service registers its supply hook as it starts, and takes it away as it stops.
    if (path === "/hooks/supply" && (request.method === "PUT" || request.method === "DELETE")) return new Response(null, { status: 204 });

    // The two axes and the places: two supervisors, a handful of roles with runs going and waiting, and the
    // repositories.
    // The deployment's own read, carrying no owner, holds as well the BMO a fixture person owns, so their own-BMO
    // section stands; what a signed-in reader is answered holds the two supervisors alone. Each private room the
    // receiver's stand-in names stands under the BMO of the account it is whose: the room-overlay fixture's own, and
    // the other private room's account's, whose room the reader only reads (tests/browser/room-overlay.test.ts).
    if (path === "/supervisors") {
      const said = ownerAsked(request);

      // A scoped read answers only what stands there: an account's own rows at an account, and nothing under a unit,
      // since no supervisor the stand-in holds is filed under one.
      if (said.account !== null || said.unit !== null) {
        const rows = [
          ...(ownedBmo === null ? [] : [supervisor("agent-own", "Agent Own", { ownerAccount: ownedBmo })]),
          ...(overlayAccount === null ? [] : [supervisor("overlay-bmo", "Overlay BMO", { ownerAccount: overlayAccount })]),
          supervisor("private-bmo", "Private BMO", { ownerAccount: PRIVATE_ACCOUNT }),
          ...(ownBmoAccount === null ? [] : [supervisor(OWN_BMO, `${OWN_BMO_PERSON} Dear`, { ownerAccount: ownBmoAccount })]),
          ...(reachPerson === null ? [] : [supervisor("reach-bmo", "Reach BMO", { ownerAccount: reachPerson })]),
          ...subjectSupervisors()
        ];

        if (said.account !== null) return Response.json({ items: rows.filter((one) => one.ownerAccount === said.account), more: false });

        return Response.json({ items: [], more: false });
      }

      const owned =
        request.headers.get("owner-key") === null
          ? [
              ...(ownedBmo === null ? [] : [supervisor("agent-own", "Agent Own", { ownerAccount: ownedBmo })]),
              ...(overlayAccount === null ? [] : [supervisor("overlay-bmo", "Overlay BMO", { ownerAccount: overlayAccount })]),
              supervisor("private-bmo", "Private BMO", { ownerAccount: PRIVATE_ACCOUNT })
            ]
          : [];
      // A person's own BMO stands in the list asked for them as the agency answers a member their own rows.
      const asker = request.headers.get("owner-key");
      const ownRoom = ownBmoAccount !== null && (asker === null || asker === String(ownBmoAccount)) ? [supervisor(OWN_BMO, `${OWN_BMO_PERSON} Dear`, { ownerAccount: ownBmoAccount })] : [];
      // The reach file's person is answered their own BMO the same way, which their own agents table lists
      // (tests/browser/organization-agent-reaches.test.ts).
      const ownReach = reachPerson !== null && asker === String(reachPerson) ? [supervisor("reach-bmo", "Reach BMO", { ownerAccount: reachPerson })] : [];

      // The account whose own node holds no agent is handed none of the deployment's either, though it administers, and
      // the reach file's person, a member, is handed their own row alone, as the agency answers a member.
      const deployment =
        asker !== null && (asker === ownNoneAccount || (reachPerson !== null && asker === String(reachPerson))) ? [] : [heldSupervisor("agent-a", request), heldSupervisor("agent-c", request)];

      // The person-agents file's person's supervisors stand for the deployment's own read and an administrator's.
      const subjects = asker === null || adminUsers.has(asker) ? subjectSupervisors() : [];

      return Response.json({ items: [...deployment, ...owned, ...ownRoom, ...ownReach, ...subjects], more: false });
    }
    // One agent of a role changed as the agency changes it: a label another agent is shown by or keyed as, case
    // aside, refused 409 `label-taken` with no field, every other field laid over the seat (the agency's
    // `docs/role-agents.md`, 「Changing the agents」).
    const agentChanged = /^\/role-agents\/([^/]+)$/.exec(path);

    if (agentChanged !== null && request.method === "PATCH") {
      const name = decodeURIComponent(agentChanged[1]!);
      const held = ROLES.flatMap((one) => one.agents as Record<string, unknown>[]);
      const agent = held.find((one) => one.name === name);

      if (agent === undefined) return notFound();

      const body = (await request.json()) as Record<string, unknown>;
      const label = typeof body.label === "string" ? body.label.toLowerCase() : null;
      const alike = (one: Record<string, unknown>): boolean => one.name === label || (typeof one.label === "string" && one.label.toLowerCase() === label);

      if (label !== null && held.some((one) => one !== agent && alike(one))) return Response.json({ code: "label-taken", error: "another agent reads alike" }, { status: 409 });

      Object.assign(agent, body);

      return Response.json(agent);
    }

    // The node's own agents of the roles, read apart from the roles: the seats the stand-in holds stand under no unit,
    // so a scoped read answers none, as the agency answers no agent reached there.
    if (path === "/role-agents" && request.method === "GET") return Response.json({ items: [], more: false });
    if (path === "/roles") return Response.json({ roles: ROLES.map((one) => ({ ...one, agents: (one.agents as Record<string, unknown>[]).map((agent) => filedUnderAdministrator(agent, request)) })), bundles: [{ name: "web.read", code: "web-read", label: "Web reading" }, { name: "web.sites", code: "web-sites", label: "Site tools" }], lines: ["worker", "search", "browse", "translate"] });
    if (/^\/roles\/[^/]+\/sessions$/.test(path)) {
      return Response.json({
        items: [{ id: 2, sessionId: "session-b", path: "/srv/checkouts/repo-a", provider: "claude-code", model: "claude-opus-5-5", effort: "high", account: null, openedAt: Date.now() - 60_000, lastAnsweredAt: Date.now() - 5_000, runs: 3, context: { tokens: 42_000, share: 0.21 }, valid: true }],
        more: false
      });
    }
    // A unit's own repositories, added under it and removed as the agency keeps them (the agency's
    // `docs/repositories.md`, 「An organisation's repository」).
    if (path === "/repositories" && request.method === "POST") {
      const body = (await request.json()) as { name: string; label: string | null; path: string; ownerUnit?: number | null };

      // An add naming no unit is the caller's own row: one carrying a person's key, whatever role it names, filed under
      // their account, the administrator's and the platform's under none (the agency's `docs/api.md`, 「Who a caller
      // acts for」); one naming a unit stands under it.
      const caller = request.headers.get("owner-key");
      const member = caller !== null && caller !== "" && caller !== String(adminUser);
      const own = member ? { ownerAccount: Number(caller) } : {};
      const added = repository(body.name, body.label ?? body.name, body.ownerUnit === undefined || body.ownerUnit === null ? { path: body.path, label: body.label, ...own } : { path: body.path, ownerUnit: body.ownerUnit, label: body.label });

      (body.ownerUnit === undefined || body.ownerUnit === null ? agencyRepositories : unitRepositories).set(body.name, added);

      return Response.json(added, { status: 201 });
    }
    // A repository's removal, taken in the agency's two calls (its `docs/repositories.md`, 「Removing a repository」):
    // a job holding a checkout refuses either call; the call naming no confirmation takes nothing away and answers
    // what the removal would take with a confirmation and when it lapses; the call naming one removes the row, and a
    // confirmation unknown, used already, or standing for another repository is refused.
    const removalAsked = /^\/repositories\/([^/]+)$/.exec(path);

    if (removalAsked !== null && request.method === "DELETE") {
      const name = decodeURIComponent(removalAsked[1]!);
      const held = unitRepositories.get(name) ?? agencyRepositories.get(name);

      if (held === undefined) return Response.json({ code: "not-found", error: `There is no repository ${name}.` }, { status: 404 });

      const checkouts = held.checkouts;

      if (Array.isArray(checkouts) && checkouts.some((one) => (one as { job?: unknown }).job !== null && (one as { job?: unknown }).job !== undefined)) {
        return Response.json({ code: "conflict", error: `A job holds a checkout of ${name}.` }, { status: 409 });
      }

      const confirmation = new URL(request.url).searchParams.get("confirmation");

      if (confirmation === null) {
        const token = `confirm-${name}-${[...removalConfirmations.values()].filter((one) => one.repository === name).length + 1}`;

        removalConfirmations.set(token, { repository: name, checkouts });

        return Response.json(
          {
            code: "confirmation-required",
            error: `Removing ${name} takes away its registration and every checkout listed; nothing is removed yet.`,
            next: `Call again naming confirmation=${token} before it lapses to remove ${name}.`,
            repositoryName: name,
            checkouts,
            confirmation: token,
            expiresAt: Date.now() + 600_000
          },
          { status: 428 }
        );
      }

      const issued = removalConfirmations.get(confirmation);

      if (issued === undefined || issued.repository !== name) return Response.json({ code: "confirmation-mismatch", error: `The confirmation does not stand for removing ${name}.` }, { status: 409 });

      removalConfirmations.delete(confirmation);
      unitRepositories.delete(name);
      agencyRepositories.delete(name);

      return new Response(null, { status: 204 });
    }
    // A repository's change is answered as the agency keeps it, nothing kept past the answer but a unit's own
    // repository's, which stands changed; an umbrella left with a node checkout is refused as the agency refuses it.
    if (/^\/repositories\/[^/]+$/.test(path) && request.method === "PATCH") {
      const name = decodeURIComponent(path.slice("/repositories/".length));
      const held = heldRepositories().find((one) => one.name === name) ?? unitRepositories.get(name);

      if (held === undefined) return Response.json({ code: "not-found", error: `There is no repository ${name}.` }, { status: 404 });

      const changed = { ...held, ...((await request.json()) as Record<string, unknown>) };
      const nodeCheckouts = (held.checkouts as { kind: string }[]).some((one) => one.kind === "node");

      if (changed.umbrella === true && nodeCheckouts) {
        return Response.json({ code: "umbrella", error: "An umbrella takes no node checkouts.", field: "umbrella" }, { status: 400 });
      }

      if (unitRepositories.has(name)) unitRepositories.set(name, changed);

      return Response.json(changed);
    }
    if (path === "/repositories") {
      const said = ownerAsked(request);
      const rows = [...heldRepositories(), ...unitRepositories.values()];

      if (said.account !== null) return Response.json({ items: rows.filter((one) => one.ownerAccount === said.account), more: false });

      if (said.unit !== null) {
        const below = await unitSpan(said.unit, said.subtree, request);

        return Response.json({ items: rows.filter((one) => below.has(one.ownerUnit as number)), more: false });
      }

      return Response.json({ items: rows.map((row) => filedUnderAdministrator(row, request)), more: false });
    }
    if (path === "/slots") {
      // The worker's runs, each on the agent of the role it was let in on: a job's, which opens by the job's run, and
      // one its asker named the work of. The seeker's run is one no job carries, named by what it was asked to do. The
      // worker keeps one slot more by a reservation.
      const runs = (name: string): Record<string, unknown>[] =>
        name === "worker"
          ? [
              { token: "slot-a", role: "worker", path: "/srv/checkouts/repo-a", provider: "claude-code", model: "claude-opus-5-5", source: "job", since: Date.now() - 90_000, runName: "job-7", session: null, jobId: 7, title: "Item 12", agent: "worker-01" },
              { token: "slot-b", role: "worker", path: "/srv/checkouts/repo-a-w2", provider: "claude-code", model: "claude-opus-5-5", source: "ask", since: Date.now() - 30_000, runName: "ask-b", session: null, jobId: null, title: "Look into a thing", agent: "worker-02" }
            ]
          : name === ASKED_RUN.role
            ? [
                { token: "slot-c", role: ASKED_RUN.role, path: "/srv/scratch", provider: "claude-code", model: "claude-opus-5-5", source: "ask", since: ASKED_RUN.since, runName: ASKED_RUN.run, session: null, jobId: null, title: ASKED_RUN.title, agent: ASKED_RUN.agent }
              ]
            : [];

      return Response.json({ items: ROLES.map((one) => ({ role: one.name, maxConcurrent: one.maxConcurrent, active: one.running, reserved: one.name === "worker" ? 1 : 0, waiting: one.waiting, runs: runs(String(one.name)) })) });
    }
    // The rooms a supervisor spoke in.
    if (/^\/supervisors\/[^/]+\/rooms$/.test(path)) {
      return Response.json({
        items: [
          { roomId: OWNER_CHAT, runs: 12, lastRunId: 41, lastRunUnit: "chat-41", lastStartedAt: Date.now() - 120_000, lastFinishedAt: Date.now() - 100_000 },
          { roomId: UNREAD_CHAT, runs: 3, lastRunId: 38, lastRunUnit: "chat-38", lastStartedAt: Date.now() - 3_600_000, lastFinishedAt: Date.now() - 3_590_000 }
        ],
        more: false
      });
    }
    if (/^\/supervisors\/[^/]+$/.test(path)) {
      const name = decodeURIComponent(path.slice("/supervisors/".length));

      if (request.method !== "PATCH" && name === OWN_BMO && ownBmoAccount !== null) {
        return Response.json(supervisor(OWN_BMO, `${OWN_BMO_PERSON} Dear`, { ownerAccount: ownBmoAccount }));
      }

      return request.method === "PATCH" ? await changeSupervisor(name, request) : Response.json(heldSupervisor(name, request));
    }
    if (/^\/supervisors\/[^/]+\/road$/.test(path)) {
      const name = decodeURIComponent(path.slice("/supervisors/".length, -"/road".length));

      const { provider, model, effort, thinking } = heldSupervisor(name);
      // The room-scope supervisor's road cannot take a send now; the default answerer's can.
      const closed = name === "agent-c";

      return Response.json({ supervisor: name, provider, model, effort, thinking, answers: !closed, reason: closed ? "The provider's quota is spent." : null });
    }
    if (path === "/nodes") {
      return Response.json({
        items: [
          { name: "node-a", label: "Node A", kind: "ssh", role: null, state: "connected", checkedAt: null, takesJobs: true, jobsRefusal: null },
          { name: "node-b", label: "Node B", kind: "ssh", role: null, state: "connected", checkedAt: null, takesJobs: true, jobsRefusal: null },
          { name: "node-c", label: "Node C", kind: "jake", role: null, state: "connected", checkedAt: null, takesJobs: false, jobsRefusal: "A node reached through a hub has no SSH route." }
        ],
        more: false
      });
    }
    if (path === "/providers" && guideAdministrator !== null && request.headers.get("owner-key") === guideAdministrator) {
      return Response.json({
        items: [
          provider("claude-code", "Claude Code"),
          provider("deepseek", "DeepSeek", { gateway: true, ownersEngine: false, reason: "The key is not set.", reasonCode: "deepseek-key-unset", keyFile: "deepseek.key" }),
          provider("registered", "Registered models", { registered: true, gateway: true, reason: "No registration is offered.", reasonCode: "registered-none" })
        ],
        more: false
      });
    }
    if (path === "/providers" && request.method === "POST") {
      const body = (await request.json()) as Record<string, unknown>;

      if (["claude-code", "deepseek", "registered"].includes(String(body.name)) || customProviders.has(String(body.name))) {
        return Response.json({ code: "provider-name-taken", error: "another provider holds the name" }, { status: 409 });
      }

      const refused = customRefusal(body);

      if (refused !== null) return refused;

      const made = customProvider(body, null);

      customProviders.set(String(made.name), made);

      return Response.json(made, { status: 201 });
    }
    const peakNamed = /^\/providers\/([^/]+)\/peak-hours(?:\/(\d+))?$/.exec(path);

    if (peakNamed !== null) {
      const name = decodeURIComponent(peakNamed[1]!);
      const held = peakHours.get(name) ?? [];
      const id = Number(peakNamed[2] ?? 0);

      if (request.method === "DELETE") {
        peakHours.set(name, held.filter((one) => one.id !== id));

        return new Response(null, { status: 204 });
      }

      const body = (await request.json()) as Record<string, unknown>;
      const window = peakWindow(body, request.method === "POST" ? ++peakIds : id);

      peakHours.set(name, request.method === "POST" ? [...held, window] : held.map((one) => (one.id === id ? window : one)));

      return Response.json(window, { status: request.method === "POST" ? 201 : 200 });
    }
    const customNamed = /^\/providers\/([^/]+)$/.exec(path);

    if (customNamed !== null && (request.method === "PATCH" || request.method === "DELETE")) {
      const name = decodeURIComponent(customNamed[1]!);
      const held = customProviders.get(name);

      if (held === undefined) {
        if (request.method === "PATCH") {
          const body = (await request.json()) as Record<string, unknown>;

          if (Object.keys(body).some((field) => field !== "enabled" && field !== "workspace")) return Response.json({ code: "built-in", error: "a built-in provider is switched alone" }, { status: 409 });

          return Response.json(provider(name, name, body));
        }

        return Response.json({ code: "built-in", error: "a built-in provider is never removed" }, { status: 409 });
      }
      if (request.method === "DELETE") {
        customProviders.delete(name);

        return new Response(null, { status: 204 });
      }

      const body = (await request.json()) as Record<string, unknown>;
      const refused = customRefusal({ protocol: held.protocol, ...body, addresses: body.addresses ?? held.addresses });

      if (refused !== null) return refused;

      const changed = customProvider(body, held);

      customProviders.set(name, changed);

      return Response.json(changed);
    }
    if (path === "/providers") {
      return Response.json({
        items: [
          ...[
          provider("claude-code", "Claude Code", { takesAdvisor: true, advisorWords: ["fable", "opus", "sonnet"], takesSubagentModel: true, subagentModelWords: ["haiku", "opus", "sonnet"] }),
          provider("deepseek", "DeepSeek", {
            gateway: true,
            ownersEngine: false,
            quota: { left: null, window: null, balance: 12.5, currency: "USD", balanceSeenAt: Math.floor(LINE_AT / 1000) - 120, requests: { used: 12, limit: 1_000, left: 988, scope: "free-models" }, resetsAt: null }
          }),
          provider("registered", "Registered models", { registered: true, gateway: true, lines: ["chat", "worker"], quota: null })
          ],
          ...customProviders.values()
        ].map((one) => ({ ...one, peakHours: peakHours.get(String(one.name)) ?? [] })),
        more: false
      });
    }
    const offered = /^\/provider-models\/([^/]+)$/.exec(path);

    if (offered !== null) {
      const named = decodeURIComponent(offered[1]!);
      const ids = named === "registered" ? ["model-a"] : named === "deepseek" ? ["deepseek-v4-pro", "deepseek-flash"] : ["claude-opus-5-5", "claude-sonnet-5"];

      // What each model declares: the registration and the road's members their thinking and ceiling, the Claude CLI's
      // catalogue none.
      const declared = (at: number) => (named === "claude-code" ? { thinking: null, answerTokens: null } : { thinking: at === 0, answerTokens: 32_768 });

      return Response.json({ provider: named, models: ids.map((id, at) => ({ id, efforts: [], free: false, inService: at === 0, ...declared(at) })), staleReadAt: null });
    }
    // A session's reset asked (the agency's docs/api.md, 「Sessions」): agent-a holds its one session, any other agent
    // none, refused about the field `session`; an ask naming no asker is refused (tests/browser/session-acts.test.ts).
    if (path === "/session-reset" && request.method === "POST") {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

      if (typeof body.by !== "string") return Response.json({ code: "bad-request", error: "a reset names who asked" }, { status: 400 });
      if (body.agent !== "agent-a") return Response.json({ error: "no session of that agent", field: "session" }, { status: 400 });

      return Response.json({ id: "agent-a", agentName: "agent-a", scope: "agent", roomId: null, provider: "claude-code", model: "claude-opus-5-5", place: null, generation: 2, holder: null, prefixChangeReason: null, options: {}, context: null, foldsItself: false, supervisor: "agent-a", role: null });
    }
    if (path === "/sessions" || path === "/runs") {
      const mine = activity.account !== 0 && new URL(request.url).searchParams.get("agentName") === ACTIVITY_AGENT;

      return Response.json({ items: mine ? [path === "/runs" ? activityRun() : activitySession()] : [], more: false });
    }
    if (path === "/jobs") return Response.json({ items: [], more: false });
    if (path === "/log-lines") return Response.json({ items: [], more: false });
    if (path === "/prompt-documents") return Response.json({ items: [], more: false });

    if (path === "/events") return silentStream();
    if (path === "/credentials" && request.method === "GET") return Response.json(credentialsAnswer(request));
    const credentialRoad = /^\/role-agents\/([^/]+)\/roads\/(\d+)$/.exec(path);

    if (credentialRoad !== null && request.method === "PATCH" && decodeURIComponent(credentialRoad[1]!) === CREDENTIAL_AGENT) {
      const road = credentialRoads[Number(credentialRoad[2])];
      const { account } = (await request.json()) as { account?: string | null };
      const named = (credentialsAnswer(request).items as { reference: string; provider: string }[]).some((one) => one.reference === account && one.provider === road?.provider);

      if (road === undefined) return notFound();
      if (account !== undefined && account !== null && !named) return Response.json({ code: "unprocessable-entity", error: "account: a credential the row's owner may name", field: "account" }, { status: 422 });
      if (account !== undefined) road.account = account;

      return Response.json({ name: CREDENTIAL_AGENT, roads: credentialRoads });
    }
    if (path === "/fallback" && personAsking(request) !== null) {
      const person = personAsking(request)!;

      // A person reads no slot of the platform's, and their own logins alone.
      return Response.json({
        ...usageFallback(),
        active: null,
        accounts: ownLogins(person).map((one, at) => ({ id: one.id, name: one.name, place: at + 1, enabled: true, credentialKind: "directory", credentialPath: `/srv/claude/${one.id}`, login: "standing", loginEndsAt: null, restUntil: null, userId: Number(person) }))
      });
    }
    if (path === "/fallback" && guideAdministrator !== null && request.headers.get("owner-key") === guideAdministrator) return Response.json({ ...usageFallback(), accounts: [] });
    if (path === "/fallback") return Response.json(usageFallback());
    if (path === "/gateway-members") return Response.json(gatewayMembers());
    if (path === "/accounts") return Response.json(usageAccounts(personAsking(request)));
    if (path === "/usage") return Response.json({ groups: [] });
    if (path === "/settings" && request.method === "PATCH") {
      const body = (await request.json()) as Record<string, unknown>;

      const refused = Object.entries(body).find(([field, value]) => {
        const figure = FIGURE_SETTINGS[field];

        if (figure === undefined) return typeof value === "string" && value.startsWith("refused-");
        return value !== null && !(Number.isSafeInteger(value) && (value as number) >= figure.least);
      });

      if (refused) return Response.json({ code: "bad-request", error: `${refused[0]} is refused`, field: refused[0] }, { status: 400 });

      for (const [field, value] of Object.entries(body)) {
        agencySettings[field] = value === null && field in FIGURE_SETTINGS ? FIGURE_SETTINGS[field]!.byDefault : value;
      }
    }
    if (path === "/settings") return Response.json(agencySettings);

    if (path === "/models" && request.method === "GET") {
      const said = ownerAsked(request);
      const rows = [...models.values()];

      if (said.account !== null) return Response.json({ items: rows.filter((one) => one.ownerAccount === said.account), more: false });

      if (said.unit !== null) {
        const below = await unitSpan(said.unit, said.subtree, request);

        return Response.json({ items: rows.filter((one) => below.has(one.unit as number)), more: false });
      }

      return Response.json({ items: rows, more: false });
    }

    if (path === "/models" && request.method === "POST") {
      const body = (await request.json()) as { name?: string; model?: string; unit?: number | null; ownerAccount?: number | null };
      const asked = body.name ?? "";
      const split = asked.indexOf("::");
      const name = split === -1 ? asked : asked.slice(split + 2);
      const key = split === -1 ? `registered::${asked}` : asked;

      if (models.has(name)) return Response.json({ code: "conflict", error: "a model is already registered" }, { status: 409 });

      const made = { key, name, provider: "registered", model: body.model ?? "", cardService: null, roleFiles: false, tier: null, healthy: false, lastAnsweredAt: null, usedBy: [], unit: body.unit ?? null, ownerAccount: body.ownerAccount ?? null };

      models.set(name, made);

      return Response.json(made, { status: 201 });
    }

    // A registration changed as the agency changes it: its model and, where the body names one, its label, a label
    // another registration is shown by or named, case aside, refused 400 under `label` (the agency's
    // `docs/own-llm.md`, 「What a registration holds」). The list answers the label it keeps.
    const modelChanged = /^\/models\/([^/]+)$/.exec(path);

    if (modelChanged !== null && request.method === "PATCH") {
      const asked = decodeURIComponent(modelChanged[1]!);
      const name = asked.includes("::") ? asked.slice(asked.indexOf("::") + 2) : asked;
      const held = models.get(name);

      if (held === undefined) return notFound();

      const body = (await request.json()) as { model?: string | null; label?: string | null };
      const label = typeof body.label === "string" ? body.label : null;
      const alike = (one: Record<string, unknown>): boolean => one.name === label?.toLowerCase() || (typeof one.label === "string" && one.label.toLowerCase() === label?.toLowerCase());

      if (label !== null && [...models.values()].some((one) => one !== held && alike(one))) return Response.json({ error: "another registration reads alike", field: "label" }, { status: 400 });
      if (typeof body.model === "string" && body.model !== "") held.model = body.model;
      if (label !== null) held.label = label;

      return Response.json(held);
    }

    // A registration's one address set, as the start guide sets a local AI's.
    const addressed = /^\/models\/([^/]+)\/addresses\/([^/]+)$/.exec(path);

    if (addressed !== null && request.method === "PUT") {
      const asked = decodeURIComponent(addressed[1]!);
      const held = models.get(asked.includes("::") ? asked.slice(asked.indexOf("::") + 2) : asked);

      return held === undefined ? notFound() : Response.json(held);
    }

    const one = /^\/models\/([^/]+)$/.exec(path);

    if (one !== null) {
      const name = decodeURIComponent(one[1]!);
      const held = models.get(name);

      if (held === undefined) return notFound();

      if (request.method === "PATCH") {
        const body = (await request.json()) as { model?: string };

        models.set(name, { ...held, model: body.model ?? held.model });

        return Response.json(models.get(name));
      }

      if (request.method === "DELETE") {
        models.delete(name);

        return new Response(null, { status: 204 });
      }
    }

    if (path === "/model-catalogue" && request.method === "GET") return Response.json(catalogueView());

    if (path === "/model-catalogue" && request.method === "POST") {
      const body = (await request.json()) as Record<string, unknown>;
      const name = String(body.name ?? "");

      if (body.action === "save") entries.set(name, { ...catalogueEntry(name, String(body.engine ?? "engine-a"), String(body.registration ?? "model-a")), ...body, name });
      if (body.action === "remove") entries.delete(name);
      if (body.action === "use") {
        uses.push({ id: uses.length + 1, entry: name, engine: entries.get(name)?.engine ?? "engine-a", chosenBy: "tester", startedAt: Math.floor(Date.now() / 1000), endedAt: Math.floor(Date.now() / 1000), state: "done", step: null, reason: null, log: null, logTail: [] });
      }

      return Response.json(catalogueView());
    }

    return null;
  },
  JOB: (path, request) => {
    if (path === "/events") return silentStream();
    // A member's own item, one for each account a board asks after by its `account` label, read whole by its number
    // too, so the TODO panel of a member stands on the items their own supervisors filed (docs/web.md, the TODO
    // panel's section).
    const label = path === "/items" ? new URL(request.url).searchParams.get("label") : null;
    const account = /^account=(\d+)$/.exec(label ?? "")?.[1];

    if (account !== undefined) return Response.json({ items: [ownItem(Number(account))], more: false });

    const ownNumber = /^\/items\/(\d+)$/.exec(path)?.[1];

    if (ownNumber !== undefined && Number(ownNumber) > OWN_ITEM_BASE) return Response.json(ownItem(Number(ownNumber) - OWN_ITEM_BASE));

    // The state-word fixtures stand on the board and open on the item's page only while a run names its mode file
    // (tests/browser/todo-state-word.test.ts); every other run of the console sees the empty queue it knows.
    if (MODE_FILE !== null) {
      const stateWord = /^\/items\/(\d+)$/.exec(path)?.[1];
      const stateWordNote = /^\/items\/(\d+)\/(notes|reports|reviews)$/.exec(path);

      if (stateWord !== undefined && stateWordNote === null) {
        const found = STATE_WORD_ITEMS.find((one) => one.id === Number(stateWord));

        if (found !== undefined) return Response.json(found);
      } else if (stateWordNote !== null) {
        // The board reads each row's notes, reports and review; the fixtures have nothing written on them.
        return Response.json({ items: [], more: false });
      } else if (path === "/items" && new URL(request.url).searchParams.get("label") === null && new URL(request.url).searchParams.get("ids") === null) {
        return Response.json({ items: STATE_WORD_ITEMS, more: false });
      }
    }

    if (path === "/items" || path === "/questions" || path === "/queues") return Response.json({ items: [], more: false });
    if (path === "/queue/holds") return Response.json({ paused: false });

    return null;
  },
  RECEIVER: async (path, request) => {
    const now = Date.now();
    const refused = await privateRefusal(path, request);

    if (refused !== null) return refused;
    // One room: the owner's, with nothing said in it. Its moments are the receiver's milliseconds. Every room built
    // from it stands on the listen list, so each stands in the room list as an added room.
    const room = {
      id: OWNER_CHAT, title: null, messageCount: 0, lastMessageAt: null, pinned: false, senders: [],
      supervisors: [], registered: true, workRoom: OWNER_CHAT, added: false, listened: true
    };
    // Another account's private room with its own BMO, two lines said in it, which the administrator reads alone.
    const privateRoom = {
      ...room, id: PRIVATE_CHAT, title: "private-room", ownerRoom: false, workRoom: PRIVATE_CHAT, supervisors: ["agent-c"], messageCount: 2,
      lastMessageAt: LINE_AT - 300
    };
    // The reader's own room with their BMO, on the record alone and answered by their own BMO alone, for the room
    // screen's separate conversation (tests/browser/room-overlay.test.ts).
    const overlayRoom = { ...room, id: OVERLAY_CHAT, title: "own-bmo-room", ownerRoom: false, workRoom: OVERLAY_CHAT, supervisors: ["overlay-bmo"] };
    const privateLine = [
      { id: 1, room: PRIVATE_CHAT, senderId: 8, senderName: "person-c", sentAt: LINE_AT - 600, text: "a word of my own", imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: "record", files: [] },
      { id: 2, room: PRIVATE_CHAT, senderId: null, senderName: "Agent C", agentName: "agent-c", sentAt: LINE_AT - 300, text: "an answer to it", imagePath: null, replyToMessageId: null, answerSeconds: 2, round: null, album: null, via: "record", files: [] }
    ];

    // A second room, whose line grows while it is first read: asked for its newest message it answers the first,
    // and past that one it answers two more, so a reader meeting it for the first time is two behind. Its ids run
    // past 2^53 (UNREAD_LINE) and are written as the exact digits a receiver writes.
    const behind = { ...room, id: UNREAD_CHAT, title: "unread-room", ownerRoom: false, workRoom: UNREAD_CHAT, lastMessageAt: LINE_AT - 1_000 };
    const said = (id: string, at: number) => ({
      id: rawNumber(id), room: UNREAD_CHAT, senderId: 7, senderName: "person-b", sentAt: LINE_AT - 3_000 + at * 1_000, text: `words ${at + 1}`,
      imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: []
    });
    const line = UNREAD_LINE.map((id, at) => ({ id, message: said(id, at) }));
    const recorded = { ...room, id: RECORD_CHAT, title: "record-room", ownerRoom: false, workRoom: RECORD_CHAT, lastMessageAt: LINE_AT - 4_000 };
    const kept = (id: number, sentAt: number, over: Record<string, unknown>) => ({
      id, room: RECORD_CHAT, senderId: 1, senderName: "owner", sentAt, text: `record ${id}`, imagePath: null, replyToMessageId: null,
      answerSeconds: null, round: null, album: null, via: "record", files: [], ...over
    });
    // What the record keeps done to its messages: a pin and two reactions, the owner's own among them, an edit, and a
    // delete that cleared the words and kept the row.
    const record = [
      kept(-1, LINE_AT - 6_000, { pinnedAt: LINE_AT - 500, reactions: [{ emoji: "\u{1F44D}", by: "1" }, { emoji: "\u{1F44D}", by: "agent-a" }] }),
      kept(-2, LINE_AT - 5_000, { senderId: null, senderName: "Agent A", agentName: "agent-a", answerSeconds: 3, editedAt: LINE_AT - 4_500 }),
      kept(-3, LINE_AT - 4_000, { text: "", deletedAt: LINE_AT - 3_000 })
    ];

    // The receiver's stream stands open and says nothing but the presence it tells as it opens (the presence fixture), so
    // a tab's stream stays open and carries the console's own words between the units' silences.
    if (path === "/events") return silentStream(presence.frames);
    // The signed-in person's own private room, found as anyone's is.
    if (/^\/accounts\/\d+\/private-room$/.test(path)) return Response.json({ account: Number(path.split("/")[2]), room: OWNER_CHAT });
    // The record identity every signed-in person speaks under on the record road: the one sender the browser tests stand
    // as their own words, so their messages stand on the right.
    if (/^\/accounts\/\d+\/identity$/.test(path) && request.method === "PUT") return Response.json({ account: Number(path.split("/")[2]), sender: OWNER_SENDER });
    if (path === "/live") return Response.json({ at: now, compacting: [], queued: [], rounds: [] });
    // The pictures account's linked sender stood in this room, which is what lets that account read it (docs/web.md,
    // 「Access」).
    const media = { ...room, id: MEDIA_CHAT, title: "media-room", ownerRoom: false, workRoom: MEDIA_CHAT, lastMessageAt: LINE_AT - 500, senders: [PICTURES_SENDER] };
    const shown = (id: number, over: Record<string, unknown>) => ({
      id, room: MEDIA_CHAT, senderId: 7, senderName: "person-b", sentAt: LINE_AT - 4_000 + id, text: "", imagePath: null,
      replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: [], ...over
    });
    // A person's words carrying every formatting entity the room screen draws, as the chat service handed them in
    // the metadata: the inline styles, a spoiler, a text link and a bare auto link on one line (8), a pre with its
    // language on another (9), and a plain and an expandable quote on a third (10). Offsets are UTF-16 code units
    // into the metadata's own words, which stand at the head of the stored text here (base 0).
    const inlineWords = "bold italic under strike code docs secret https://plain.example end";
    const inlineEntities = formatEntities(inlineWords, [
      ["bold", "bold"], ["italic", "italic"], ["under", "underline"], ["strike", "strikethrough"], ["code", "code"],
      ["docs", "text_link", { url: "https://example.org/format" }], ["secret", "spoiler"]
    ]);
    const preWords = "before\nlet x = 1\ny = 2\nafter";
    const preEntities = formatEntities(preWords, [["let x = 1\ny = 2", "pre", { language: "python" }]]);
    const quoteWords = "lead\nquoted one\nquoted two\nfold head\nfold second\nfold third\nfold fourth\ntrail";
    const quoteEntities = formatEntities(quoteWords, [
      ["quoted one\nquoted two", "blockquote"], ["fold head\nfold second\nfold third\nfold fourth", "expandable_blockquote"]
    ]);
    // The words of a message carrying inline URL buttons under them (33).
    const buttonWords = "words with links under them";
    // A long message with an expandable quote between its words and a long closing paragraph (34).
    const foldedWords = Array.from({ length: 8 }, (_, at) => `held line ${at + 1} of the part that folds away`).join("\n");
    const longWords = `the opening words of a long note\nwritten over two lines\n${foldedWords}\nand a closing paragraph that runs on well past one line of the bubble, word after word, so that it wraps several times and its last line comes to stand beside the time it was sent at the foot of the bubble.`;
    // A note whose words end with an expandable quote (35), so the quote's fold mark stands where the time does.
    const foldedEnd = Array.from({ length: 5 }, (_, at) => `held line ${at + 1} of the part that folds away`).join("\n");
    const endingWords = `a short note that ends in its quote\n${foldedEnd}`;
    // A note whose words end with a code block (36), so the time stands in a row under the block.
    const codeEnd = "let x = 1\ny = 2";
    const codeWords = `a short note that ends in its code\n${codeEnd}`;
    const mediaLine = [
      ...[1, 2, 3].map((id) => shown(id, { album: 1, imagePath: `images/${MEDIA_CHAT}/${id}.jpg` })),
      shown(4, { kind: "sticker", files: [{ kind: "sticker", source: "sticker-1.tgs", storedPath: "kept", collectedAt: LINE_AT }] }),
      shown(5, { files: [{ kind: "animation", source: "video.mp4", storedPath: "kept", collectedAt: LINE_AT }] }),
      shown(7, { text: "words deleted on the messenger", deletedAt: LINE_AT - 100 }),
      shown(40, { text: "[Photo]", imagePath: `images/${MEDIA_CHAT}/40.jpg`, deletedAt: LINE_AT - 90 }),
      shown(6, { text: "reacted to", reactions: [{ emoji: "\u{1F44D}", by: "1" }, { emoji: "\u{1F44D}", by: "7" }, { emoji: "\u{2764}\u{FE0F}", by: "8" }] }),
      shown(8, { text: inlineWords }),
      shown(9, { text: preWords }),
      shown(10, { text: quoteWords }),
      shown(33, { text: buttonWords }),
      shown(34, { text: longWords }),
      shown(35, { text: endingWords }),
      shown(36, { text: codeWords }),
      ...[11, 12].map((id) => shown(id, { text: id === 11 ? "a caption under the video" : "", files: [{ kind: "video", source: VIDEOS[id]!.name, storedPath: "kept", collectedAt: LINE_AT }] })),
      ...[13, 14, 15].map((id) => {
        const file = FILE_LINES[id]!;

        return shown(id, {
          text: id === 13 ? "the notes from the review" : "",
          files: [{ kind: file.kind, source: file.name, storedPath: file.kept ? "kept" : null, collectedAt: LINE_AT }]
        });
      }),
      // A person's link and the reader's own, each to a page the stand-in serves at its own address.
      shown(30, { text: `the page ${new URL(request.url).origin}/link-page is worth a look` }),
      shown(31, { text: `${new URL(request.url).origin}/link-page/plain`, senderId: PICTURES_SENDER, senderName: "pictures" }),
      // A link inside words long enough to widen the bubble past the card's least width.
      shown(32, {
        text: `a longer note about the page, running on well past the width a card asks for on its own, ${new URL(request.url).origin}/link-page/plain and then some words after it`
      }),
      ...SQUARE_PICTURES.map((id) => shown(id, {
        text: "a caption under the picture, long enough to wrap onto several lines in a bubble as wide as its picture", imagePath: `images/${MEDIA_CHAT}/${id}.jpg`,
        ...(id === 17 ? { senderId: PICTURES_SENDER, senderName: "pictures" } : {})
      }))
    ];
    const formats: Record<number, { text: string; entities: Record<string, unknown>[]; buttons?: { text: string; url: string }[] }> = {
      8: { text: inlineWords, entities: inlineEntities },
      9: { text: preWords, entities: preEntities },
      10: { text: quoteWords, entities: quoteEntities },
      34: { text: longWords, entities: formatEntities(longWords, [[foldedWords, "expandable_blockquote"]]) },
      35: { text: endingWords, entities: formatEntities(endingWords, [[foldedEnd, "expandable_blockquote"]]) },
      36: { text: codeWords, entities: formatEntities(codeWords, [[codeEnd, "pre", { language: "python" }]]) },
      33: {
        text: buttonWords,
        entities: [],
        buttons: [
          { text: "the first page", url: "https://example.org/buttons/first" },
          { text: "a file button", url: "ftp://example.org/not-a-page" },
          { text: "the second page", url: "https://example.org/buttons/second" }
        ]
      }
    };

    if (path === `/rooms/${MEDIA_CHAT}/messages`) {
      const after = new URL(request.url).searchParams.get("after");

      return Response.json({ items: after === null ? mediaLine : mediaLine.filter((one) => one.id > Number(after)), more: false });
    }

    const mediaAsked = new RegExp(`^/rooms/${MEDIA_CHAT}/messages/(\\d+)(/[a-z]+)?(/\\d+)?$`).exec(path);

    if (mediaAsked !== null) {
      const id = Number(mediaAsked[1]);

      if (mediaAsked[2] === "/picture") return new Response(SQUARE_PICTURES.includes(id) ? SQUARE : TALL, { headers: { "content-type": "image/svg+xml" } });
      if (mediaAsked[2] === "/metadata") return Response.json({ metadata: id === 4 ? { sticker: { emoji: "\u{1F600}" } } : VIDEOS[id] ? { attachment: VIDEOS[id].shape } : (formats[id] ?? null) });
      if (mediaAsked[2] === "/files" && mediaAsked[3] === undefined) {
        const files = id === 4
          ? [{ place: 0, kind: "sticker", name: "sticker-1.tgs", size: STICKER.byteLength, type: "application/x-tgsticker", kept: true }]
          : id === 5 ? [{ place: 0, kind: "animation", name: "video.mp4", size: 4, type: "video/mp4", kept: true }]
          : VIDEOS[id] ? [{ place: 0, kind: "video", name: VIDEOS[id].name, size: VIDEOS[id].bytes.byteLength, type: "video/webm", kept: true }]
          : FILE_LINES[id] ? [{ place: 0, ...FILE_LINES[id] }] : [];

        return Response.json({ items: files, more: false });
      }
      if (mediaAsked[2] === "/files" && VIDEOS[id]) return new Response(VIDEOS[id].bytes, { headers: { "content-type": "video/webm" } });
      if (mediaAsked[2] === "/files") return new Response(id === 4 ? STICKER : new Uint8Array(4), { headers: { "content-type": id === 4 ? "application/x-tgsticker" : "video/mp4" } });

      return Response.json(mediaLine.find((one) => one.id === id) ?? mediaLine[0]);
    }

    const stickerRoom = { ...room, id: STICKER_CHAT, title: "sticker-room", ownerRoom: false, workRoom: STICKER_CHAT, lastMessageAt: LINE_AT - 400 };
    const stickerLine = [1, 2, 3, 4, 5, 6, 7, 8, GATHERING_STICKER].map((id) => ({
      id, room: STICKER_CHAT, sentAt: LINE_AT - 3_000 + id, kind: id === GATHERING_STICKER ? null : "sticker",
      ...(id === 7 ? { senderId: STICKERS_SENDER, senderName: "stickers" } : { senderId: 7, senderName: "person-b" }),
      text: id === 5 ? "words sent with the emoticon" : id === 7 ? "ok" : id === GATHERING_STICKER ? `[Sticker ${GATHERING_EMOJI}]` : "", imagePath: EMOTICON_MESSAGES.includes(id) ? `images/${STICKER_CHAT}/${id}.webp` : null,
      replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null,
      files: STICKER_FILES[id] ? [{ kind: "sticker", source: STICKER_FILES[id].name, storedPath: "kept", collectedAt: LINE_AT }] : []
    }));

    if (path === `/rooms/${STICKER_CHAT}/messages`) {
      const after = new URL(request.url).searchParams.get("after");

      return Response.json({ items: after === null ? stickerLine : stickerLine.filter((one) => one.id > Number(after)), more: false });
    }

    const stickerAsked = new RegExp(`^/rooms/${STICKER_CHAT}/messages/(\\d+)(/[a-z]+)?(/\\d+)?$`).exec(path);

    if (stickerAsked !== null) {
      const id = Number(stickerAsked[1]);
      const file = STICKER_FILES[id];

      if (stickerAsked[2] === "/picture") return new Response(EMOTICON, { headers: { "content-type": "image/webp" } });
      if (stickerAsked[2] === "/metadata") {
        return Response.json({ metadata: id === GATHERING_STICKER ? { text: "", entities: [], sticker: { emoji: GATHERING_EMOJI, is_animated: true, is_video: false } } : null });
      }
      if (stickerAsked[2] === "/files" && stickerAsked[3] === undefined) {
        return Response.json({ items: file ? [{ place: 0, kind: "sticker", name: file.name, size: file.bytes.byteLength, type: file.type, kept: true }] : [], more: false });
      }
      if (stickerAsked[2] === "/files" && file) return new Response(file.bytes, { headers: { "content-type": file.type } });

      return Response.json(stickerLine.find((one) => one.id === id) ?? stickerLine[0]);
    }

    // The session-acts and stickers accounts each have a linked sender standing in this room, which lets them
    // read it (docs/web.md, 「Access」).
    const loneRoom = { ...room, id: LONE_CHAT, title: "pictures-room", ownerRoom: false, workRoom: LONE_CHAT, lastMessageAt: LINE_AT - 300, senders: [SESSION_SENDER, STICKERS_SENDER] };
    const loneLine = Object.entries(LONE_PICTURES).map(([key, lone]) => {
      const id = Number(key);

      return {
        id, room: LONE_CHAT, sentAt: LINE_AT - 2_000 + id, kind: null,
        ...(lone.senderId === undefined ? { senderId: 7, senderName: "person-b" } : { senderId: lone.senderId, senderName: "stickers" }),
        text: lone.text, imagePath: lone.picture === undefined ? null : `images/${LONE_CHAT}/${id}.svg`,
        replyToMessageId: lone.replyTo ?? null, answerSeconds: null, round: null, album: null, via: null,
        files: lone.filed !== undefined
          ? [{ kind: lone.filed.kind, source: lone.filed.name, storedPath: "kept", collectedAt: LINE_AT }]
          : lone.animation === undefined ? [] : [{ kind: "animation", source: "gif.mp4", storedPath: "kept", collectedAt: LINE_AT }]
      };
    });

    // The record room is the default one-to-one room of agent-a; no other room is any supervisor's. Clearing a room's
    // record answers what went, and a console that asked it said the room cleared (tests/browser/session-acts.test.ts).
    const ownRoomOf = /^\/rooms\/(-?\d+)\/own-room$/.exec(path);

    if (ownRoomOf !== null && request.method === "GET") return Response.json({ supervisor: Number(ownRoomOf[1]) === RECORD_CHAT ? "agent-a" : null });
    if (request.method === "DELETE" && /^\/rooms\/-?\d+\/messages$/.test(path)) return Response.json({ messages: 1, files: 0 });
    if (path === `/rooms/${LONE_CHAT}/messages`) {
      const after = new URL(request.url).searchParams.get("after");

      return Response.json({ items: after === null ? loneLine : loneLine.filter((one) => one.id > Number(after)), more: false });
    }

    const loneAsked = new RegExp(`^/rooms/${LONE_CHAT}/messages/(\\d+)(/[a-z]+)?(/\\d+)?$`).exec(path);

    if (loneAsked !== null) {
      const id = Number(loneAsked[1]);
      const lone = LONE_PICTURES[id];

      if (loneAsked[2] === "/picture" && lone?.picture !== undefined) return new Response(lone.picture, { headers: { "content-type": "image/svg+xml" } });
      if (loneAsked[2] === "/picture") return Response.json({ code: "not-found", error: "no picture is kept" }, { status: 404 });
      if (loneAsked[2] === "/metadata") {
        const shape = lone?.filed?.kind === "video" ? VIDEOS[11]!.shape : lone?.animation;

        return Response.json({ metadata: shape === undefined ? null : { attachment: shape } });
      }
      if (loneAsked[2] === "/files" && loneAsked[3] === undefined) {
        if (lone?.filed !== undefined) {
          const type = lone.filed.kind === "video" ? "video/webm" : "video/mp4";

          return Response.json({ items: [{ place: 0, kind: lone.filed.kind, name: lone.filed.name, size: VIDEOS[11]!.bytes.byteLength, type, kept: true }], more: false });
        }

        return Response.json({ items: lone?.animation === undefined ? [] : [{ place: 0, kind: "animation", name: "gif.mp4", size: VIDEOS[11]!.bytes.byteLength, type: "video/webm", kept: true }], more: false });
      }
      if (loneAsked[2] === "/files") return new Response(VIDEOS[11]!.bytes, { headers: { "content-type": "video/webm" } });

      return Response.json(loneLine.find((one) => one.id === id) ?? loneLine[0]);
    }

    const listed = { ...room, id: NUMBERED_CHAT, title: "numbered-room", ownerRoom: false, listened: false, workRoom: NUMBERED_CHAT, lastMessageAt: LINE_AT - 100, messageCount: 1, senders: [1], added: numbered.added };

    // The one chat service rooms are added from, listing its account's rooms and the contacts of the account a listing
    // names, starting a one-to-one, finding people by name and reading a room's past back; and a second that does none of it, which the
    // rooms read back to their oldest line are on. The room's record stands first, as the receiver lists it, under its
    // own English label, which the console never shows.
    if (path === "/providers") {
      return Response.json({
        items: [
          { key: "record", label: "the room's record", can: ["text", "photo", "document"], listsRooms: false, listsContacts: false, startsChats: false, startsGroups: false },
          { key: "chat-a", label: "Chat A", can: ["text", "history"], listsRooms: true, listsContacts: true, startsChats: true, startsGroups: false, findsPeople: true },
          { key: "chat-b", label: "Chat B", can: ["text"], listsRooms: false, listsContacts: false, startsChats: false, startsGroups: false, fileBytes: CHAT_B_FILE_BYTES, signIn: { secret: "chat-b-sign-in", fields: ["login", "code", "token"] } }
        ],
        more: false
      });
    }
    if (path === "/providers/chat-a/rooms") {
      return Response.json({
        items: [
          { id: NUMBERED_CHAT, title: "numbered-room", kind: "group", privateTo: null, held: true, added: numbered.added, keep: roomKeeping.get(NUMBERED_CHAT) ?? null },
          { id: QUIET_CHAT, title: "quiet-room", kind: "group", privateTo: null, held: false, added: false, keep: roomKeeping.get(QUIET_CHAT) ?? null }
        ],
        more: false
      });
    }
    const keepingOf = /^\/providers\/(chat-a|chat-b)\/keeping$/.exec(path);
    if (keepingOf !== null) {
      const service = `${keepingOf[1]!}:${new URL(request.url).searchParams.get("account") ?? ""}`;

      if (request.method === "PUT") {
        const body = (await request.json()) as { keep?: unknown };

        if (typeof body.keep !== "boolean") return Response.json({ code: "bad-request", error: "keep is true or false." }, { status: 400 });
        serviceKeeping.set(service, body.keep);
      }

      return Response.json({ keep: serviceKeeping.get(service) ?? true });
    }
    const roomKeepingOf = /^\/rooms\/(-?\d+)\/keeping$/.exec(path);
    if (roomKeepingOf !== null && request.method === "PUT") {
      const room = Number(roomKeepingOf[1]);
      const body = (await request.json()) as { keep?: unknown };

      if (body.keep === null) roomKeeping.delete(room);
      else if (typeof body.keep === "boolean") roomKeeping.set(room, body.keep);
      else return Response.json({ code: "bad-request", error: "keep is true, false or null." }, { status: 400 });

      return Response.json({ keep: roomKeeping.get(room) ?? null });
    }
    // Its one contact is named by the account the listing was asked for, so a screen shows whose contacts it read.
    if (path === "/providers/chat-a/contacts") {
      const account = new URL(request.url).searchParams.get("accountId");

      return Response.json({ items: [{ id: 61, name: account === null ? "contact-of-service" : `contact-of-account-${account}`, kind: "person", roomId: null, held: false, added: false }], more: false });
    }
    // People beyond the contacts are found by name: two of the same name for "far-person", and nobody for any other
    // name.
    if (path === "/providers/chat-a/people") {
      const name = new URL(request.url).searchParams.get("name") ?? "";

      return Response.json({
        items: name === "far-person" ? [71, 72].map((id) => ({ id, name: "far-person", kind: "person", roomId: null, held: false, added: false })) : [],
        more: false
      });
    }
    if (path === "/rooms" && request.method === "POST") {
      const body = (await request.json()) as { roomId?: number };

      if (body.roomId !== NUMBERED_CHAT) return Response.json({ code: "room-unknown", error: "the service does not hold the room" }, { status: 409 });
      if (numbered.added) return Response.json({ code: "room-added", error: "the room is added" }, { status: 409 });
      numbered.added = true;

      return Response.json({ ...listed, added: true }, { status: 201 });
    }
    if (path === `/rooms/${NUMBERED_CHAT}` && request.method === "DELETE") {
      numbered.added = false;

      return Response.json({ goes: [], stays: [], pictures: [], settings: [], folders: [], warned: [], units: [], taken: [], cleared: [], holders: [], couldNot: [] });
    }
    const placeRoom = { ...room, id: PLACE_CHAT, title: "places-room", ownerRoom: false, workRoom: PLACE_CHAT, lastMessageAt: LINE_AT - 600 };
    const placeLine = [
      {
        id: 1, senderId: 7, senderName: "person-b", text: "[Live location] 37.5665, 126.978 https://maps.google.com/?q=37.5665,126.978",
        place: { latitude: 37.5665, longitude: 126.978, live: true }
      },
      {
        id: 2, senderId: PICTURES_SENDER, senderName: "pictures", text: "[Venue] A venue https://maps.google.com/?q=-33.8568,151.2153",
        place: { latitude: -33.8568, longitude: 151.2153, live: false, title: "A venue with a name long enough to wrap onto a second line of its card", address: "1 Example Street, Example District, Example City 00000" }
      }
    ].map((one) => ({ ...one, room: PLACE_CHAT, sentAt: LINE_AT - 600 + one.id, imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: [] }));

    if (path === `/rooms/${PLACE_CHAT}/messages`) {
      const after = new URL(request.url).searchParams.get("after");

      return Response.json({ items: after === null ? placeLine : placeLine.filter((one) => one.id > Number(after)), more: false });
    }

    // Every room the receiver reads carries whose private room it is.
    const ownBmoRoom = { ...room, id: OWN_BMO_CHAT, title: OWN_BMO_PERSON, ownerRoom: false, workRoom: OWN_BMO_CHAT, supervisors: [OWN_BMO], lastMessageAt: LINE_AT - 400 };
    const every = [room, listed, behind, recorded, media, stickerRoom, loneRoom, placeRoom, { ...room, id: HIGH_ROOM, title: "high-room", ownerRoom: false, workRoom: HIGH_ROOM, lastMessageAt: LINE_AT - 200 }, privateRoom, overlayRoom, inviteRoomListed(room), ownBmoRoom]
      .map((one) => ({ ...one, ...privacyOf(one.id) }));

    if (path === "/rooms") return Response.json({ items: every, more: false });
    // No account and no unit leads a room the stand-in reads, but the record room, which the room-info account leads.
    const led = /^\/rooms\/(-?\d+)\/leaders$/.exec(path);

    if (led !== null) {
      const id = Number(led[1]);

      if (!every.some((one) => one.id === id)) return Response.json({ code: "not-found", error: `no room ${id}` }, { status: 404 });

      const leader = id === RECORD_CHAT ? roomInfoAccount : id === LONE_CHAT ? sessionAccount : id === NUMBERED_CHAT ? sidebarAccount : null;

      return Response.json({ room: id, leaders: leader === null ? [] : [leader], units: [] });
    }
    // Nor has any account been let into one in the console, so the account service's let-in check reads no members; the
    // invite room keeps its own members, which its own stand-in answers below.
    const membered = /^\/rooms\/(-?\d+)\/accounts$/.exec(path);

    if (membered !== null && request.method === "GET" && Number(membered[1]) !== INVITE_ROOM) {
      const id = Number(membered[1]);

      if (!every.some((one) => one.id === id)) return Response.json({ code: "not-found", error: `no room ${id}` }, { status: 404 });

      return Response.json({ accounts: [] });
    }
    // The rooms each account reads by its console memberships: the private room for its account alone, none for any
    // other, so the fixture administrators read the rooms on the listen list as the deployment's (docs/web.md,
    // 「Access」); and the record room, the two rooms read back to their oldest line and the room of system lines, which stand on no
    // listen list, for every account, since an administrator reads no room that is neither his own nor the
    // deployment's.
    const member = /^\/accounts\/(\d+)\/rooms$/.exec(path);

    if (member !== null) {
      const account = Number(member[1]);

      return Response.json({
        rooms: [
          ...(account === PRIVATE_ACCOUNT
            ? [PRIVATE_CHAT]
            : account === ownBmoAccount
              ? [OWN_BMO_CHAT]
              : account === activity.account
                ? [UNREAD_CHAT]
                : account === overlayAccount
                  ? [OVERLAY_CHAT]
                  : []),
          ...(account === placesAccount ? [PLACE_CHAT] : []),
          ...(account === sidebarAccount ? [UNREAD_CHAT, ...(numbered.added ? [NUMBERED_CHAT] : [])] : []),
          ...inviteRoomsOf(account),
          RECORD_CHAT,
          PAST_CHAT,
          PAGED_CHAT,
          SYSTEM_ROOM
        ]
      });
    }
    if (path === `/rooms/${PRIVATE_CHAT}/messages`) {
      const after = new URL(request.url).searchParams.get("after");

      return Response.json({ items: after === null ? privateLine : privateLine.filter((one) => one.id > Number(after)), more: false });
    }
    // The record's hits of a phrase over the whole room, the deleted message's cleared words holding none.
    if (path === `/rooms/${RECORD_CHAT}/message-hits`) {
      const phrase = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase();

      return Response.json({ items: phrase === "" ? [] : record.filter((one) => one.text.toLowerCase().includes(phrase)).map((one) => one.id) });
    }
    if (path === `/rooms/${RECORD_CHAT}/messages`) {
      const after = new URL(request.url).searchParams.get("after");

      return Response.json({ items: after === null ? record : record.filter((one) => one.id > Number(after)), more: false });
    }
    // The room the console made stands on its own record, with two messengers' roads beside it, and none of the roads
    // it is on declares a limit on a file, so it takes a file of any size.
    if (path === `/rooms/${RECORD_CHAT}/providers`) return Response.json({ providers: ["record", "chat-a", "chat-b"], chosen: true, fileLimit: null });
    // Files said there, kept as the receiver keeps them: each named for the bytes it should carry (`<n>.bin`), and
    // answered sent where that many came, or not sent with how many did, so the screen says a file cut on its way.
    if (path === `/rooms/${RECORD_CHAT}/word-files` && request.method === "POST") {
      const form = await request.formData();
      const files = form.getAll("file").filter((one): one is File => one instanceof File);
      const sent = files.filter((one) => one.size === Number(one.name.split(".")[0]));
      const cut = files.filter((one) => !sent.includes(one));

      return Response.json({
        sent: sent.map((one, index) => ({ name: one.name, id: 70_000 + index })),
        checking: [],
        failed: cut.map((one) => ({ name: one.name, reason: { kind: "refused", reason: `${one.size} bytes came` } }))
      });
    }
    // The record room's pinned message, for the top bar's pinned button.
    if (path === `/rooms/${RECORD_CHAT}/pins`) {
      return Response.json({ items: [{ id: -1, senderName: "owner", text: "record -1", pinnedAt: LINE_AT - 500 }], more: false });
    }
    // The default answerer, answering the two rooms that name no supervisor; each other supervisor answers the one
    // private room of its own account, and nothing else.
    if (path === "/default-answerer") return Response.json({ supervisor: "agent-a" });
    // A supervisor removed as the receiver removes it: the person-agents file's spare one goes, a seeded one is
    // refused, and any other stands nowhere.
    if (request.method === "DELETE" && /^\/supervisors\/[^/]+$/.test(path)) {
      const name = decodeURIComponent(path.slice("/supervisors/".length));
      const held = AGENTS_SUBJECT_SUPERVISORS.find((one) => one.name === name && !supervisorsGone.has(one.name));

      if (held === undefined) return Response.json({ code: "not-found", error: "No such supervisor" }, { status: 404 });
      if (held.seeded) return Response.json({ code: "supervisor-seeded", error: "The deployment seeds this supervisor" }, { status: 409 });

      supervisorsGone.add(name);

      return new Response(null, { status: 204 });
    }
    if (/^\/supervisors\/[^/]+\/rooms$/.test(path)) {
      const answered = ANSWERED_ROOMS[decodeURIComponent(path.slice("/supervisors/".length, -"/rooms".length))] ?? [];

      return Response.json({ items: answered.map((one) => ({ ...one, named: false, alone: true })), more: false });
    }
    // A supervisor's one session handed over (the receiver's docs/api.md, 「Handovers」): answered only where the ask
    // carries a reason, the asking account and the room it was asked from as the console hands them on, so a notice
    // saying it was asked shows the ask arrived whole (tests/browser/session-acts.test.ts).
    const handover = /^\/handovers\/([^/]+)$/.exec(path)?.[1];

    if (handover !== undefined && request.method === "POST") {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

      if (handover !== "agent-a") return Response.json({ code: "not-found", error: "no such agent" }, { status: 404 });
      if (typeof body.reason !== "string" || body.reason.trim() === "" || typeof body.by !== "number" || (body.room !== undefined && typeof body.room !== "number")) {
        return Response.json({ code: "bad-request", error: "a handover carries a reason, by and a room" }, { status: 400 });
      }

      return Response.json({ agentName: handover, sessionReason: "asked" }, { status: 202 });
    }
    if (path === `/rooms/${RECORD_CHAT}/answerers`) return Response.json({ default: "agent-a", items: [{ agentName: "agent-a", defaultAnswerer: true }], more: false, voice: "agent-a" });
    if (path === `/rooms/${OWNER_CHAT}/own-number`) return Response.json({ number: new URL(request.url).searchParams.get("agentName") === "agent-a" ? AGENT_FACE : null });
    // The picture set for agent-a in the console, the only face an agent wears (docs/web.md, 「Profile photos」).
    if (path === "/avatars") return Response.json({ items: [{ kind: "person", id: AGENT_FACE, takenAt: LINE_AT, set: true }], more: false });
    if (path === `/people/${AGENT_FACE}/avatar`) return new Response(PIXEL, { headers: { "content-type": "image/png" } });
    if (path === `/rooms/${UNREAD_CHAT}/messages`) {
      const query = new URL(request.url).searchParams;
      const after = query.get("after");
      const before = query.get("before");
      // The newest message, asked for alone, is the first while the line is still growing; the room's own reads
      // walk the whole line by the exact ids.
      const items = after !== null
        ? line.filter((one) => BigInt(one.id) > BigInt(after))
        : before !== null
          ? line.filter((one) => BigInt(one.id) < BigInt(before))
          : query.get("limit") === "1" ? line.slice(0, 1) : line;

      return Response.json({ items: items.map((one) => one.message), more: false });
    }

    const message = new RegExp(`^/rooms/${UNREAD_CHAT}/messages/(-?\\d+)$`).exec(path);

    if (message !== null) {
      const found = line.find((one) => one.id === message[1]);

      return found === undefined ? Response.json({ code: "not-found", error: "no such message" }, { status: 404 }) : Response.json(found.message);
    }

    // The KakaoTalk-sized room: a line longer than a page, numbered past 2^53, every id written as its exact digits,
    // read page by page past and before a message, a message at a time, its pictures walked by the picture viewer, a
    // reaction kept on the message it names and the owner's words kept with the message they answer. A cursor or an
    // id that names no message of the line is refused, as the receiver refuses one.
    const highLine = () => {
      const kept = (id: string, at: number, over: Record<string, unknown>) => ({
        id: rawNumber(id), room: HIGH_ROOM, senderId: 7, senderName: "person-b", sentAt: LINE_AT - 60_000 + at * 1_000, text: highWords(at),
        imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: [],
        reactions: high.reactions.has(id) ? [{ emoji: high.reactions.get(id), by: "7" }] : [], ...over
      });
      const pictured = (at: number) => ({ imagePath: `images/${HIGH_ROOM}/${at}.jpg`, text: "" });

      return [
        ...HIGH_LINE.map((id, at) => ({
          id,
          message: kept(id, at, {
            ...(HIGH_ALBUM.includes(at) ? { ...pictured(at), album: rawNumber(HIGH_LINE[HIGH_ALBUM[0]!]!) } : {}),
            ...(at === HIGH_PICTURE ? pictured(at) : {}),
            ...(at === HIGH_FILE ? { files: [{ kind: "document", source: HIGH_FILE_NAME, storedPath: "kept", collectedAt: LINE_AT }] } : {}),
            ...(at === HIGH_LINE.length - 1 ? { replyToMessageId: rawNumber(HIGH_LINE[HIGH_ANSWERED]!) } : {})
          })
        })),
        ...high.said.map((one, nth) => ({
          id: one.id,
          message: kept(one.id, HIGH_LINE.length + nth, { senderId: HIGH_SPEAKER, senderName: one.name, text: one.text, replyToMessageId: one.replyTo === null ? null : rawNumber(one.replyTo) })
        }))
      ];
    };
    const unknownMessage = () => Response.json({ code: "not-found", error: "no such message" }, { status: 404 });

    if (path === `/rooms/${HIGH_ROOM}/messages` || path === `/rooms/${HIGH_ROOM}/pictures`) {
      const query = new URL(request.url).searchParams;
      const limit = Number(query.get("limit") ?? 30);
      const pictures = path.endsWith("/pictures");
      const rows = pictures ? highLine().filter((one) => one.message.imagePath !== null) : highLine();
      const place = (id: string) => rows.findIndex((one) => one.id === id);
      const [at, after, before] = [query.get("at"), query.get("after"), query.get("before")];
      const named = at ?? after ?? before;

      if (named !== null && place(named) === -1) return unknownMessage();

      const [from, to] = at !== null
        ? [place(at), place(at) + 1]
        : after !== null
          ? [place(after) + 1, Math.min(rows.length, place(after) + 1 + limit)]
          : before !== null
            ? [Math.max(0, place(before) - limit), place(before)]
            : [Math.max(0, rows.length - limit), rows.length];
      const more = after !== null ? to < rows.length : at === null && from > 0;
      const items = rows.slice(from, to).map((one) => one.message);

      if (!pictures) return Response.json({ items, more });

      return Response.json({
        items: items.map((one) => ({
          id: one.id, album: one.album, senderName: one.senderName, sentAt: one.sentAt, text: one.text,
          file: { bytes: TALL.byteLength, name: `${one.imagePath}`, type: "image/svg+xml" }
        })),
        more,
        before: from,
        total: rows.length
      });
    }

    const highAsked = new RegExp(`^/rooms/${HIGH_ROOM}/messages/(-?\\d+)(/[a-z0-9/]+)?$`).exec(path);

    if (highAsked !== null) {
      const id = highAsked[1]!;
      const found = highLine().find((one) => one.id === id);

      if (found === undefined) return unknownMessage();

      switch (highAsked[2] ?? "") {
        case "/picture":
          return new Response(TALL, { headers: { "content-type": "image/svg+xml" } });
        case "/files":
          return Response.json({ items: id === HIGH_LINE[HIGH_FILE] ? [{ place: 0, kind: "document", name: HIGH_FILE_NAME, size: HIGH_FILE_WORDS.length, type: "text/plain", kept: true }] : [], more: false });
        case "/files/0":
          return id === HIGH_LINE[HIGH_FILE] ? new Response(HIGH_FILE_WORDS, { headers: { "content-type": "text/plain" } }) : unknownMessage();
        case "/metadata":
          return Response.json({ metadata: null });
        case "/sender-is-owner":
          return Response.json({ owner: false });
        case "/reactions/mine":
          if (request.method === "PUT") high.reactions.set(id, ((await request.json()) as { emoji: string }).emoji);
          else high.reactions.delete(id);

          return Response.json(highLine().find((one) => one.id === id)!.message);
        default:
          return Response.json(found.message);
      }
    }
    // Words an account says in that room, the owner's account among them, which the receiver files under the
    // account's own sender with the name it is shown by.
    if (path === `/rooms/${HIGH_ROOM}/words` && request.method === "POST") {
      // The message a reply answers is read from the digits the console wrote, as the receiver reads a 64-bit id.
      const body = JSON.parse(await request.clone().text(), (key: string, value: unknown, context?: { source?: string }) =>
        key === "replyTo" && typeof value === "number" ? context?.source : value
      ) as { name?: string; text?: string; replyTo?: string | null };

      if (body.replyTo != null && !highLine().some((one) => one.id === body.replyTo)) {
        return Response.json({ code: "reply-missing", error: "the archive holds no such message" }, { status: 409 });
      }

      const id = highSent(high.said.length);

      high.said.push({ id, name: body.name ?? "", text: body.text ?? "", replyTo: body.replyTo ?? null });

      return Response.json({ id: rawNumber(id) });
    }
    // The names people last went by: the media room's reactor with no words in its line goes by one.
    if (path === "/people") {
      const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",");

      return Response.json({ items: ids.filter((id) => id === "8").map((id) => ({ id: Number(id), name: "person-c" })), more: false });
    }

    const invited = await inviteRoom(path, request);

    if (invited !== null) return invited;

    const paged = pagedRoom(path, new URL(request.url).searchParams) ?? systemRoom(path, LINE_AT);

    if (paged !== null) return paged;

    const at = /^\/rooms\/(-?\d+)(\/[^/]+(?:\/[^/]+)?)?$/.exec(path);

    if (at === null) return null;

    switch (at[2] ?? "") {
      case "": {
        const chat = Number(at[1]);

        return request.method === "GET" ? Response.json(every.find((one) => one.id === chat) ?? { ...room, id: chat, ownerRoom: false, ...privacyOf(chat) }) : null;
      }
      case "/title":
        return Response.json({ title: null });
      case "/messages":
        return Response.json({ items: [], more: false });
      case "/day-start":
        return Response.json({ messageId: null });
      case "/answerers":
        return Response.json({ default: "", items: [], more: false, voice: "" });
      // A room the stand-in numbers no chat service of its own stands on the record alone, which declares no limit
      // on a file; the chat service's rooms it answers elsewhere name their own roads beside it.
      case "/providers":
        return Response.json({ providers: ["record"], chosen: false, fileLimit: null });
      case "/own-number":
        return Response.json({ number: null });
      case "/window":
        return Response.json({ closesAt: null, openForMs: 0 });
      case "/pictures":
        return Response.json({ items: [], more: false });
      case "/figures":
        return Response.json({
          room: Number(at[1]), messages: 12, fromPeople: 7, speakers: 1, firstAt: now - 86_400_000, lastAt: now - 60_000, lastAnswerAt: now - 120_000,
          top: [], byHour: Array.from({ length: 24 }, (_, hour) => (hour % 6 === 0 ? 2 : 0)), agents: []
        });
      default:
        return null;
    }
  },
  BRAIN: () => null,
  // The brain again, for organisations' memories (tests/support/org-brain.ts).
  ORG_BRAIN: (path, request) => orgBrainAnswer(path, request),
  // The node service, its machines as a running one answers them (tests/support/node-machines.ts), stamped now: the
  // monitor's own reads are served from them, so a file driving the monitor through the console's server reads what
  // the service sends. It lists no node, so the monitor's tiles are the machines its answer names.
  NODE: (path, request) => {
    if (path === "/nodes") return Response.json({ items: [], more: false });
    if (path === "/machines") return Response.json(capturedMachines());

    const readings = /^\/machines\/([^/]+)\/readings$/.exec(path);

    if (readings !== null) {
      return Response.json(capturedReadings(decodeURIComponent(readings[1]!), Number(new URL(request.url).searchParams.get("after"))));
    }

    const one = /^\/machines\/([^/]+)$/.exec(path);
    const machine = one === null ? undefined : capturedMachines().items.find((item) => item.name === decodeURIComponent(one[1]!));

    return machine === undefined ? null : Response.json(machine);
  },
  // The first screen names the console's own members service under `calls`, and the second names nothing; the third
  // is released while the console runs.
  SCREEN_A: (path) => screenUnit(HARNESS_SCREEN_UNITS[0], path, ["people"]),
  SCREEN_B: (path) => screenUnit(HARNESS_SCREEN_UNITS[1], path),
  SCREEN_RELEASED: (path, request) => releasedUnit(HARNESS_SCREEN_UNITS[2], path, request),
  // A screen standing in a member's own menu and among the administrator services for the administrator, named by
  // another word for each.
  SCREEN_NAMED: (path) =>
    screenUnit(
      HARNESS_NAMED_UNIT,
      path,
      [],
      { sidebarSection: "account", sidebarSections: { administrator: "administration" }, sidebarTitles: { member: `${HARNESS_NAMED_UNIT}.member_title` } },
      { title: harnessNamedTitle("administrator"), member_title: harnessNamedTitle("member") }
    ),
  ARTIFACT: (path, request) => storageAnswer(decodeURIComponent(path), request),
  // bmo-mail, for the organisation screen's mail servers (tests/support/mail-servers.ts).
  MAIL: (path, request) => mailServersAnswer(path, request, `http://127.0.0.1:${accountServicePort}`, TOKEN),
  TELEGRAM: () => null,
  CACHE_SIREN: () => null,
  CACHE_WARMER: (path) => path === "/round" ? Response.json({ stopped: false }) : null
};

// The two rooms read back to their oldest line, as the receiver answers them: a page of `limit` lines ending just
// before `before`, or past `after`, by the place the cursor stands in the line; the room's chat service; and the verbs
// its road there performs. Null for any other road.
function pagedRoom(path: string, query: URLSearchParams): Response | null {
  const room = new RegExp(`^/rooms/(${PAST_CHAT}|${PAGED_CHAT})(/.*)?$`).exec(path);

  if (room === null) return null;

  const chat = Number(room[1]);
  const line = chat === PAST_CHAT ? PAST_LINE : PAGED_LINE;
  const message = (id: string) => ({
    id: rawNumber(id), room: chat, senderId: 7, senderName: "person-b", sentAt: LINE_AT - 600_000 + line.indexOf(id) * 1_000,
    text: `line ${line.indexOf(id) + 1}`, imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: []
  });

  switch (room[2] ?? "") {
    case "/messages": {
      const limit = Number(query.get("limit") ?? "30");
      const after = query.get("after");

      if (after !== null) {
        const from = line.indexOf(after);
        const items = from === -1 ? [] : line.slice(from + 1, from + 1 + limit);

        return Response.json({ items: items.map(message), more: from !== -1 && from + 1 + limit < line.length });
      }

      const before = query.get("before");
      const end = before === null ? line.length : line.indexOf(before);
      const start = Math.max(0, end - limit);

      return Response.json(end === -1 ? { items: [], more: false } : { items: line.slice(start, end).map(message), more: start > 0 });
    }
    case "/providers":
      // The second chat service declares the largest file it takes, so both rooms take a file up to its limit.
      return Response.json({ providers: chat === PAST_CHAT ? ["chat-b", "chat-a"] : ["chat-b"], chosen: false, fileLimit: { provider: "chat-b", bytes: CHAT_B_FILE_BYTES } });
    case "/message-hits": {
      const phrase = (query.get("q") ?? "").trim().toLowerCase();

      return Response.json({ items: phrase === "" ? [] : line.filter((id) => message(id).text.includes(phrase)).map((id) => rawNumber(id)) });
    }
    case "/title":
      return Response.json({ title: chat === PAST_CHAT ? "past-room" : "paged-room" });
    default: {
      const one = /^\/messages\/(-?\d+)$/.exec(room[2] ?? "");

      if (one !== null && line.includes(one[1]!)) return Response.json(message(one[1]!));

      return null;
    }
  }
}

let stopping = false;

// Stops everything it started; the scratch folder goes with it unless a failure named the logs kept there. It ends
// with `code`, or with a failure where the database cannot be dropped.
async function stop(keepScratch = false, code = 0): Promise<void> {
  if (stopping) {
    return;
  }

  stopping = true;

  for (const server of servers) server.stop(true);
  await children.stop();

  try {
    await dropScratchDatabase(database);
  } catch (error) {
    console.error(`the scratch database ${database} is left: ${error}`);
    process.exit(1);
  }

  if (!keepScratch) rmSync(scratch, { recursive: true, force: true });
  process.exit(code);
}

process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());

try {
  const units: Record<string, string> = {};

  for (const [unit, answer] of Object.entries(UNITS)) {
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      idleTimeout: 0,
      fetch: async (request) => {
        const path = new URL(request.url).pathname;
        const answered = removalAnswer(unit, path, request) ?? (await answer(path, request));

        // A route the agency does not serve is named on the harness's own output, so a run shows every call the
        // console made past the agency's documented routes.
        if (answered === null && unit === "AGENCY") console.error(`agency stand-in: not served: ${request.method} ${path}`);

        return answered ?? notFound();
      }
    });

    servers.push(server);
    units[`${unit}_ADDRESS`] = `http://127.0.0.1:${server.port}`;
    units[`${unit}_TOKEN`] = TOKEN;
  }

  // The tool host's control socket, answering bmo-explorer's link preview and card picture for the console's tool
  // session, whose token stands in a file beside it (docs/boundary.md, 「The web beyond the units」).
  const toolSocket = join(scratch, "mcp-host.sock");
  const toolToken = join(scratch, "web-console.token");

  writeFileSync(toolToken, `${TOKEN}\n`);
  servers.push(Bun.serve({
    unix: toolSocket,
    fetch: async (request) => {
      const faced = await personalFace(new URL(request.url).pathname, request);

      if (faced !== null) return faced;

      if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) return Response.json({ code: "unauthorized", error: "no session" }, { status: 401 });

      const call = (await request.json()) as { namespace: string; name: string; input: { address: string } };
      const address = new URL(call.input.address);
      const answer = (result: Record<string, unknown>) => Response.json({ namespace: call.namespace, name: call.name, result, spentMs: 1 });
      const failed = answer({ content: [{ type: "text", text: "upstream-failed" }], isError: true });

      if (call.name === "link_preview") {
        const preview = LINK_PREVIEWS[address.pathname];

        return preview === undefined ? failed : answer({ content: [], structuredContent: { url: address.href, ...preview(address.origin) } });
      }

      if (call.name === "fetch_raster" && address.pathname === "/link-page/picture.png") {
        return answer({ content: [{ type: "image", data: LINK_PICTURE.toString("base64"), mimeType: "image/jpeg" }] });
      }

      return failed;
    }
  }));

  // A stand-in for bmo-mail, the road the platform's own mail goes through (docs/accounts.md, 「The platform's own
  // mail」): one outgoing server kept for the platform, and every system mail handed to it kept, read back at
  // `GET /sent` by the files that follow a mail's link.
  const sentMails: Record<string, unknown>[] = [];
  const mail = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => {
      const path = new URL(request.url).pathname;

      if (path === "/sent") return Response.json({ mails: sentMails });
      if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) return Response.json({ code: "unauthorized", error: "no token" }, { status: 401 });
      if (path === "/outgoing-servers") return Response.json({ items: [{ id: "relay-a", name: "Relay A", host: "relay.example.test" }], more: false });

      if (path === "/system-mails" && request.method === "POST") {
        sentMails.push((await request.json()) as Record<string, unknown>);

        return Response.json({ sent: true });
      }

      return Response.json({ code: "not-found", error: "no such route" }, { status: 404 });
    }
  });

  servers.push(mail);
  mailAddress = `http://127.0.0.1:${mail.port}`;

  // A stand-in for bmo-secret, the store the account service's secret routes front (docs/accounts.md, 「The secret
  // store」; bmo-secret's `docs/api.md`): each space's secrets kept in memory by name, written whole or laid line by
  // line over what the name holds, listed with the keys of a text value's lines where every line carries one, and
  // never answered back, so the screens list, add, replace and remove a secret as the live store lets them.
  const spaces = new Map<string, Map<string, { value: Buffer; changedAt: number }>>();
  const refusedBy = (status: number, code: string, error: string) => Response.json({ code, error }, { status });
  const lineKeys = (value: Buffer): string[] | undefined => {
    let text: string;

    try {
      text = value.length <= 16 * 1024 ? new TextDecoder("utf-8", { fatal: true }).decode(value) : "";
    } catch {
      return undefined;
    }

    const lines = text.split("\n").filter((line) => line !== "");

    return lines.length > 0 && lines.every((line) => line.includes("=")) ? lines.map((line) => line.slice(0, line.indexOf("="))) : undefined;
  };
  const secretStore = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => {
      if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) return refusedBy(401, "unauthorized", "no token");

      const parts = new URL(request.url).pathname.split("/").filter((part) => part !== "").map((part) => decodeURIComponent(part));
      const key = parts[1];

      if (parts[0] !== "spaces" || key === undefined) return refusedBy(404, "not-found", "no such route");

      const held = spaces.get(key) ?? new Map<string, { value: Buffer; changedAt: number }>();

      if (parts.length === 2) {
        if (request.method === "DELETE") spaces.delete(key);

        return Response.json({ key, files: held.size });
      }

      const name = parts[3];

      if (parts[2] !== "secrets" || parts.length > 4) return refusedBy(404, "not-found", "no such route");

      if (name === undefined) {
        const listed = [...held.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

        return Response.json({ secrets: listed.map(([one, kept]) => ({ name: one, bytes: kept.value.length, changedAt: kept.changedAt, keys: lineKeys(kept.value) })) });
      }

      if (request.method === "DELETE") {
        if (!held.delete(name)) return refusedBy(404, "not-found", "no secret stands under the name");

        return new Response(null, { status: 204 });
      }

      if (request.method !== "PUT") return refusedBy(404, "not-found", "no such route");

      const ask = (await request.json()) as { value?: string; replace?: boolean; encoding?: string; fields?: boolean };
      const standing = held.get(name);

      if (typeof ask.value !== "string" || ask.value === "") return refusedBy(400, "empty-value", "the value is empty");
      if (standing !== undefined && ask.replace !== true && ask.fields !== true) return refusedBy(409, "secret-exists", "the name stands");

      let value = ask.encoding === "base64" ? Buffer.from(ask.value, "base64") : Buffer.from(ask.value, "utf-8");

      if (ask.fields === true && standing !== undefined) {
        // Each line laid over the line of its key, a line of a new key added after the rest.
        const lines = standing.value.toString("utf-8").split("\n").filter((line) => line !== "");

        for (const line of value.toString("utf-8").split("\n").filter((one) => one !== "")) {
          const at = lines.findIndex((one) => one.slice(0, one.indexOf("=")) === line.slice(0, line.indexOf("=")));

          if (at === -1) lines.push(line);
          else lines[at] = line;
        }
        value = Buffer.from(`${lines.join("\n")}\n`, "utf-8");
      }

      const changedAt = Date.now();

      held.set(name, { value, changedAt });
      spaces.set(key, held);

      return Response.json({ name, bytes: value.length, changedAt }, { status: standing === undefined ? 201 : 200 });
    }
  });

  servers.push(secretStore);

  await sweepScratchDatabases(BROWSER_CONSOLE_PREFIX);

  const admin = new SQL(connectionOf(addressOf("postgres")) as SQL.Options);

  await admin.unsafe(`CREATE DATABASE "${database}"`);
  await admin.close();

  const serverPort = freePort();

  accountServicePort = serverPort;
  const serverEnv = {
    BMO_WEB_SERVER_DATABASE__URL: databaseUrl,
    BMO_WEB_SERVER_SERVER__TOKEN: TOKEN,
    BMO_WEB_SERVER_SERVER__LISTEN: `127.0.0.1:${serverPort}`,
    BMO_WEB_SERVER_NAMES__CHAT_AGENT: "agent-a",
    // The agency stand-in, so a fixed line naming a supervisor names it by the label the agency gives it.
    BMO_WEB_SERVER_AGENCY__BASE: units.AGENCY_ADDRESS!,
    BMO_WEB_SERVER_AGENCY__TOKEN: TOKEN,
    // The receiver stand-in, whose rooms' leaders and members the entry check reads.
    BMO_WEB_SERVER_RECEIVER__BASE: units.RECEIVER_ADDRESS!,
    BMO_WEB_SERVER_RECEIVER__TOKEN: TOKEN,
    // The bmo-secret stand-in, the store the account service's secret routes front.
    BMO_WEB_SERVER_SECRETS__BASE: `http://127.0.0.1:${secretStore.port}`,
    BMO_WEB_SERVER_SECRETS__TOKEN: TOKEN,
    BMO_WEB_SERVER_MAIL__BASE: mailAddress,
    BMO_WEB_SERVER_MAIL__TOKEN: TOKEN
  };

  const binary = await serverBinary(scratch);

  await run(binary, ["migrate"], serverEnv, SERVER_DIR);
  start(binary, ["serve"], serverEnv, SERVER_DIR, "server");
  await answering("the account service", `http://127.0.0.1:${serverPort}/health`, 30);

  const consolePort = freePort();
  const consoleEnv = {
    ...units,
    // The public address a mailed link is written under, the console's own.
    NUXT_PUBLIC_CONSOLE_ADDRESS: `http://127.0.0.1:${consolePort}${BASE.replace(/\/$/, "")}`,
    NUXT_SESSION_PASSWORD: "browser-console-session-password-0123456789",
    WEB_DATABASE_URL: databaseUrl,
    WEB_SERVER_ADDRESS: `http://127.0.0.1:${serverPort}`,
    WEB_SERVER_TOKEN: TOKEN,
    WEB_DATA_DIR: join(scratch, "data"),
    // The features file stands nowhere until a test writes it, so every feature stands for the other tests
    // (docs/web.md, 「The console's features」).
    WEB_FEATURES_FILE: join(scratch, "console-features.toml"),
    NUXT_PUBLIC_CHAT_AGENT_NAME: "agent-a",
    NUXT_PUBLIC_CHAT_AGENT_LABEL: "Agent A",
    BMO_MCP_HOST_SOCKET: toolSocket,
    POCKET_SESSION_TOKEN_FILE: toolToken,
    // The translator the screens ask, the gate's translating route relayed; the tests that read a translation answer
    // it through the page's own routes.
    NUXT_PUBLIC_BMO_UI_TRANSLATOR_SERVICE: "gate",
    NUXT_PUBLIC_BMO_UI_TRANSLATOR_PATH: "/translations",
    KEEPALIVE_CONSUMER: "console",
    DEPLOY_ROOTS: scratch,
    // No testbed program stands there, so the console reads the testbed's queue as empty and never the machine's own;
    // the test that reads a row's testbed line answers it through the page's own route.
    TESTBED_BIN: join(scratch, "no-testbed"),
    // A build folder of its own inside the checkout, so a typecheck beside it leaves what it serves alone and its
    // generated modules still resolve the console's packages.
    BMO_WEB_BUILD_DIR: ".nuxt-browser-tests",
    BMO_WEB_BASE_URL: BASE,
    // The user script runs the account command once the model is in force, so it is told the service to run.
    BMO_WEB_SERVER_BIN: binary,
    BMO_WEB_SERVER_DIR: SERVER_DIR
  };

  accountService = `http://127.0.0.1:${serverPort}`;

  // The user script's account command runs the service binary, which reads the settings the service was started
  // on, so it is given them too.
  const userEnv = { ...consoleEnv, ...serverEnv };

  // The account model is brought into force before the fixture's accounts are made, so each login is the
  // service's and a member's sections are read through sumida. The move takes the console's one account as the
  // platform administrator's, which is why it runs before any other account stands. The database was made for this
  // run, so the accounts the step clears there are none.
  const serviceOptions = { address: `http://127.0.0.1:${serverPort}`, token: TOKEN };
  const moveAdministrator = await bringModelIntoForce(
    consoleDatabase,
    () => run("bun", ["scripts/user.ts", "set", ACCOUNTS[0]![0], ACCOUNTS[0]![1], "--administrator"], userEnv, CONSOLE_DIR),
    serviceOptions
  );

  // The first account links the fixture's sender 1 as any person links their own, so the messages filed under it
  // stand as that account's.
  if (moveAdministrator !== null) await linkSender(moveAdministrator, 1, moveAdministrator, serviceOptions);

  for (const [name, password] of ACCOUNTS) {
    await run("bun", ["scripts/user.ts", "set", name, password, "--administrator"], userEnv, CONSOLE_DIR);
  }

  for (const { name, password } of MEMBERS) {
    await run("bun", ["scripts/user.ts", "set", name, password], userEnv, CONSOLE_DIR);
  }

  // The app's tsconfig.json refers to the project configs Nuxt generates into `.nuxt`, and the dev server's transform
  // reads them for every file it compiles: a tree holding none yet, as a new worktree does after its install, answers
  // every page with a 500 until one is prepared (docs/checks.md, 「The console's production build」).
  if (!existsSync(join(CONSOLE_DIR, ".nuxt", "tsconfig.app.json"))) {
    await run("bun", ["--bun", "nuxi", "prepare"], { ...consoleEnv, BMO_WEB_BUILD_DIR: ".nuxt" }, CONSOLE_DIR);
  }

  if (process.env.BMO_CONSOLE_TEST_BUILT === "1") {
    // Build folders of their own, so the change check's build and a development console keep theirs.
    const output = ".check-build/browser/output";

    await children.complete({
      command: "bmo-testbed",
      args: ["run", "--", "bun", "run", "build"],
      env: { ...consoleEnv, BMO_WEB_BUILD_DIR: ".check-build/browser/nuxt", BMO_WEB_OUTPUT_DIR: output },
      cwd: CONSOLE_DIR,
      name: "build",
      log: join(scratch, "build.log")
    });
    start("bun", [`${output}/server/index.mjs`], { ...consoleEnv, PORT: String(consolePort), HOST: "127.0.0.1", BMO_SOCKET_DIR: join(scratch, "sockets") }, CONSOLE_DIR, "console");
  } else {
    const scoped = inMemoryScope("bun", ["--bun", "nuxi", "dev", "--port", String(consolePort), "--host", "127.0.0.1"]);

    start(scoped.command, scoped.args, consoleEnv, CONSOLE_DIR, "console");
  }

  const origin = `http://127.0.0.1:${consolePort}${BASE.replace(/\/$/, "")}`;

  await answering("the console", `${origin}/login`, 240);

  // Each member's sections written whole as the administrator's screen writes them, so a test's login reads a
  // rooms section that writes or one that only reads.
  const administrator = await signIn(ACCOUNTS[0]![0], ACCOUNTS[0]![1], origin);
  const listed = await fetch(`${origin}/api/users`, { headers: { cookie: administrator } });

  if (!listed.ok) throw new Error(`the users list was refused: ${listed.status}`);

  const users = (await listed.json()) as { user: string; name: string }[];

  personalAccount = users.find((user) => user.name === "personal-screens")?.user ?? null;
  namesAccount = users.find((user) => user.name === "personal-names")?.user ?? null;

  // The account whose own BMO's private room the receiver's stand-in names, for the room screen's overlay entry.
  const overlayPerson = users.find((user) => user.name === "room-overlay");

  if (overlayPerson === undefined) throw new Error("room-overlay stands in no users list");
  overlayAccount = Number(overlayPerson.user);
  sessionAccount = Number(users.find((user) => user.name === "session-acts")?.user ?? Number.NaN);
  placesAccount = Number(users.find((user) => user.name === "pictures")?.user ?? Number.NaN);
  sidebarAccount = Number(users.find((user) => user.name === "sidebar-rooms")?.user ?? Number.NaN);
  if (!Number.isSafeInteger(sessionAccount)) throw new Error("session-acts stands in no users list");

  const roomInfoPerson = users.find((user) => user.name === "room-info");

  if (roomInfoPerson === undefined) throw new Error("room-info stands in no users list");
  roomInfoAccount = Number(roomInfoPerson.user);

  for (const member of MEMBERS) {
    const one = users.find((user) => user.name === member.name);

    if (one === undefined) throw new Error(`${member.name} stands in no users list`);

    const written = await fetch(`${origin}/api/users/${one.user}/sections`, {
      method: "PUT",
      headers: { cookie: administrator, "content-type": "application/json" },
      body: JSON.stringify({ sections: member.sections })
    });

    if (!written.ok) throw new Error(`${member.name}'s sections were refused: ${written.status}`);
  }

  // The invite room made once its people's accounts stand.
  inviteRoomMade(users, LINE_AT);

  // The activity person's seat filed under their account.
  const activityPerson = users.find((user) => user.name === ACTIVITY_PERSON);

  if (activityPerson === undefined) throw new Error(`${ACTIVITY_PERSON} stands in no users list`);

  activity.account = Number(activityPerson.user);

  const seat = ROLES.flatMap((one) => (one.agents as Record<string, unknown>[] | undefined) ?? []).find((agent) => agent.name === ACTIVITY_AGENT);

  if (seat === undefined) throw new Error(`${ACTIVITY_AGENT} stands in no role`);

  seat.ownerAccount = activity.account;

  // The presence fixture: one of its people moved into a company of their own, one who turned their presence off, and
  // the receiver's stand-in telling all three online in a room no fixture account shares.
  const service = (path: string, init: RequestInit = {}): Promise<Response> =>
    fetch(`http://127.0.0.1:${serverPort}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${TOKEN}`,
        "owner-key": users.find((user) => user.name === ACCOUNTS[0]![0])!.user,
        "content-type": "application/json"
      }
    });
  const presenceIds = PRESENCE_PEOPLE.map((name) => {
    const one = users.find((user) => user.name === name);

    if (one === undefined) throw new Error(`${name} stands in no users list`);

    return Number(one.user);
  });
  ownNoneAccount = users.find((user) => user.name === OWN_NONE_PERSON)?.user ?? null;

  if (ownNoneAccount === null) throw new Error(`${OWN_NONE_PERSON} stands in no users list`);

  // The person with a BMO of their own: allowed to personalise it, and naming it themselves, as their own-BMO section
  // saves it.
  const ownBmoPerson = users.find((user) => user.name === OWN_BMO_PERSON);

  if (ownBmoPerson === undefined) throw new Error(`${OWN_BMO_PERSON} stands in no users list`);

  // A person's permission is set by a head of their unit, the administrator only where he heads it, so he is made a
  // head of it for the one write and the grant is taken back after it, leaving every other file the fixture it reads.
  const ownBmoUnitAnswer = await service(`/users/${ownBmoPerson.user}/unit`);

  if (!ownBmoUnitAnswer.ok) throw new Error(`${OWN_BMO_PERSON}'s unit was refused: ${ownBmoUnitAnswer.status} ${await ownBmoUnitAnswer.text()}`);

  const ownBmoUnit = ((await ownBmoUnitAnswer.json()) as { unit: { id: number } }).unit.id;
  const administratorUser = users.find((user) => user.name === ACCOUNTS[0]![0])!.user;
  const unitRead = await service(`/units/${ownBmoUnit}`);

  if (!unitRead.ok) throw new Error(`${OWN_BMO_PERSON}'s unit could not be read: ${unitRead.status} ${await unitRead.text()}`);

  const headedBefore = ((await unitRead.json()) as { heads: (number | string)[] }).heads.some((head) => String(head) === administratorUser);
  const headed = headedBefore ? null : await service(`/units/${ownBmoUnit}/heads/${administratorUser}`, { method: "PUT" });

  if (headed !== null && !headed.ok) throw new Error(`the head grant for the BMO setting permission was refused: ${headed.status} ${await headed.text()}`);

  const allowed = await service(`/users/${ownBmoPerson.user}/agent-permission`, { method: "PUT", body: JSON.stringify({ setting: "allow" }) });

  if (!allowed.ok) throw new Error(`the BMO setting permission was refused: ${allowed.status} ${await allowed.text()}`);

  const unheaded = headedBefore ? null : await service(`/units/${ownBmoUnit}/heads/${administratorUser}`, { method: "DELETE" });

  if (unheaded !== null && !unheaded.ok) throw new Error(`the head grant could not be taken back: ${unheaded.status} ${await unheaded.text()}`);

  const named = await fetch(`http://127.0.0.1:${serverPort}/users/${ownBmoPerson.user}/agent`, {
    method: "PUT",
    headers: { authorization: `Bearer ${TOKEN}`, "owner-key": ownBmoPerson.user, "content-type": "application/json" },
    body: JSON.stringify({ name: "Dear", callNames: [], persona: null })
  });

  if (!named.ok) throw new Error(`the BMO's own name was refused: ${named.status} ${await named.text()}`);
  ownBmoAccount = Number(ownBmoPerson.user);

  const company = await service("/units", { method: "POST", body: JSON.stringify({ name: "presence-company" }) });

  if (!company.ok) throw new Error(`the other company was refused: ${company.status} ${await company.text()}`);

  const moved = await service(`/users/${presenceIds[2]}/unit`, { method: "PUT", body: JSON.stringify({ unit: ((await company.json()) as { id: number }).id }) });

  if (!moved.ok) throw new Error(`the move into the other company was refused: ${moved.status} ${await moved.text()}`);

  const hidden = await fetch(`${origin}/api/account/presence`, {
    method: "PUT",
    headers: { cookie: await signIn("presence-hidden", "fixture-password-3291", origin), "content-type": "application/json" },
    body: JSON.stringify({ shown: false })
  });

  if (!hidden.ok) throw new Error(`the presence switch was refused: ${hidden.status}`);

  // Told last, the fixture's own person comes after the other two, so a reader who sees them has been handed whatever
  // the stream was to hand of the others.
  presence.frames = [...presenceIds]
    .reverse()
    .map((account) => {
      const told = { id: null, at: LINE_AT, type: "presence", chatId: PRESENCE_CHAT, messageId: null, who: { kind: "account", account }, state: "online", lastSeenAt: LINE_AT };

      return `event: bot\ndata: ${JSON.stringify(told)}\n\n`;
    })
    .join("");

  // The second stand-in screen is an app (docs/accounts.md, 「An app's two settings」): its two kinds declared as the
  // unit publishing it would declare them — its `on` kind raising at a person's own link alone — offered and on
  // wherever nobody says otherwise, so every reader holds it as they always have until a test switches it on or off
  // for a company of its own.
  for (const [setting, mode, levels] of [["offered", "narrowing", ["platform", "unit"]], ["on", "nearest", ["platform", "unit", "person"]]] as const) {
    const key = `app.${HARNESS_SCREEN_UNITS[1]}.${setting}`;
    const declared = await service(`/chain/kinds/${key}`, {
      method: "PUT",
      body: JSON.stringify({
        key,
        declaredBy: HARNESS_SCREEN_UNITS[1],
        description: `Whether the ${HARNESS_SCREEN_UNITS[1]} app is ${setting}`,
        shape: "flag",
        choices: [],
        mode,
        default: true,
        rules: setting === "offered",
        levels,
        unitPermission: "manage",
        personWriter: "both",
        personRaises: setting === "on"
      })
    });

    if (!declared.ok) throw new Error(`the app kind ${key} was refused: ${declared.status} ${await declared.text()}`);
  }

  // The agency's own kinds on the delegation chain, declared as the agency declares them as it stands: repository
  // management, personal apps and a person's own local AI (the agency's
  // `policy/organisation.toml`), and the
  // organisation's instructions, the persona's choice and the person's own instructions (its `policy/prompt-layers.toml`),
  // and what a person may change of the agents supplied to them, and each provider's two kinds (its `src/chain.rs`).
  // Whether organisation supply stands open is the account
  // service's own kind, declared as it stands.
  const agencyKinds: readonly { key: string; shape: string; mode: string; levels: readonly string[]; fallback?: unknown; choices?: readonly string[]; rules: boolean; personWriter: string }[] = [
    { key: "personal-apps.make", shape: "flag", mode: "narrowing", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "personal-apps.network", shape: "flag", mode: "narrowing", levels: ["platform", "unit"], fallback: false, rules: true, personWriter: "heads" },
    { key: "personal-apps.secrets", shape: "flag", mode: "narrowing", levels: ["platform", "unit"], fallback: false, rules: true, personWriter: "heads" },
    { key: "personal-apps.share-scope", shape: "keys", mode: "narrowing", levels: ["platform", "unit"], fallback: ["team", "heads"], choices: ["team", "heads", "company"], rules: true, personWriter: "heads" },
    { key: "personal-apps.share-review", shape: "flag", mode: "nearest", levels: ["platform", "unit"], fallback: false, rules: true, personWriter: "heads" },
    { key: "personal-apps.install", shape: "flag", mode: "narrowing", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "supply.personal-local-ai", shape: "flag", mode: "narrowing", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "repositories.manage", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "agency.org-instructions", shape: "text", mode: "layered", levels: ["platform", "unit"], rules: false, personWriter: "heads" },
    { key: "agency.persona", shape: "keys", mode: "nearest", levels: ["platform", "unit", "person"], fallback: ["own"], choices: ["own", "none"], rules: true, personWriter: "both" },
    { key: "agency.own-agents", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "agency.road-choice", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "agency.personal-instructions", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    { key: "agency.agent-extensions", shape: "flag", mode: "nearest", levels: ["platform", "unit", "person"], fallback: true, rules: true, personWriter: "heads" },
    // Whether each provider may be gone out on under a link, and the models of it withheld there (its `src/chain.rs`).
    ...ARCHIVE_PROVIDERS.flatMap((code) => [
      { key: `provider.${code}.offered`, shape: "flag", mode: "narrowing", levels: ["platform", "unit"], fallback: true, rules: true, personWriter: "heads" },
      { key: `provider.${code}.withheld-models`, shape: "json", mode: "layered", levels: ["platform", "unit", "person"], rules: false, personWriter: "heads" }
    ])
  ];

  for (const { key, shape, mode, levels, fallback, choices = [], rules, personWriter } of agencyKinds) {
    const declared = await service(`/chain/kinds/${key}`, {
      method: "PUT",
      body: JSON.stringify({
        key,
        declaredBy: "agency",
        description: key,
        shape,
        choices,
        mode,
        ...(fallback === undefined ? {} : { default: fallback }),
        rules,
        levels,
        unitPermission: "manage",
        personWriter
      })
    });

    if (!declared.ok) throw new Error(`the agency's kind ${key} was refused: ${declared.status} ${await declared.text()}`);
  }

  // One model withheld at the platform's link, written as the console writes a list the agency judged, so a unit's
  // list stands it chosen and decided above.
  const platformWithheld = await fetch(`http://127.0.0.1:${serverPort}/chain/kinds/provider.deepseek.withheld-models/links/platform/value`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${TOKEN}`,
      "owner-key": users.find((user) => user.name === ACCOUNTS[0]![0])!.user,
      "declared-by": "agency",
      "content-type": "application/json"
    },
    body: JSON.stringify({ value: { withheld: ["deepseek-flash"] } })
  });

  if (!platformWithheld.ok) throw new Error(`the platform's withheld model was refused: ${platformWithheld.status} ${await platformWithheld.text()}`);

  // The brain's two layers a reading may leave out, declared as the brain declares them as it stands (its
  // `docs/design.md`, 「The layers a reading takes」): flags narrowing down the chain, read by default.
  for (const key of ["brain.global", "brain.organisation"]) {
    const declared = await service(`/chain/kinds/${key}`, {
      method: "PUT",
      body: JSON.stringify({ key, declaredBy: "brain", description: key, shape: "flag", choices: [], mode: "narrowing", default: true, rules: true, levels: ["platform", "unit"], unitPermission: "manage", personWriter: "heads" })
    });

    if (!declared.ok) throw new Error(`the brain's kind ${key} was refused: ${declared.status} ${await declared.text()}`);
  }

  // bmo-artifact's storage setting, declared as bmo-artifact declares it as it stands (its `docs/artifact.md`, 「The
  // setting」).
  const storage = await service("/chain/kinds/artifact.storage", {
    method: "PUT",
    body: JSON.stringify({
      key: "artifact.storage",
      declaredBy: "artifact",
      description: "artifact.storage",
      shape: "json",
      choices: [],
      mode: "nearest",
      rules: false,
      levels: ["platform", "unit"],
      unitPermission: "manage",
      personWriter: "heads"
    })
  });

  if (!storage.ok) throw new Error(`the artifact's storage kind was refused: ${storage.status} ${await storage.text()}`);

  // bmo-mail's servers a link offers, declared as bmo-mail declares it as it stands (its `docs/api.md`, 「Servers」).
  const mailServers = await service("/chain/kinds/mail.servers", {
    method: "PUT",
    body: JSON.stringify({
      key: "mail.servers",
      declaredBy: "mail",
      description: "mail.servers",
      shape: "json",
      choices: [],
      mode: "layered",
      rules: false,
      levels: ["platform", "unit"],
      unitPermission: "manage",
      personWriter: "heads"
    })
  });

  if (!mailServers.ok) throw new Error(`the mail servers kind was refused: ${mailServers.status} ${await mailServers.text()}`);

  const bmoOwner = users.find((user) => user.name === "org-group-person");

  if (bmoOwner === undefined) throw new Error("org-group-person stands in no users list");
  ownedBmo = Number(bmoOwner.user);

  const adminRow = users.find((user) => user.name === ACCOUNTS[0]![0]);

  if (adminRow === undefined) throw new Error("the first fixture account stands in no users list");
  adminUser = Number(adminRow.user);

  for (const [name] of ACCOUNTS) {
    const row = users.find((user) => user.name === name);

    if (row !== undefined) adminUsers.add(String(row.user));
  }

  usageMember = users.find((user) => user.name === "usage-items-member")?.user ?? null;

  const reach = users.find((user) => user.name === "reach-person");

  if (reach === undefined) throw new Error("reach-person stands in no users list");
  reachPerson = Number(reach.user);

  const subjectRow = users.find((user) => user.name === "person-agents-subject");

  if (subjectRow === undefined) throw new Error("person-agents-subject stands in no users list");
  agentsSubject = Number(subjectRow.user);
  const ownOnly = users.find((user) => user.name === "agent-login");

  if (ownOnly === undefined) throw new Error("agent-login stands in no users list");

  ownSupplyOnly.add(ownOnly.user);

  const localMember = users.find((user) => user.name === "local-ai-member");

  if (localMember === undefined) throw new Error("local-ai-member stands in no users list");

  ownSupplyOnly.add(localMember.user);
  localAiOwners.add(localMember.user);

  for (const name of ["first-sign-in-1280", "first-sign-in-360"]) {
    const first = users.find((user) => user.name === name);

    if (first === undefined) throw new Error(`${name} stands in no users list`);
    ownSupplyOnly.add(first.user);
  }
  guideAdministrator = users.find((user) => user.name === "guide-admin")?.user ?? null;

  // The media room's reader and the sticker room's each have a sender of their own, linked as the administrator links
  // one, naming himself.
  // The invite room's leaver at the desk's width has one too, which said something in that room.
  for (const [name, sender] of [["pictures", PICTURES_SENDER], ["stickers", STICKERS_SENDER], ["session-acts", SESSION_SENDER], [INVITE_ACCOUNTS.leavers[0].name, LEAVER_SENDER]] as const) {
    const reader = users.find((user) => user.name === name);

    if (reader === undefined) throw new Error(`${name} stands in no users list`);

    const linked = await service(`/users/${reader.user}/senders/${sender}`, { method: "PUT" });

    if (!linked.ok) throw new Error(`the ${name} sender link was refused: ${linked.status} ${await linked.text()}`);
  }

  // The messengers section's readers' nodes, as the agency's records hold them (docs/accounts.md, 「A person's messenger
  // accounts」): one stands on a node of their own and is designated onto a second, their default; one reaches a single
  // node, which the agency's node list labels; one reaches a node their accounts were set on while it was theirs, then
  // no longer does.
  const accountOf = (name: string): string => {
    const reader = users.find((user) => user.name === name);

    if (reader === undefined) throw new Error(`${name} stands in no users list`);

    return reader.user;
  };
  const record = (ownerAccount: string, node: string, own: boolean, coOwned: boolean, isDefault: boolean) =>
    ({ ownerAccount, node, own, coOwned, default: isDefault, setAt: 1, linked: false });
  const goneReader = accountOf("messenger-gone-node");

  personNodes.push(
    record(accountOf("messenger-nodes"), "node-own", true, false, false),
    record(accountOf("messenger-nodes"), "node-shared", false, false, true),
    record(accountOf("messenger-one-node"), "node-a", true, false, true),
    record(goneReader, "node-retired", true, false, true),
    record(goneReader, "node-b", false, true, false)
  );

  for (const chat of ["chat-a", "chat-b"]) {
    const set = await service(`/users/${goneReader}/messengers/${chat}`, { method: "PUT", body: JSON.stringify({ mode: "node", node: "node-retired" }) });

    if (!set.ok) throw new Error(`the ${chat} account of messenger-gone-node was refused: ${set.status} ${await set.text()}`);
  }

  personNodes.splice(personNodes.findIndex((one) => one.node === "node-retired"), 1);

  // A node service a unit declares, read on a node alone and shown by its own name (docs/accounts.md, 「Node services」).
  const declared = await service("/node-services/desk-mail", { method: "PUT", body: JSON.stringify({ key: "desk-mail", label: "Desk Mail" }) });

  if (!declared.ok) throw new Error(`the node service desk-mail was refused: ${declared.status} ${await declared.text()}`);

  // The conversation history's reader holds their own messenger account on both chat services, which the rows of the
  // group are.
  const keepingReader = users.find((user) => user.name === "messenger-keeping");

  if (keepingReader === undefined) throw new Error("messenger-keeping stands in no users list");

  for (const chat of ["chat-a", "chat-b"]) {
    const set = await service(`/users/${keepingReader.user}/messengers/${chat}`, { method: "PUT", body: JSON.stringify({ mode: "own" }) });

    if (!set.ok) throw new Error(`the ${chat} account of messenger-keeping was refused: ${set.status} ${await set.text()}`);
  }

  // The system mail set to the stand-in's server, and each account security member's email kept and verified through
  // the link it was mailed.
  const mailSet = await service("/mail", { method: "PUT", body: JSON.stringify({ server: "relay-a", from: "system@example.test", fromName: "BMO", secret: null }) });

  if (!mailSet.ok) throw new Error(`the system mail was refused: ${mailSet.status} ${await mailSet.text()}`);

  for (const [name] of SECURITY_MEMBERS) {
    const one = users.find((user) => user.name === name);

    if (one === undefined) throw new Error(`${name} stands in no users list`);

    const own = { authorization: `Bearer ${TOKEN}`, "owner-key": one.user, "content-type": "application/json" };
    const at = `http://127.0.0.1:${serverPort}/users/${one.user}`;
    const profiled = await fetch(`${at}/profile`, { method: "POST", headers: own, body: JSON.stringify({ fullName: name, jobTitle: "", landline: "", mobile: "", email: `${name}@example.test` }) });
    const asked = await fetch(`${at}/email/verification`, { method: "POST", headers: own, body: JSON.stringify({ linkBase: origin }) });
    const link = String((sentMails.at(-1) as { text?: string } | undefined)?.text ?? "");
    const token = /token=([^\s]+)/.exec(link)?.[1] ?? "";
    const verified = await fetch(`http://127.0.0.1:${serverPort}/email-verifications/${token}`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}` } });

    if (!profiled.ok || !asked.ok || !verified.ok) throw new Error(`${name}'s email was not verified: ${profiled.status} ${asked.status} ${verified.status}`);
  }

  console.log(origin);
  // The stand-in bmo-mail, whose `GET /sent` the account security files read the mails from.
  console.log(`BMO_CONSOLE_TEST_MAIL=${mailAddress}`);
  // The features file a test writes and takes back, which the console reads at each page (tests/browser/sidebar-features.test.ts).
  console.log(`BMO_CONSOLE_TEST_FEATURES=${join(scratch, "console-features.toml")}`);
} catch (error) {
  console.error(error);
  await stop(true, 1);
}
