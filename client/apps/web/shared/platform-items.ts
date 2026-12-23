import type { AppName } from "./apps";

// What the apps, tools and skills tab lists for one node (docs/web.md, 「System and organisation」, the apps tab).

/** A role, a supervisor or a role agent that uses an item; an agent stands only where its role does not use it. */
export interface PlatformItemUser {
  kind: "role" | "supervisor" | "agent";
  name: string;
  label: string | null;
}

export type PlatformKind = "app" | "tool" | "skill";

/** One thing a plugin or an app holds. */
export interface PlatformPart {
  kind: PlatformKind | "mcp";
  name: string;
  titles: Record<string, string>;
}

/** One app, tool or skill. A kind, source and name together name it. */
export interface PlatformItem {
  kind: PlatformKind;
  // The kinds it is listed under: its own, or for a shared plugin those of what it holds.
  kinds: PlatformKind[];
  // An app's key, a tool's `namespace/name`, or a skill's or MCP server's name.
  name: string;
  title: string | null;
  titles: Record<string, string>;
  description: string | null;
  descriptions: Record<string, string>;
  // The app it is or belongs to, none where it belongs to none.
  app: AppName | null;
  // Where it comes from; `own` and `installed` are the reader's own.
  source: "app" | "tool-host" | "agency" | "extension" | "own" | "installed";
  // Who made it, by name; none where nothing says, and for the reader's own, which `source` says.
  maker: string | null;
  // The marketplace's id of the plugin it is, none for what is no plugin.
  plugin: string | null;
  // What a plugin or an app holds.
  holds: PlatformPart[];
  // Whether it is for the system alone, which no holder is shown.
  system: boolean;
  // Who uses it, the roles among them named only to a reader of agent management.
  users: PlatformItemUser[];
  // Whether a role uses it that this reader is not told the name of.
  usedByRole: boolean;
  // Who of all the supervisors have it: anyone's, or the administrator's alone.
  supervisors: "all" | "administrator" | null;
}

export interface PlatformItems {
  items: PlatformItem[];
}
