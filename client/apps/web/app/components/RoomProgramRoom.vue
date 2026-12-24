<template>
  <!-- The other room's session a room is linked to, at the head of the room information's members tab, for every
       reader of the room, and the unlink for whoever governs it (docs/web.md, the room screen's members entry). It
       stands only in a linked room. -->
  <div v-if="held?.linked" class="flex flex-col">
    <SettingsRow :label="$t('room_info.label.program_room')">
      <template #description>
        <span class="break-words text-sm text-muted">{{
          held.title === null ? $t("room_info.label.program_room_other") : $t("room_info.label.program_room_of", { room: held.title })
        }}</span>
      </template>
      <UButton
        v-if="held.unlinks"
        color="neutral"
        variant="subtle"
        :label="$t('room_info.action.unlink')"
        :loading="busy"
        :disabled="busy"
        @click="void unlink()"
      />
    </SettingsRow>
    <p v-if="failure !== ''" role="alert" class="break-words pb-2 text-sm text-error">{{ failure }}</p>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";

import type { RoomProgramRoom } from "#shared/types";

interface Props {
  chatId: number;
}

const props = defineProps<Props>();
const emit = defineEmits<{ unlinked: [] }>();

const { t } = useI18n();
const confirm = useConfirm();

// Nothing stands until the read lands, and nothing where it fails: a link is only shown as the receiver holds it.
const held = ref<RoomProgramRoom | null>(null);
const failure = ref("");
const busy = ref(false);

async function read(): Promise<void> {
  try {
    held.value = await $fetch<RoomProgramRoom>(`/api/rooms/${props.chatId}/program-room`);
  } catch {
    held.value = null;
  }
}

async function unlink(): Promise<void> {
  if (busy.value) return;

  const asked = { title: t("room_info.question.unlink"), item: held.value?.title ?? undefined, confirm: t("room_info.action.unlink") };

  if (!(await confirm(asked))) return;

  busy.value = true;
  failure.value = "";

  try {
    await $fetch(`/api/rooms/${props.chatId}/program-room`, { method: "DELETE" });
    held.value = null;
    emit("unlinked");
  } catch (error) {
    failure.value = failureText(error, t("room_info.error.unlink_failed"));
  } finally {
    busy.value = false;
  }
}

onMounted(() => void read());
</script>
