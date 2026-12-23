<template>
  <!-- The one select a link's delegation is chosen in (docs/web.md, 「Dropdowns」): the three words a level says of the
       levels below it, the control as wide as the longest of them whatever stands chosen, so no word is cut in the
       control or in the list that opens at its width. Everything else it is handed rides the button, as the plain
       select hands it. -->
  <ChoiceSelect
    :model-value="props.modelValue"
    :items="choices"
    value-key="value"
    class="max-w-full"
    data-delegation-select
    @update:model-value="(value: string) => emit('update:modelValue', value)"
  >
    <template #default="{ ui }">
      <span class="inline-grid">
        <span v-if="shown !== undefined" data-slot="value" :class="ui.value()">{{ shown }}</span>
        <span v-else data-slot="placeholder" :class="ui.placeholder()">{{ "\u00A0" }}</span>
        <!-- The widest choice drawn invisibly under the rest, so the control is measured against it and not against
             what happens to stand chosen. Its words ride an attribute rather than a text node: a screen reading the
             control's text reads only what is chosen. The padding at its end leaves the list's check its room. -->
        <span class="h-0 overflow-hidden pe-2 before:whitespace-pre before:content-[attr(data-labels)]" aria-hidden="true" :data-labels="everyLabel" />
      </span>
    </template>
  </ChoiceSelect>
</template>

<script setup lang="ts">
import { delegationChoices } from "~/domain/chain-decided";

interface Props {
  // What the links below may do with the setting the row stands for.
  modelValue: string;
  // Whether the row stands at the top, the platform, with no parent to follow.
  top?: boolean;
}

const props = withDefaults(defineProps<Props>(), { top: false });
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const { t } = useI18n();

const choices = computed(() => delegationChoices(t, props.top));
// The words of the choice standing, none where the value names none of them.
const shown = computed(() => choices.value.find((one) => one.value === props.modelValue)?.label);
// Every choice's words on a line of its own, the lines the invisible one holds.
const everyLabel = computed(() => choices.value.map((one) => one.label).join("\n"));
</script>
