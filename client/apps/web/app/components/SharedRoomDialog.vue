<template>
  <!-- A room shared with other servers, made by its title or come into by the invite code another person handed over
       (docs/web.md, 「Shared rooms」). A refusal is said under the field and nothing is made. -->
  <SettingsDialog :key="openings" v-model:open="open" :title="$t(joining ? 'room.title.room_join' : 'room.title.room_share')" :dirty="changes">
    <form id="shared-room-form" class="flex min-w-0 flex-col gap-3" @submit.prevent="void send()">
      <UFormField required v-if="joining" :label="$t('room.label.invite_code')" name="code">
        <UTextarea v-model="text" class="w-full" :rows="4" autofocus data-shared-room-code />
      </UFormField>
      <UFormField required v-else :label="$t('room.label.room_open_title')" name="title">
        <UInput v-model="text" class="w-full" :maxlength="ROOM_TITLE_LIMIT" autofocus data-shared-room-title />
      </UFormField>
      <p v-if="failure !== ''" role="alert" class="text-sm text-error" data-shared-room-failure>{{ failure }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" @click="close()" />
      <UButton type="submit" form="shared-room-form" :label="$t(joining ? 'room.action.room_join' : 'room.action.room_open')" :disabled="text.trim() === '' || busy" :loading="busy" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useOpenings } from "bmo-ui/app/domain/openings";

import { ROOM_TITLE_LIMIT } from "#shared/config";

import type { RoomAdded } from "#shared/types";

// Which of the two the dialog does; it is closed while neither is asked.
const way = defineModel<"share" | "join" | null>("way", { required: true });
const emit = defineEmits<{ added: [room: RoomAdded] }>();

const { t } = useI18n();

const open = computed<boolean>({
  get: () => way.value !== null,
  set: (standing) => {
    if (!standing) way.value = null;
  }
});
// The way the dialog was last opened in, so it keeps its words while it closes.
const joining = ref(way.value === "join");
const text = ref("");
const busy = ref(false);
const failure = ref("");

const openings = useOpenings(() => open.value);
const changes = useOpenedWith(() => [text.value], { open });

async function send(): Promise<void> {
  busy.value = true;
  failure.value = "";

  try {
    const room = await $fetch<RoomAdded>(joining.value ? "/api/rooms/join" : "/api/rooms/shared", {
      method: "POST",
      body: joining.value ? { code: text.value.trim() } : { title: text.value.trim() }
    });

    way.value = null;
    emit("added", room);
  } catch (error) {
    failure.value = failureText(error, t(joining.value ? "room.error.room_join" : "room.error.open_failed"));
  } finally {
    busy.value = false;
  }
}

watch(
  way,
  (standing) => {
    if (standing === null) return;

    joining.value = standing === "join";
    text.value = "";
    failure.value = "";
  },
  { immediate: true }
);
</script>
