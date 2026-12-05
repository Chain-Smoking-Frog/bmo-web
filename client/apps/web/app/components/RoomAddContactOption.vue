<template>
  <!-- One person the room-add dialog offers to start a conversation with, a contact of the account or a person the
       service found by name, drawn the same either way: the name, its kind and the mark of a one-to-one the account
       already has with it. -->
  <li role="option" :aria-selected="selected" :aria-disabled="disabled">
    <button
      type="button"
      class="flex w-full flex-col gap-1 px-3 py-2 text-start text-sm transition-colors enabled:hover:bg-elevated disabled:opacity-60"
      :class="selected ? 'bg-elevated' : ''"
      :disabled="disabled"
      @click="emit('choose')"
    >
      <span class="flex w-full min-w-0 items-center gap-3">
        <span class="min-w-0 flex-1 truncate text-highlighted">{{ contact.name }}</span>
        <span class="shrink-0 text-muted">{{ kind }}</span>
      </span>
      <span v-if="mark !== null" class="flex flex-wrap items-center gap-1">
        <UBadge
          color="neutral"
          variant="subtle"
          size="sm"
          :icon="held ? 'i-material-symbols-check-circle-outline' : 'i-material-symbols-chat-outline'"
          :label="mark"
        />
      </span>
    </button>
  </li>
</template>

<script setup lang="ts">
import type { RoomAddContact } from "#shared/types";

defineProps<{
  contact: RoomAddContact;
  selected: boolean;
  disabled: boolean;
  // The kind as the pack names it.
  kind: string;
  // The one-to-one's mark, null where the account has none with it; held where the receiver holds that room.
  mark: string | null;
  held: boolean;
}>();

const emit = defineEmits<{ choose: [] }>();
</script>
