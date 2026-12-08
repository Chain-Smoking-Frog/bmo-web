<template>
  <!-- Whether a supervisor answers the room's messages, under its row on the row's own column: the receiver's switch
       that turns it off or on in the room, which stands in place of the do-not-wake one on a supervisor's row. -->
  <div class="flex items-center gap-2 pb-2 pl-13" data-member-answers>
    <span class="text-sm text-toned">{{ $t("members.label.answers") }}</span>
    <USwitch
      :model-value="props.supervisor.on"
      :aria-label="$t('members.aria.answers', { name: props.supervisor.label })"
      :loading="props.writing"
      :disabled="props.busy"
      data-room-supervisor-switch
      @update:model-value="(on: boolean) => emit('turn', on)"
    />
  </div>
</template>

<script setup lang="ts">
import type { RoomSupervisorStanding } from "#shared/types";

// `writing` while this supervisor's switch is being written, `busy` while any is.
const props = defineProps<{ supervisor: RoomSupervisorStanding; writing: boolean; busy: boolean }>();
const emit = defineEmits<{ turn: [on: boolean] }>();
</script>
