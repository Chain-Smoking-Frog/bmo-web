<template>
  <!-- A page a link opened, read beside what it came from: a share page, the unit's own, or a console page drawn
       bare (docs/web.md, 「The side panel」). -->
  <div class="flex min-h-0 flex-1 flex-col">
    <p v-if="share === null" class="p-4 text-sm text-muted">{{ $t("side.status.no_artifact") }}</p>
    <template v-else>
      <div class="flex h-10 shrink-0 items-center gap-1 border-b border-default pe-2" :class="props.back ? 'ps-1' : 'ps-4'">
        <UTooltip v-if="props.back" :text="$t('side.action.back')">
          <UButton icon="i-material-symbols-arrow-back" color="neutral" variant="ghost" size="sm" :aria-label="$t('side.action.back')" @click="emit('back')" />
        </UTooltip>
        <span class="min-w-0 flex-1 truncate text-sm text-highlighted">{{ share.title }}</span>
        <UTooltip :text="$t('common.action.refresh')">
          <UButton
            icon="i-material-symbols-refresh"
            color="neutral"
            variant="ghost"
            size="sm"
            :aria-label="$t('common.action.refresh')"
            @click="reloads += 1"
          />
        </UTooltip>
        <UTooltip :text="$t('side.action.copy_address')">
          <UButton
            icon="i-material-symbols-content-copy-outline"
            color="neutral"
            variant="ghost"
            size="sm"
            :aria-label="$t('side.action.copy_address')"
            @click="copyAddress"
          />
        </UTooltip>
        <UTooltip :text="$t('side.action.open_new')">
          <UButton
            icon="i-material-symbols-open-in-new"
            color="neutral"
            variant="ghost"
            size="sm"
            :to="share.href"
            target="_blank"
            :[SHARE_LEAVES_SIDE]="''"
            :aria-label="$t('side.action.open_new')"
          />
        </UTooltip>
      </div>
      <iframe :key="`${share.href} ${reloads}`" :src="framed" :title="share.title" class="min-h-0 w-full flex-1 border-0" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { useIsland } from "bmo-ui/app/domain/island";

import { copyText } from "~/domain/copy";
import { SHARE_LEAVES_SIDE, framedInSide, useSideShare } from "~/domain/side-panel";

// `back` gives the head a way back, for a share read over the list of the lent tab it was opened from.
const props = defineProps<{ back?: boolean }>();
const emit = defineEmits<{ back: [] }>();

const share = useSideShare();
const { t } = useI18n();
const island = useIsland(t);
const base = useRuntimeConfig().app.baseURL;
const framed = computed(() => (share.value === null ? undefined : framedInSide(share.value.href, window.location.origin, base)));
// A press of the refresh button makes the frame anew, loading its page alone.
const reloads = ref(0);

// The address the head stands for is put on the clipboard, and the island says whether it went there.
async function copyAddress(): Promise<void> {
  if (share.value === null) return;

  if (await copyText(share.value.href)) island.say({ title: t("side.status.address_copied") });
  else island.say({ title: t("side.error.address_copy_failed"), tone: "error" });
}
</script>
