import type { RoomAvatarMode } from "#shared/types";

/** A room's avatar mode as every place showing it holds it together: null until a read lands, and a read that fails
 * leaves what stood. */
export function useRoomAvatarMode(chatId: number) {
  const held = useState<RoomAvatarMode | null>(`room-avatar-mode:${chatId}`, () => null);

  async function read(): Promise<void> {
    try {
      held.value = await $fetch<RoomAvatarMode>(`/api/rooms/${chatId}/avatar-mode`);
    } catch {
      return;
    }
  }

  return { held, read };
}
