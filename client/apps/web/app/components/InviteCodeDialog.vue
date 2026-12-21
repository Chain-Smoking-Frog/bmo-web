<template>
  <!-- An invite code to a shared room, issued as the dialog opens, to be copied and handed to the person invited
       (docs/web.md, 「Shared rooms」). -->
  <SettingsDialog v-model:open="open" :title="$t('room.title.invite_code')" :dirty="false">
    <div class="flex min-w-0 flex-col gap-3">
      <p v-if="failure !== ''" role="alert" class="text-sm text-error" data-invite-code-failure>{{ failure }}</p>
      <ContentSkeleton v-else-if="issued === null" :rows="3" :label="$t('room.status.invite_code')">
        <SkeletonBar class="h-4 w-full" />
      </ContentSkeleton>
      <template v-else>
        <p class="rounded-md bg-elevated p-3 font-mono text-sm break-all select-all" data-invite-code>{{ issued.code }}</p>
        <p class="text-sm text-muted" data-invite-code-until>{{ $t("room.message.invite_code_until", { time: formatStamp(issued.expiresAt) }) }}</p>
      </template>
    </div>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.close')" color="neutral" variant="ghost" @click="close()" />
      <UButton
        :label="$t('common.action.copy')"
        :icon="copied ? 'i-material-symbols-check' : 'i-material-symbols-content-copy-outline'"
        :disabled="issued === null"
        data-invite-code-copy
        @click="void copy()"
      />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useIsland } from "bmo-ui/app/domain/island";
import { formatStamp } from "bmo-ui/app/domain/time";

import { copyText } from "~/domain/copy";

import type { RoomInviteCode } from "#shared/types";

const props = defineProps<{ chatId: number }>();
const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const island = useIsland(t);

const issued = ref<RoomInviteCode | null>(null);
const failure = ref("");
const copied = ref(false);

async function copy(): Promise<void> {
  if (issued.value === null) return;

  copied.value = await copyText(issued.value.code);

  if (!copied.value) island.say({ key: "invite-code-copy", tone: "error", title: t("room.error.invite_code_copy") });
}

// Each opening asks for a code of its own, since a code is taken once.
watch(
  open,
  async (standing) => {
    if (!standing) return;

    issued.value = null;
    failure.value = "";
    copied.value = false;

    try {
      issued.value = await $fetch<RoomInviteCode>(`/api/rooms/${props.chatId}/invite-code`, { method: "POST" });
    } catch (error) {
      failure.value = failureText(error, t("room.error.invite_code_issue"));
    }
  },
  { immediate: true }
);
</script>
