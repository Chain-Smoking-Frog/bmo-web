<template>
  <!-- One agent's settings in its own form, opened from its row's settings button (docs/web.md, 「Settings」, the own-agents
       section; 「System and organisation」, the agents tab). For an agent that stands, its road list alone, as a
       supervisor's settings hold one, each change of which is saved at once. Where there is no list, its road — the
       first choice names no road, the one the screen says that stands for, then every provider whose program carries the
       agent's line, one the owner or the reader's chain has closed standing disabled with who closed it; under a provider
       its model, a model the reader's supply does not carry standing disabled with why, and its effort where the model
       takes levels. Then the switches its row holds, a group of them under its title, and, where the row has one, the
       reader's own instruction to it. One save sends what changed, the road whole, and a refusal stands under the
       form. -->
  <SettingsDialog v-model:open="open" :title="props.title" :description="props.description" :dirty="changed || roadUnsaved">
    <form :id="formId" class="flex flex-col gap-4" data-road-dialog @submit.prevent="void save()">
      <template v-if="props.roadList !== null">
        <p v-if="props.roadNote !== null" class="whitespace-pre-line break-keep text-sm text-muted">{{ props.roadNote }}</p>
        <AgentRoads :url="props.roadList.url" :line="props.line" :roads="props.roadList.roads" :disabled="props.roadDisabled" :empty-text="props.noneLabel" :supply="{ providers: props.providers, modelsUrl: props.modelsUrl }" @changed="emit('roadsChanged')" @unsaved="(held) => (roadUnsaved = held)" />
      </template>
      <UFormField v-else :label="$t('agents.label.agent_provider')" name="provider" :description="props.roadNote ?? undefined">
        <ChoiceSelect
          :model-value="draft.provider === '' ? NONE : draft.provider"
          :items="providerItems"
          value-key="value"
          class="w-full"
          :disabled="props.roadDisabled"
          :aria-label="$t('agents.label.agent_provider')"
          data-road-dialog-provider
          @update:model-value="(value: string) => pickProvider(value)"
        />
      </UFormField>
      <div v-if="props.roadList === null && draft.provider !== ''" class="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start">
        <UFormField :label="$t('common.label.model')" name="model" class="min-w-0 sm:flex-1">
          <ChoiceSelect
            :model-value="draft.model === '' ? undefined : draft.model"
            :items="modelItems"
            value-key="value"
            class="w-full min-w-0"
            :loading="reading"
            :disabled="props.roadDisabled"
            :aria-label="$t('common.label.model')"
            data-road-dialog-model
            @update:model-value="(value: string) => pickModel(value)"
          />
        </UFormField>
        <UFormField v-if="effortItems.length > 0" :label="$t('agents.label.effort')" name="effort" class="sm:w-32 sm:shrink-0">
          <ChoiceSelect
            :model-value="draft.effort ?? DEFAULT_EFFORT"
            :items="effortItems"
            value-key="value"
            class="w-full"
            :disabled="props.roadDisabled"
            :aria-label="$t('agents.label.effort')"
            data-road-dialog-effort
            @update:model-value="(value: string) => (draft.effort = value === DEFAULT_EFFORT ? null : value)"
          />
        </UFormField>
      </div>
      <!-- A switch naming a group stands with the others of its group under the group's title. -->
      <div
        v-for="(section, at) in sections"
        :key="section.switches[0]!.key"
        class="flex flex-col gap-3"
        :role="section.title === null ? undefined : 'group'"
        :aria-labelledby="section.title === null ? undefined : `${formId}-group-${at}`"
        :data-road-dialog-group="section.title === null ? undefined : ''"
      >
        <p v-if="section.title !== null" :id="`${formId}-group-${at}`" class="text-sm font-medium text-default">{{ section.title }}</p>
        <USwitch
          v-for="one in section.switches"
          :key="one.key"
          :model-value="draft.switches[one.key] === true"
          :label="one.label"
          :description="one.description"
          :disabled="one.disabled"
          :data-road-dialog-switch="one.key"
          @update:model-value="(on: boolean) => (draft.switches = { ...draft.switches, [one.key]: on })"
        />
      </div>
      <UFormField v-if="props.instruction !== null" :label="$t('own_agents.title.instructions')" name="instruction" :description="$t('own_agents.label.instructions_note')">
        <UTextarea
          v-model="draft.text"
          class="w-full"
          :rows="6"
          autoresize
          :maxlength="props.instruction.most || undefined"
          :disabled="!props.instruction.allowed"
          :aria-label="$t('own_agents.title.instructions')"
          data-own-instruction-text
        />
        <p class="mt-1 text-end text-xs text-muted tabular-nums">{{ $t("own_agents.label.characters", { count: draft.text.length, most: props.instruction.most }) }}</p>
      </UFormField>
      <p v-if="readFailure !== ''" role="alert" class="break-words text-sm text-error">{{ readFailure }}</p>
      <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-road-dialog-failure>{{ failure }}</p>
    </form>
    <template #footer="{ close: shut }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="saving" @click="shut()" />
      <UButton type="submit" :form="formId" :label="$t('common.action.save')" :loading="saving" :disabled="saving || !complete || !changed" data-road-dialog-save />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { closedMark, switchSections } from "~/domain/own-agents";

import type { AgentRoadView } from "#shared/axes";
import type { OwnModel, OwnProvider, OwnRoad } from "#shared/own-agents";
import type { RowChanges, RowSwitch } from "~/domain/own-agents";

interface Props {
  title: string;
  description?: string;
  // Every provider the reader's read carries; those whose program carries `line` are offered, closed ones marked off.
  providers: OwnProvider[];
  line: string;
  // The road the form opens on, null for none.
  road: OwnRoad | null;
  // What naming no road stands for, the first choice's words.
  noneLabel: string;
  // Where the models of a provider are read.
  modelsUrl: (provider: string) => string;
  // Whether the road stands read only, and the line saying who decided so.
  roadDisabled?: boolean;
  roadNote?: string | null;
  // The agent's roads and where their changes go, in the place of the one road's fields; none for a road that is no
  // standing agent's.
  roadList?: { url: string; roads: AgentRoadView[] } | null;
  switches?: RowSwitch[];
  // The reader's own instruction to the agent, where the row holds one.
  instruction?: { held: string | null; allowed: boolean; most: number } | null;
  // What changed, written; a refusal it throws is said under the form.
  save: (changes: RowChanges) => Promise<void>;
}

const props = withDefaults(defineProps<Props>(), { description: undefined, roadDisabled: false, roadNote: null, roadList: null, switches: () => [], instruction: null });
const open = defineModel<boolean>("open", { default: false });
// A change of the road list, saved already.
const emit = defineEmits<{ roadsChanged: [] }>();

// The choice that names no road, and the effort the provider's own default stands as: a select takes no empty value,
// and no provider's name or effort level holds a colon.
const NONE = ":none";
const DEFAULT_EFFORT = ":default";

const { t } = useI18n();
const formId = useId();

const draft = reactive<{ provider: string; model: string; effort: string | null; switches: Record<string, boolean>; text: string }>({ provider: "", model: "", effort: null, switches: {}, text: "" });
const models = ref<OwnModel[]>([]);
const reading = ref(false);
const readFailure = ref("");
const failure = ref("");
const saving = ref(false);
// A road row of the list open with a change, which saves on its own.
const roadUnsaved = ref(false);

const roadChanged = computed(() => {
  if (props.roadList !== null) return false;

  const held = props.road;

  return held === null ? draft.provider !== "" : draft.provider !== held.provider || draft.model !== held.model || draft.effort !== held.effort;
});
const movedSwitches = computed(() => Object.fromEntries(props.switches.filter((one) => (draft.switches[one.key] === true) !== one.value).map((one) => [one.key, draft.switches[one.key] === true])));
const textChanged = computed(() => props.instruction !== null && draft.text.trim() !== (props.instruction.held ?? "").trim());
const changed = computed(() => roadChanged.value || Object.keys(movedSwitches.value).length > 0 || textChanged.value);
const sections = computed(() => switchSections(props.switches));
const complete = computed(() => draft.provider === "" || draft.model !== "");

// A provider the owner switched off or the reader's chain closes stands in the choice marked off, saying who
// decided it; it carries no road, so it cannot be picked (docs/web.md, 「Settings」, the own-agents section).
const providerItems = computed(() => [
  { label: props.noneLabel, value: NONE },
  ...props.providers
    .filter((one) => one.lines.length === 0 || one.lines.includes(props.line))
    .map((one) => ({ label: one.label, value: one.name, ...closedMark(t, one) }))
]);

// A model the reader's supply does not carry stands disabled, saying so; one the road names that the list does not
// carry still stands as its own choice.
const modelItems = computed(() => {
  const items = models.value.map((one) => ({
    label: one.id,
    value: one.id,
    disabled: !one.supplied,
    ...(one.supplied ? (one.inService === false ? { description: t("agents.label.model_superseded") } : {}) : { description: t("own_agents.label.not_supplied") })
  }));

  return draft.model === "" || items.some((one) => one.value === draft.model) ? items : [{ label: draft.model, value: draft.model, disabled: false }, ...items];
});

const effortItems = computed(() => {
  const levels = models.value.find((one) => one.id === draft.model)?.efforts ?? [];
  const named = levels.filter((level): level is string => level !== null);

  return named.length === 0 ? [] : [{ label: t("own_agents.label.effort_default"), value: DEFAULT_EFFORT }, ...named.map((level) => ({ label: level, value: level }))];
});

async function readModels(provider: string): Promise<void> {
  models.value = [];
  readFailure.value = "";

  if (provider === "") return;

  reading.value = true;
  try {
    models.value = await $fetch<OwnModel[]>(props.modelsUrl(provider));
  } catch (error) {
    readFailure.value = failureText(error, t("agents.error.provider_models_read_failed"));
  } finally {
    reading.value = false;
  }

  // A provider picked stands on the first model the reader may take once its models are read.
  if (draft.model === "" && draft.provider === provider) {
    draft.model = models.value.find((one) => one.supplied && one.inService !== false)?.id ?? models.value.find((one) => one.supplied)?.id ?? "";
  }
}

function pickProvider(value: string): void {
  const provider = value === NONE ? "" : value;

  if (provider === draft.provider) return;

  draft.provider = provider;
  draft.model = "";
  draft.effort = null;
  void readModels(provider);
}

// A model chosen keeps the effort set where it takes it.
function pickModel(model: string): void {
  draft.model = model;

  const levels = models.value.find((one) => one.id === model)?.efforts ?? [];

  if (draft.effort !== null && !levels.includes(draft.effort)) draft.effort = null;
}

watch(open, (opened) => {
  if (!opened) return;

  draft.provider = props.road?.provider ?? "";
  draft.model = props.road?.model ?? "";
  draft.effort = props.road?.effort ?? null;
  draft.switches = Object.fromEntries(props.switches.map((one) => [one.key, one.value]));
  draft.text = props.instruction?.held ?? "";
  failure.value = "";
  if (props.roadList === null) void readModels(draft.provider);
}, { immediate: true });

async function save(): Promise<void> {
  saving.value = true;
  failure.value = "";
  try {
    await props.save({
      ...(roadChanged.value ? { road: draft.provider === "" ? null : { provider: draft.provider, model: draft.model, effort: draft.effort } } : {}),
      switches: movedSwitches.value,
      ...(textChanged.value ? { instruction: draft.text.trim() } : {})
    });
    open.value = false;
  } catch (error) {
    failure.value = failureText(error, t("own_agents.error.failed"));
  } finally {
    saving.value = false;
  }
}
</script>
