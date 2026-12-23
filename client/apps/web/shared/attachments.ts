// What reaches each of a reader's agents beyond what their line carries (docs/web.md, 「System and organisation」, the agents tab
// at the reader's own node; the agency's `docs/api.md`, 「attachments」): the skills and MCP items the reader attached to it, from those
// they own or installed. A skill or an MCP item reaches no agent it is not attached to. Beside them stand the agent's
// built-ins, the skills and MCP tools the system hands it of its own, each used or held off by a checkbox, where the
// delegation chain lets the reader change them and no declaration holds them fixed.

import type { OwnPermission } from "./own-agents";

/** The two kinds of item an agent is given by attaching. */
export type AttachedKind = "skills" | "mcp";

/** One agent that takes attachments: one of the reader's supervisors, their BMO first, or one of their role agents. */
export interface AttachmentHolder {
  kind: "supervisor" | "agent";
  name: string;
  label: string | null;
  role: string | null;
  line: string | null;
  // Whether the agent's line takes attached skills and attached MCP items at all.
  takes: Record<AttachedKind, boolean>;
  skills: string[];
  mcp: string[];
  // What the system hands the agent of its own, each with whether it uses it.
  builtIn: Record<AttachedKind, BuiltInItem[]>;
  // Whether the declaration the agent is given of holds its built-ins as declared.
  builtInFixed: boolean;
}

/** A skill or a set of MCP tools the system hands an agent of its own: its name, its title and description where it
 * carries them, and whether the agent uses it. */
export interface BuiltInItem {
  name: string;
  title: string | null;
  titles: Record<string, string>;
  description: string | null;
  on: boolean;
}

/** An item the reader may attach: its name, its title in the maker's language and by locale, and whether it is the
 * reader's own or installed from the store. */
export interface AttachableItem {
  name: string;
  title: string | null;
  titles: Record<string, string>;
  origin: "own" | "installed";
}

/** The reader's holders and every item they may attach to them. */
export interface Attachments {
  holders: AttachmentHolder[];
  skills: AttachableItem[];
  mcp: AttachableItem[];
  // Whether the reader may change what their agents are handed, and who decided where they may not.
  may: OwnPermission;
}

/** What a holder is given, written whole: the items attached, and the built-ins it uses where the write sets them,
 * left as they stand where it names none. */
export interface AttachmentChange {
  skills: string[];
  mcp: string[];
  builtIn?: Record<AttachedKind, string[]>;
}
