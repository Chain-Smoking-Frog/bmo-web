// The fixture accounts the console-driven tests sign in with.

// The accounts the console-driven tests sign in with, each by the name and password its file names. Each is a
// platform administrator, so its screen reaches every section. The first is the owner's account too: the data move
// takes it as the move's administrator and links the owner's sender to it, so a file that reads the owner's words as
// the reader's own signs in with it (docs/accounts.md, 「The owner's account」).
export const ACCOUNTS: readonly [string, string][] = [
  ["agent-topbar", "fixture-password-1558"],
  ["pictures", "fixture-password-2262"],
  ["permanent-delete", "fixture-password-3611"],
  ["todo-workspace", "fixture-password-4246"],
  ["secret-request", "fixture-password-2649"],
  ["todo-raise", "fixture-password-2871"],
  ["supply-keys", "fixture-password-4414"],
  ["person-agents", "fixture-password-3370"],
  ["qa-admin", "fixture-password-3765"],
  ["session-acts", "fixture-password-4115"],
  ["tree-admin", "fixture-password-4611"],
  ["sign-in-admin", "fixture-password-5201"],
  ["security-admin", "fixture-password-5100"]
];

// The account security files' members, by the name and password each signs in with; each keeps the email
// `<name>@example.test`, verified through the mail the stand-in bmo-mail keeps.
export const SECURITY_MEMBERS: readonly [string, string][] = [
  ["security-forgot-1280", "fixture-password-5101"],
  ["security-factor-1280", "fixture-password-5103"],
  ["security-target-1280", "fixture-password-5105"]
];

// The member accounts a test signs in with to read a section by its permission rather than as the administrator,
// each with the console sections it is given once the console answers (docs/accounts.md, 「Console sections」).
// A member is made by the user script without the administrator flag, and its sections are written whole as the
// administrator's screen writes them.
export const MEMBERS: readonly { name: string; password: string; sections: readonly { section: string; read: boolean; write: boolean }[] }[] = [
  {
    name: "room-writer",
    password: "fixture-password-2401",
    sections: [
      { section: "rooms", read: true, write: true },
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
  {
    name: "tester",
    password: "fixture-password-3766",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The person the permanent delete's file deletes for good (tests/browser/permanent-delete.test.ts).
  {
    name: "removal-target-1280",
    password: "fixture-password-3620",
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
  // The member a tab signs in as once another login has signed out of it (tests/browser/sign-in-sidebar.test.ts).
  {
    name: "sign-in-member",
    password: "fixture-password-5202",
    sections: [
      { section: "rooms", read: true, write: false },
      { section: "account", read: true, write: true }
    ]
  },
  // The person whose agents an administrator reads and removes one of, who never signs in.
  {
    name: "person-agents-subject",
    password: "fixture-password-3371",
    sections: [
      { section: "account", read: true, write: true }
    ]
  },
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
  // The account security file's members, each with a verified email: one who forgets their password, one who sets up a
  // second factor and one whose password the administrator resets (tests/browser/account-security.test.ts).
  ...SECURITY_MEMBERS.map(([name, password]) => ({
    name,
    password,
    sections: [
      { section: "rooms", read: true, write: true },
      { section: "account", read: true, write: true }
    ]
  }))
];
