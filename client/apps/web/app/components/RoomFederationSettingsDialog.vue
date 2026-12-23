<template>
  <!-- A shared room's settings (docs/web.md, 「Shared rooms」): only what was changed is sent, and those of succession
       and earlier history stand for the owner alone. -->
  <SettingsDialog :key="openings" v-model:open="open" :title="$t('room_federation.title.settings')" :dirty="changes">
    <form id="room-federation-settings" class="flex min-w-0 flex-col gap-3" data-room-federation-settings @submit.prevent="void save()">
      <UFormField required :label="$t('room.label.room_open_title')" name="title">
        <UInput v-model="form.title" class="w-full" :maxlength="ROOM_TITLE_LIMIT" />
      </UFormField>
      <SettingsRow class="py-0!" :label="$t('room_federation.label.supervisors_allowed')">
        <USwitch :aria-label="$t('room_federation.label.supervisors_allowed')" v-model="form.supervisors_allowed" />
      </SettingsRow>
      <SettingsRow class="py-0!" :label="$t('room_federation.label.supervisors_answer')">
        <USwitch :aria-label="$t('room_federation.label.supervisors_answer')" v-model="form.supervisors_answer_each_other" />
      </SettingsRow>
      <UFormField :label="$t('room_federation.label.supervisor_limit')" name="limit">
        <UInputNumber v-model="form.supervisor_messages_per_10min" class="w-full" :min="0" />
      </UFormField>
      <template v-if="props.owner">
        <UFormField :label="$t('room_federation.label.wait_days')" name="wait">
          <UInputNumber v-model="waitDays" class="w-full" :min="1" />
        </UFormField>
        <UFormField :label="$t('room_federation.label.mode')" name="mode">
          <ChoiceSelect v-model="form.succession_mode" :items="modes" value-key="value" class="w-full" data-room-federation-mode />
        </UFormField>
        <SettingsRow class="py-0!" :label="$t('room_federation.label.early_close')">
          <USwitch :aria-label="$t('room_federation.label.early_close')" v-model="form.vote_early_close" :disabled="form.succession_mode !== 'vote'" />
        </SettingsRow>
        <UFormField :label="$t('room_federation.label.period_days')" name="period">
          <UInputNumber v-model="periodDays" class="w-full" :min="1" />
        </UFormField>
        <SettingsRow class="py-0!" :label="$t('room_federation.label.history')" :description="$t('room_federation.message.irreversible')">
          <USwitch :aria-label="$t('room_federation.label.history')" v-model="form.history_visible" />
        </SettingsRow>
      </template>
      <p v-if="failure !== ''" role="alert" class="text-sm text-error">{{ failure }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" @click="close()" />
      <UButton type="submit" form="room-federation-settings" :label="$t('common.action.save')" :disabled="form.title.trim() === '' || busy" :loading="busy" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useOpenings } from "bmo-ui/app/domain/openings";

import { settingsChange } from "~/domain/room-federation";
import { ROOM_TITLE_LIMIT } from "#shared/config";

import type { RoomFederationSettings } from "#shared/types";

const props = defineProps<{ chatId: number; settings: RoomFederationSettings; owner: boolean }>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ saved: [] }>();

const DAY = 86_400;

const { t } = useI18n();

const form = ref<RoomFederationSettings>({ ...props.settings });
let opened: RoomFederationSettings = { ...props.settings };
const busy = ref(false);
const failure = ref("");

function days(field: "succession_wait_secs" | "succession_period_secs") {
  return computed<number>({
    get: () => form.value[field] / DAY,
    set: (value) => {
      form.value[field] = Math.round(value * DAY);
    }
  });
}

const waitDays = days("succession_wait_secs");
const periodDays = days("succession_period_secs");
const modes = computed(() => [
  { value: "vote", label: t("room_federation.label.mode_vote") },
  { value: "join_order", label: t("room_federation.label.mode_join_order") }
]);

const openings = useOpenings(() => open.value);
const changes = useOpenedWith(() => Object.values(form.value), { open });

async function save(): Promise<void> {
  busy.value = true;
  failure.value = "";

  try {
    const change = settingsChange(opened, form.value);

    if (Object.keys(change).length > 0) await $fetch(`/api/rooms/${props.chatId}/federation/settings`, { method: "PUT", body: change });

    open.value = false;
    emit("saved");
  } catch (error) {
    failure.value = failureText(error, t("room_federation.error.settings"));
  } finally {
    busy.value = false;
  }
}

watch(
  open,
  (standing) => {
    if (!standing) return;

    opened = { ...props.settings };
    form.value = { ...props.settings };
    failure.value = "";
  },
  { immediate: true }
);
</script>
