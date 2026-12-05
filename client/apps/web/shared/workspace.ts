// An item's workspace as the agency answers it (its `docs/worker-slots.md`, 「An item's workspace」): the item's job
// branch in every repository it stands in, the item's jobs, and the files it changes alike with another item at work.
// The console vendors a published client older than these routes, so the shapes are written here as the agency's
// `docs/openapi.json` states them.

/** One file a branch changes against its main: lines added and removed, none for a binary or untracked file, and
 * whether the change is still open in the checkout rather than committed. */
export interface WorkspaceFile {
  path: string;
  added: number | null;
  removed: number | null;
  open: boolean;
}

/** The dev server of the checkout standing on the branch: whether it runs, the addresses it listens on, the last
 * lines of its log. */
export interface WorkspaceDevServer {
  checkout: string;
  running: boolean;
  addresses: string[];
  log: string;
  logTail: string[];
}

/** The item's branch in one repository. */
export interface WorkspaceBranch {
  repository: string;
  branch: string;
  checkout: string | null;
  path: string | null;
  main: string;
  ahead: number;
  behind: number;
  landed: boolean;
  files: WorkspaceFile[];
  patch: string;
  patchCut: boolean;
  devServer: WorkspaceDevServer | null;
}

/** Files two items at work change alike in one repository, `clash` those git cannot merge. */
export interface WorkspaceOverlap {
  repository: string;
  items: number[];
  files: string[];
  clash: string[];
}

/** One job of the item, newest first; `lastStage` where it is under review at the last stage of its plan, which the
 * owner's pass hands to its close. */
export interface WorkspaceJob {
  id: number;
  state: string;
  workerName: string;
  lastStage: boolean;
}

export interface Workspace {
  itemId: number;
  branch: string;
  atWork: boolean;
  jobs: WorkspaceJob[];
  branches: WorkspaceBranch[];
  overlaps: WorkspaceOverlap[];
}

export interface WorkspaceOverlaps {
  overlaps: WorkspaceOverlap[];
}

export interface WorkspaceCleaned {
  lines: string[];
}

// What one board row is told of the overlaps: the other items at work changing its files, and whether git could not
// merge the branches.
export interface RowOverlap {
  items: number[];
  clash: boolean;
}
