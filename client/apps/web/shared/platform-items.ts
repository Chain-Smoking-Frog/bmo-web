import type { AppName } from "./apps";

// What the apps, tools and skills tab lists for one node (docs/web.md, 「System and organisation」, the apps tab).

/** A role, a supervisor or a role agent that uses an item; an agent stands only where its role does not use it. */
export interface PlatformItemUser {
  kind: "role" | "supervisor" | "agent";
  name: string;
  label: string | null;
}

/** One app, tool or skill. A kind, source and name together name it. */
export interface PlatformItem {
  kind: "app" | "tool" | "skill";
  // An app's key, a tool's `namespace/name`, or a skill's or MCP server's name.
  name: string;
  title: string | null;
  titles: Record<string, string>;
  description: string | null;
  // The app it is or belongs to, none where it belongs to none.
  app: AppName | null;
  // Where it comes from; `own` and `installed` are the reader's own.
  source: "app" | "tool-host" | "agency" | "extension" | "own" | "installed";
  // The service or publisher that made it; none where nothing says, and for the reader's own, which `source` says.
  maker: string | null;
  // Whether it is for the system alone, which no holder is shown.
  system: boolean;
  users: PlatformItemUser[];
}

export interface PlatformItems {
  items: PlatformItem[];
}
