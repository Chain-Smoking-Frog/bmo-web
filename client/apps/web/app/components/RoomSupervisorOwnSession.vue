<template>
  <!-- Whether a supervisor keeps a session of its own for the room (docs/web.md, the room screen's members tab): under
       its row in the members list, and in the dialogs under the choice, one line for each supervisor by its name. -->
  <div class="flex min-w-0 flex-col gap-1">
    <div class="flex min-w-0 items-center gap-2">
      <span v-if="props.named" class="min-w-0 flex-1 truncate text-sm text-highlighted">{{ props.name }}</span>
      <span class="shrink-0 text-sm text-toned">{{ $t("members.label.own_session") }}</span>
      <USwitch
        :model-value="props.on"
        :aria-label="$t('members.aria.own_session', { name: props.name })"
        :loading="props.writing"
        :disabled="props.busy"
        @update:model-value="(on: boolean) => emit('turn', on)"
      />
    </div>
    <p v-if="props.explained" class="text-sm text-muted">
      {{ $t("members.message.own_session_on") }}<br>{{ $t("members.message.own_session_off") }}
    </p>
  </div>
</template>

<script setup lang="ts">
// `name` is the supervisor's label, shown where `named`; `writing` while this switch is being written, `busy` while any
// is; `explained` where what the switch changes is said under it.
const props = withDefaults(
  defineProps<{ name: string; on: boolean; named?: boolean; writing?: boolean; busy?: boolean; explained?: boolean }>(),
  { explained: true }
);
const emit = defineEmits<{ turn: [on: boolean] }>();
</script>
