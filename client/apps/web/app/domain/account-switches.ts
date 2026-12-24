import type { Ref } from "vue";

// A switch the signed-in account holds, which the server keeps under its own address.
function accountSwitch(key: string, address: string, unset: boolean) {
  return {
    use: (): Ref<boolean> => useState<boolean>(key, () => unset),

    // The switch as the server keeps it, null where it could not be read, so the caller keeps what it holds.
    async read(fetcher: (address: string) => Promise<unknown>): Promise<boolean | null> {
      let answer: { shown?: unknown };

      try {
        answer = (await fetcher(address)) as { shown?: unknown };
      } catch {
        return null;
      }

      if (typeof answer.shown !== "boolean") throw new Error(`${address} answered shown ${JSON.stringify(answer.shown)}, which is no choice`);

      return answer.shown;
    },

    // Taken at once and kept against the account; a refusal puts back what was kept and is thrown to the screen.
    async choose(chosen: Ref<boolean>, shown: boolean): Promise<void> {
      const before = chosen.value;

      chosen.value = shown;

      try {
        await $fetch(address, { method: "PUT", body: { shown } });
      } catch (error) {
        chosen.value = before;
        throw error;
      }
    }
  };
}

// Whether the signed-in account's own photo stands beside its messages (docs/web.md, 「One photo to a run」).
export const { use: useOwnPhoto, read: readOwnPhoto, choose: chooseOwnPhoto } = accountSwitch("own-photo", "/api/account/own-photo", false);

// Whether the signed-in account sees the thinking line on a room's screen (docs/web.md, 「Settings」).
export const { use: useRoomThinking, read: readRoomThinking, choose: chooseRoomThinking } = accountSwitch("room-thinking", "/api/account/room-thinking", true);
