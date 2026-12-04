<template>
  <!-- The one picker of a room's people and agents (docs/web.md, the room screen's section on opening a room and
       letting people in): one search over the rows the screen hands it, each row a person, an organisation or an
       agent drawn alike (`~/domain/room-choices`), and each one chosen standing in the field as a chip with its face
       or mark. -->
  <ChoiceSelect
    v-model="picked"
    :items="props.items"
    :loading="props.loading"
    :find="props.find"
    value-key="value"
    multiple
    class="w-full"
    :placeholder="props.placeholder"
    :aria-label="props.label"
  >
    <template #default="{ ui }">
      <span v-if="props.chosen.length === 0" data-slot="placeholder" :class="ui.placeholder()">{{ props.placeholder }}</span>
      <span v-else class="flex min-w-0 flex-wrap gap-1 py-0.5" data-room-chosen>
        <UBadge
          v-for="one in props.chosen"
          :key="one.value"
          color="neutral"
          variant="outline"
          :icon="one.icon"
          :avatar="one.avatar === undefined ? undefined : { ...one.avatar, chip: undefined }"
          class="max-w-full"
        >
          <span class="truncate">{{ one.label }}</span>
        </UBadge>
      </span>
    </template>
  </ChoiceSelect>
</template>

<script setup lang="ts">
import type { RoomChoice, RoomChoiceHeading } from "~/domain/room-choices";

interface Props {
  // The rows the list shows before anything is typed.
  items: (RoomChoice | RoomChoiceHeading)[];
  // The rows chosen, as the field names them whichever search found them.
  chosen: readonly RoomChoice[];
  loading: boolean;
  find: (words: string) => Promise<(RoomChoice | RoomChoiceHeading)[]>;
  label: string;
  placeholder: string;
}

const props = defineProps<Props>();
const picked = defineModel<string[]>({ required: true });
</script>
