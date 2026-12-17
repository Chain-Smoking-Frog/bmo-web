import { getCurrentInstance, onMounted } from "vue";

import type { RunAction } from "#shared/types";
import type { Ref } from "vue";

// Which of a running round's two lists the reader last left folded away, one choice per sort, kept in the browser it
// was made in. It is where the next running round starts, and nothing more: every row, and every chip on it, folds
// and spreads its own list on its own.

const RUN_ACTIONS_KEY = "bmo-web.run-actions";

export type RunActionsFolds = Record<RunAction["kind"], boolean>;

export interface RunActionsFold {
  folded: Ref<RunActionsFolds>;
  setFolded: (kind: RunAction["kind"], next: boolean) => void;
}

let restoredRunActions = false;

// A choice kept in this browser is put back once the component asking for it has mounted, so the attributes the
// server drew are not left standing on the elements.
function afterMount(restore: () => void): void {
  if (getCurrentInstance() === null) {
    restore();
    return;
  }

  onMounted(restore);
}

export function useRunActionsFold(): RunActionsFold {
  const folded = useState<RunActionsFolds>("bmo-run-actions", () => ({ context: true, tool: true }));

  if (import.meta.client && !restoredRunActions) {
    restoredRunActions = true;
    afterMount(() => {
      folded.value = readRunActionsFold();
    });
  }

  function setFolded(kind: RunAction["kind"], next: boolean): void {
    folded.value = { ...folded.value, [kind]: next };

    if (import.meta.client) {
      try {
        window.localStorage.setItem(RUN_ACTIONS_KEY, JSON.stringify(folded.value));
      } catch {
        // A browser that refuses storage still keeps the fold as it stands for this visit.
      }
    }
  }

  return { folded, setFolded };
}

function readRunActionsFold(): RunActionsFolds {
  try {
    const raw = window.localStorage.getItem(RUN_ACTIONS_KEY);

    return readRunActionsFolds(raw === null ? null : JSON.parse(raw));
  } catch {
    return { context: true, tool: true };
  }
}

// What was kept, read back one sort at a time: anything that is not a kept choice of that sort stands it folded.
export function readRunActionsFolds(value: unknown): RunActionsFolds {
  const kept = typeof value === "object" && value !== null ? (value as Partial<Record<string, unknown>>) : {};

  return { context: kept.context !== false, tool: kept.tool !== false };
}
