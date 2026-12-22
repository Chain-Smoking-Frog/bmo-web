<template>
  <!-- One's own profile message on one's page (docs/web.md, 「Person's page」), edited where it stands: saved alone,
       and a way out with a changed draft asks before it is thrown away. -->
  <form v-if="editing" class="flex w-full flex-col gap-2" data-person-message-form @submit.prevent="void save()">
    <UInput
      v-model="draft"
      class="w-full"
      autofocus
      :maxlength="PROFILE_MESSAGE_LIMIT"
      :aria-label="$t('account.label.message')"
      @keydown.esc.stop.prevent="void guard.leave()"
    />
    <p v-if="failure !== ''" role="alert" class="text-sm break-words text-error">{{ failure }}</p>
    <div class="flex justify-end gap-2">
      <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" :disabled="busy" @click="void guard.leave()" />
      <UButton type="submit" :label="$t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value" />
    </div>
  </form>

  <div v-else class="flex max-w-full items-center gap-1">
    <p class="min-w-0 text-base break-words" :class="props.message === '' ? 'text-muted' : 'text-default'" data-person-message>
      {{ props.message === "" ? $t("people.label.message_empty") : props.message }}
    </p>
    <UTooltip :text="$t('people.action.change_message')">
      <UButton
        class="shrink-0"
        color="neutral"
        variant="ghost"
        size="sm"
        icon="i-material-symbols-edit-outline"
        :aria-label="$t('people.action.change_message')"
        @click="edit"
      />
    </UTooltip>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useCloseGuard, useLeaveGuard, useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useBackClose } from "bmo-ui/app/domain/layers";

import { PROFILE_MESSAGE_LIMIT } from "#shared/config";

import type { UserProfile } from "#shared/types";

const props = defineProps<{ user: string; message: string }>();
const emit = defineEmits<{ saved: [message: string] }>();

const { t } = useI18n();

const editing = ref(false);
const draft = ref("");
const busy = ref(false);
const failure = ref("");

const changes = useOpenedWith(() => draft.value, { open: editing });
const guard = useCloseGuard(editing, changes, t);

useBackClose(editing, () => void guard.leave());
useLeaveGuard(computed(() => editing.value && changes.dirty.value), t);

function edit(): void {
  draft.value = props.message;
  failure.value = "";
  editing.value = true;
}

// The profile is read afresh and written whole with the message alone moved, so nothing saved since is undone.
async function save(): Promise<void> {
  if (busy.value || !changes.dirty.value) return;

  busy.value = true;
  failure.value = "";

  try {
    const url = `/api/users/${encodeURIComponent(props.user)}/profile`;
    const fresh = await $fetch<UserProfile>(url);
    const saved = await $fetch<UserProfile>(url, { method: "PUT", body: { ...fresh, message: draft.value.trim() } });

    editing.value = false;
    emit("saved", saved.message);
  } catch (error) {
    failure.value = failureText(error, t("account.error.profile_write_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
