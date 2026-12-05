import type { Workspace } from "#shared/workspace";

// The workspace each item was last read with, and when, kept for the console's life: the progress tab built again
// shows it at once, and reads it afresh only once it is older than WORKSPACE_FRESH_MS or the item has moved
// (docs/web.md, 「An item's workspace」).

interface Kept {
  workspace: Workspace;
  standing: string;
  at: number;
}

const kept = new Map<number, Kept>();

// The workspace kept for the item, or none.
export function keptWorkspace(item: number): Workspace | null {
  return kept.get(item)?.workspace ?? null;
}

// Whether the item's kept workspace still stands for it: read under the same standing within `freshMs` of `now`.
export function workspaceFresh(item: number, standing: string, now: number, freshMs: number): boolean {
  const one = kept.get(item);

  return one !== undefined && one.standing === standing && now - one.at < freshMs;
}

// Keeps what the item was read with.
export function keepWorkspace(item: number, workspace: Workspace, standing: string, now: number): void {
  kept.set(item, { workspace, standing, at: now });
}
