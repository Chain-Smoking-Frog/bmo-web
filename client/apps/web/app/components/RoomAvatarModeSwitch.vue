<template>
  <!-- A room's avatar mode, at the head of the room information's members tab for whoever governs the room
       (docs/web.md, the room screen's members entry): where it is on, supervisors may answer the room in a person's own
       messenger account, and where it is off only in a bot account. It stands only in a room a chat service carries,
       and is sent as it is pressed; one the receiver refused springs back, its refusal under it. -->
  <div v-if="held !== null && held.chatService" class="mb-2 flex flex-col">
    <SettingsRow :label="$t('room_info.label.avatar_mode')">
      <template #description>
        <span class="whitespace-pre-line text-sm text-muted">{{ $t("room_info.label.avatar_mode_hint") }}</span>
      </template>
      <USwitch
        :model-value="held.on"
        :loading="busy"
        :disabled="busy"
        :aria-label="$t('room_info.label.avatar_mode')"
        @update:model-value="(on: boolean) => void set(on)"
      />
    </SettingsRow>
    <p v-if="failure !== ''" role="alert" class="break-words pb-2 text-sm text-error">{{ failure }}</p>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import type { RoomAvatarMode } from "#shared/types";

interface Props {
  chatId: number;
}

const props = defineProps<Props>();
const emit = defineEmits<{ turned: [] }>();

const { t } = useI18n();

// Nothing stands until the read lands, and nothing where it fails: the switch is only shown as the receiver holds it.
const held = ref<RoomAvatarMode | null>(null);
const failure = ref("");
const busy = ref(false);

async function read(): Promise<void> {
  try {
    held.value = await $fetch<RoomAvatarMode>(`/api/rooms/${props.chatId}/avatar-mode`);
  } catch {
    held.value = null;
  }
}

// The switch stands as pressed while the write runs and as the receiver answers once it is through; a refusal puts
// it back and is said under it.
async function set(on: boolean): Promise<void> {
  if (held.value === null || busy.value) return;

  const stood = held.value.on;

  held.value.on = on;
  busy.value = true;
  failure.value = "";

  try {
    const answered = await $fetch<{ on: boolean }>(`/api/rooms/${props.chatId}/avatar-mode`, { method: "PUT", body: { on } });

    held.value.on = answered.on;
    emit("turned");
  } catch (error) {
    held.value.on = stood;
    failure.value = failureText(error, t("room_info.error.avatar_mode_failed"));
  } finally {
    busy.value = false;
  }
}

onMounted(() => void read());
</script>
