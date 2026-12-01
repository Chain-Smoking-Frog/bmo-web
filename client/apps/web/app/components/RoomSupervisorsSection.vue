<template>
  <!-- The supervisors that answer a room, at the head of the room information's members tab for the owner in a room he
       may change (docs/web.md, the room screen's members tab): every supervisor standing in the room, named by it or called
       in by its own account being one of its members, each with the account it answers in and its switch; a named
       one whose bot is not in the room is taken out by its remove button, one whose bot is there is held by the bot
       and says so, and the add select names one more, showing the ones whose bots are in the room unchosen. Where the
       owner's account cannot answer the room, a supervisor whose own account is not in it says it cannot answer,
       every candidate stands disabled, and one line says why. -->
  <section class="mb-4 flex min-w-0 flex-col gap-2" data-room-supervisors :aria-busy="saving">
    <h3 class="text-sm font-medium text-highlighted">{{ $t("room.label.supervisors") }}</h3>

    <ContentSkeleton v-if="view === null && failed === ''" :rows="1" :label="$t('room.status.supervisors_loading')">
      <div class="flex h-12 items-center gap-2">
        <USkeleton class="size-8 shrink-0 rounded-full" />
        <SkeletonBar class="h-4 w-32" />
      </div>
    </ContentSkeleton>

    <template v-else-if="view !== null">
      <ul v-if="view.standing.length > 0" class="flex min-w-0 flex-col" data-room-supervisor-rows>
        <li v-for="supervisor in view.standing" :key="supervisor.name" class="flex min-w-0 flex-col" :data-room-supervisor="supervisor.name">
          <div class="flex min-h-12 min-w-0 items-center gap-2">
            <div class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-sm text-highlighted">{{ supervisor.label }}</span>
              <span class="text-sm text-muted" data-room-supervisor-voice>
                {{ $t(voiceKey(supervisor)) }}
              </span>
            </div>
            <UButton
              v-if="supervisor.named && !supervisor.byAccount"
              size="sm"
              variant="ghost"
              color="neutral"
              :label="$t('room.action.supervisor_remove')"
              :disabled="saving"
              data-room-supervisor-remove
              @click="void setNamed(view.supervisors.filter((name) => name !== supervisor.name))"
            />
            <USwitch
              :model-value="supervisor.on"
              :disabled="saving"
              :aria-label="$t('room.aria.supervisor_answering', { name: supervisor.label })"
              data-room-supervisor-switch
              @update:model-value="(on: boolean) => void setAnswering(supervisor.name, on)"
            />
          </div>
          <p v-if="supervisor.byAccount" class="text-sm text-toned">{{ $t("room.message.supervisor_by_account") }}</p>
        </li>
      </ul>

      <ChoiceSelect
        v-if="addable.length > 0"
        :model-value="undefined"
        :items="addable"
        value-key="value"
        :placeholder="$t('room.label.supervisor_add')"
        :aria-label="$t('room.label.supervisor_add')"
        :disabled="saving"
        class="w-full sm:w-64"
        data-room-supervisor-add
        @update:model-value="(name: string) => void setNamed([...view!.supervisors, name])"
      />
      <p v-if="ownerVoiceText !== ''" class="text-sm text-toned" data-room-owner-voice>{{ ownerVoiceText }}</p>
      <p class="text-sm text-toned">{{ $t("room.message.supervisors_room_rule") }}</p>
    </template>

    <p v-if="saving" role="status" class="sr-only">{{ $t("room.status.supervisors_saving") }}</p>
    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import type { RoomNamedSupervisors, RoomSupervisorAnswering, RoomSupervisorStanding, RoomSupervisorsView } from "#shared/types";

interface Props {
  chatId: number;
}

const props = defineProps<Props>();

const { t } = useI18n();

// What the receiver last answered: null until read.
const view = ref<RoomSupervisorsView | null>(null);
const saving = ref(false);
const failed = ref("");

// The supervisors the room may still name, each by its label with its name under it, then the ones whose bots are in
// the room and not named, shown with their mark and never chosen: inviting the bot is what called them. None of the
// candidates has its own account in the room, so each would answer in the owner's account, and stands disabled where
// that account cannot answer.
const addable = computed(() => [
  ...(view.value?.candidates ?? []).map((one) => ({ label: one.label, value: one.name, description: one.name, disabled: view.value?.ownerVoice != null })),
  ...(view.value?.standing ?? [])
    .filter((one) => one.byAccount && !one.named)
    .map((one) => ({ label: one.label, value: one.name, description: t("room.label.bot_in_room"), disabled: true }))
]);

// Why the owner's account cannot answer the room, by the chat service's name; empty where it can.
const ownerVoiceText = computed(() => {
  const blocked = view.value?.ownerVoice;

  if (blocked == null) return "";

  return t(blocked.why === "read-only" ? "room.message.owner_voice_read_only" : "room.message.owner_voice_down", { service: blocked.service });
});

// The account a standing supervisor answers in: its bot where the bot is in the room, its own account, the owner's,
// or none where the owner's cannot answer; in a room on the console's record alone, its own name.
function voiceKey(supervisor: RoomSupervisorStanding): string {
  if (supervisor.voice === "record") return "room.label.answers_as_itself";
  if (supervisor.byAccount) return "room.label.bot_in_room";
  if (supervisor.voice === "own-account") return "room.label.answers_by_bot";

  return view.value?.ownerVoice == null ? "room.label.answers_by_owner" : "room.label.answers_none";
}

async function read(): Promise<void> {
  try {
    view.value = await $fetch<RoomSupervisorsView>(`/api/rooms/${props.chatId}/supervisors`);
    failed.value = "";
  } catch (error) {
    failed.value = failureText(error, t("room.error.supervisors_read_failed"));
  }
}

// The room's names written whole, then the section read again as the receiver holds the room now.
async function setNamed(next: string[]): Promise<void> {
  saving.value = true;
  failed.value = "";

  try {
    await $fetch<RoomNamedSupervisors>(`/api/rooms/${props.chatId}/supervisors`, { method: "PUT", body: { supervisors: next } });
    await read();
  } catch (error) {
    failed.value = failureText(error, t("room.error.supervisors_save_failed"));
  } finally {
    saving.value = false;
  }
}

// A supervisor turned off or on in the room, its row standing as the receiver answers.
async function setAnswering(name: string, on: boolean): Promise<void> {
  saving.value = true;
  failed.value = "";

  try {
    const answered = await $fetch<RoomSupervisorAnswering>(`/api/rooms/${props.chatId}/supervisors/${encodeURIComponent(name)}/answering`, {
      method: "PUT",
      body: { on }
    });
    const row = view.value?.standing.find((one) => one.name === answered.name);

    if (row !== undefined) row.on = answered.on;
  } catch (error) {
    failed.value = failureText(error, t("room.error.supervisor_answering_failed"));
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  void read();
});
</script>
