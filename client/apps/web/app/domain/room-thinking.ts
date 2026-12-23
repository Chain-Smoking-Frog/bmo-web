import type { Ref } from "vue";

const ADDRESS = "/api/account/room-thinking";

// Whether the signed-in account sees the thinking line on a room's screen (docs/web.md, 「Settings」).
export function useRoomThinking(): Ref<boolean> {
  return useState<boolean>("room-thinking", () => true);
}

// The switch as the server keeps it, null where it could not be read, so the caller keeps what it holds.
export async function readRoomThinking(fetcher: (address: string) => Promise<unknown>): Promise<boolean | null> {
  let answer: { shown?: unknown };

  try {
    answer = (await fetcher(ADDRESS)) as { shown?: unknown };
  } catch {
    return null;
  }

  if (typeof answer.shown !== "boolean") throw new Error(`${ADDRESS} answered shown ${JSON.stringify(answer.shown)}, which is no choice`);

  return answer.shown;
}

// Taken at once and kept against the account; a refusal puts back what was kept and is thrown to the screen.
export async function chooseRoomThinking(chosen: Ref<boolean>, shown: boolean): Promise<void> {
  const before = chosen.value;

  chosen.value = shown;

  try {
    await $fetch(ADDRESS, { method: "PUT", body: { shown } });
  } catch (error) {
    chosen.value = before;
    throw error;
  }
}
