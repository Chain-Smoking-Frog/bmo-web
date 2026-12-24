<template>
  <!-- A room's avatar mode, at the head of the room information's members tab and under the add dialog's reason
       (docs/web.md, the room screen's members entry): where it is on, supervisors may answer the room in a person's own
       messenger account, and where it is off only in a bot account. It stands only where the server offers it, and is
       sent as it is pressed; one the receiver refused springs back, its refusal under it. -->
  <div v-if="held?.offered" class="flex flex-col">
    <SettingsRow :label="$t('room_info.label.avatar_mode')">
      <template #description>
        <span class="whitespace-pre-line text-sm text-muted">{{ $t("room_info.label.avatar_mode_hint") }}</span>
      </template>
      <USwitch
        :model-value="held.on"
        :loading="writing"
        :disabled="writing"
        :aria-label="$t('room_info.label.avatar_mode')"
        @update:model-value="(on: boolean) => void set(on)"
      />
    </SettingsRow>
    <p v-if="held.on && !held.answered && !writing" role="status" class="pb-2 text-sm text-warning">{{ $t("room_info.label.avatar_mode_unanswered") }}</p>
    <p v-if="failure !== ''" role="alert" class="break-words pb-2 text-sm text-error">{{ failure }}</p>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useRoomAvatarMode } from "~/domain/room-avatar-mode";

interface Props {
  chatId: number;
}

const props = defineProps<Props>();
const emit = defineEmits<{ turned: [] }>();

const { t } = useI18n();

const { held, writing, read } = useRoomAvatarMode(props.chatId);
const failure = ref("");

// The switch stands as pressed while the write runs and as the receiver answers once it is through; a refusal puts
// it back and is said under it.
async function set(on: boolean): Promise<void> {
  if (held.value === null || writing.value) return;

  const stood = held.value.on;

  held.value.on = on;
  writing.value = true;
  failure.value = "";

  try {
    const answered = await $fetch<{ on: boolean }>(`/api/rooms/${props.chatId}/avatar-mode`, { method: "PUT", body: { on } });

    held.value.on = answered.on;
    emit("turned");
    await read();
  } catch (error) {
    held.value.on = stood;
    failure.value = failureText(error, t("room_info.error.avatar_mode_failed"));
  } finally {
    writing.value = false;
  }
}

onMounted(() => void read());
</script>
