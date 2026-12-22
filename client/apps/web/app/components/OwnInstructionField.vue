<template>
  <!-- The reader's own instruction to one of their agents as a block of the form it stands in (docs/web.md, 「Settings」, the
       own-agents section): its words as one text, an empty text leaving none, saved with the form's one save; a
       refusal stands under it. Where the reader's organisation withholds it, the text stands read only. -->
  <UFormField :label="$t('own_agents.title.instructions')" name="instruction" :description="$t('own_agents.label.instructions_note')" :error="failure === '' ? undefined : failure" data-own-instruction-field>
    <UTextarea
      v-model="text"
      class="w-full"
      :rows="6"
      autoresize
      :maxlength="props.most || undefined"
      :disabled="!props.allowed"
      :aria-label="$t('own_agents.title.instructions')"
      data-own-instruction-text
    />
    <p class="mt-1 text-end text-xs text-muted tabular-nums">{{ $t("own_agents.label.characters", { count: text.length, most: props.most }) }}</p>
  </UFormField>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useFormPart } from "bmo-ui/app/domain/form-save";

interface Props {
  // The instruction as it is saved, null for none.
  held: string | null;
  allowed: boolean;
  // The most characters it may hold, 0 for no bound.
  most: number;
  // The text written, empty for none; a refusal it throws is said under the field.
  save: (text: string) => Promise<void>;
}

const props = defineProps<Props>();
const { t } = useI18n();

const text = ref(props.held ?? "");
const failure = ref("");

watch(
  () => props.held,
  (held) => (text.value = held ?? "")
);

defineExpose({ refused: computed(() => failure.value !== "") });

useFormPart({
  dirty: () => text.value.trim() !== (props.held ?? "").trim(),
  save: async () => {
    failure.value = "";

    try {
      await props.save(text.value.trim());

      return true;
    } catch (error) {
      failure.value = failureText(error, t("own_agents.error.failed"));

      return false;
    }
  },
  discard: () => {
    text.value = props.held ?? "";
    failure.value = "";
  }
});
</script>
