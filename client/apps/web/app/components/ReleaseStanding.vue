<template>
  <!-- Where a prompt the release gives stands against it (app/domain/prompt-release.ts): a chip with its words, and for
       a person's own text that differs from the release's the button that puts it back. -->
  <span class="flex min-w-0 flex-wrap items-center gap-2" :data-release-standing="props.standing">
    <UBadge :color="props.standing === 'own-differs' ? 'warning' : 'neutral'" variant="subtle" size="sm">{{ $t(releaseStandingKey(props.standing)) }}</UBadge>
    <UButton
      v-if="props.putBack && offersPutBack(props.standing)"
      color="neutral"
      variant="ghost"
      size="sm"
      icon="i-material-symbols-settings-backup-restore"
      :label="$t('agents.action.follow_release')"
      :aria-label="$t('agents.aria.follow_release_of', { name: props.name })"
      :loading="props.busy"
      :disabled="props.disabled"
      data-release-put-back
      @click="emit('putBack')"
    />
  </span>
</template>

<script setup lang="ts">
import { offersPutBack, releaseStandingKey } from "~/domain/prompt-release";

import type { ReleaseStanding } from "~/domain/prompt-release";

// `putBack` offers the button where the standing allows it; `name` is the prompt the button names to a screen reader.
const props = withDefaults(defineProps<{ standing: ReleaseStanding; name: string; putBack?: boolean; busy?: boolean; disabled?: boolean }>(), { putBack: false, busy: false, disabled: false });
const emit = defineEmits<{ putBack: [] }>();
</script>
