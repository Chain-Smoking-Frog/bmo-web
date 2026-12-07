<template>
  <!-- A supervisor's own settings as a block of its settings form (docs/web.md, 「Agent management screen」, the supervisors tab):
       its label, its name tag, the names it is called by in a room — where its profile does not hold them — its road,
       its warming on its road's provider, its compaction threshold and the repository its TODO items go to. Every change waits for the form's one save; a refusal stands under the field
       it names, every field kept as written. -->
  <div class="flex min-w-0 flex-col gap-4">
    <UFormField :label="$t('agents.label.display_name')" name="label" :error="errorAt('label')">
      <UInput v-model="draft.label" class="w-full" :disabled="busy" :aria-label="$t('agents.label.display_name')" />
    </UFormField>

    <UFormField :label="$t('agents.label.name_tag')" name="nameTag" :description="$t('agents.message.name_tag_hint')" :error="errorAt('nameTag')">
      <UInput
        v-model="draft.nameTag"
        class="w-full"
        :maxlength="40"
        :placeholder="$t('agents.label.name_tag_default', { name: draft.label.trim() === '' ? props.supervisor.name : draft.label.trim() })"
        :disabled="busy"
        :aria-label="$t('agents.label.name_tag')"
      />
    </UFormField>

    <UFormField v-if="props.callNames" :label="$t('bmo_profile.label.call_names')" name="aliases" :error="errorAt('aliases')" data-supervisor-call-names-field>
      <CallNamesField v-model="draft.callNames" />
    </UFormField>

    <RoadField v-model="draft.road" :line="SUPERVISOR_LINE" :refusal="refusal" :disabled="busy" :runs-as-owner="props.supervisor.runsAsOwner" data-supervisor-road-field />

    <!-- Its roads in their order, the road above first, each naming its account; each change is the agency's at once,
         and its first road stands above as the agency answers it. -->
    <AgentRoads holder="supervisor" :name="props.supervisor.name" :line="SUPERVISOR_LINE" :roads="props.supervisor.roads" :account="props.supervisor.ownerAccount" @changed="(roads) => void roadsChanged(roads)" />

    <!-- The road the researches it asks go out on: the research agents' own, its own roads, or one chosen here, whose
         provider and model open under the choice. -->
    <div class="flex min-w-0 flex-col gap-2" data-research-road>
      <UFormField :label="$t('agents.label.research_road')" name="researchRoad" :error="errorAt('researchRoad')">
        <ChoiceSelect
          :model-value="draft.researchRoad.kind"
          :items="researchRoadItems"
          value-key="value"
          class="w-full"
          :disabled="busy"
          :aria-label="$t('agents.label.research_road')"
          @update:model-value="(kind: ResearchRoadKind) => pickResearchRoad(kind)"
        />
      </UFormField>
      <RoadField v-if="draft.researchRoad.kind === 'chosen'" v-model="researchRoadShown" :line="RESEARCH_LINE" :whole="false" :disabled="busy" :runs-as-owner="props.supervisor.runsAsOwner" />
    </div>

    <UFormField :label="$t('agents.label.column_warming')" name="warming" :error="errorAt('warming')">
      <div class="flex flex-col divide-y divide-default">
        <div v-for="entry in roadOf(draft)" :key="entry.provider" class="flex min-h-10 items-center justify-between gap-3">
          <span class="text-sm text-toned">{{ providerWord(providers, entry.provider) }}</span>
          <USwitch
            :model-value="draft.warming[entry.provider] === true"
            :disabled="busy"
            :aria-label="$t('agents.aria.warming_of', { name: props.supervisor.label, provider: providerWord(providers, entry.provider) })"
            @update:model-value="(on: boolean) => (draft.warming = { ...draft.warming, [entry.provider]: on })"
          />
        </div>
      </div>
    </UFormField>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField :label="$t('agents.label.column_threshold')" name="foldRatio" :error="errorAt('foldRatio')">
        <NumberInput
          v-model="draft.threshold"
          :min="1"
          :max="100"
          :step="1"
          :digits="3"
          :unit="markedDefault($t, '%', isDefaultThreshold(draft.threshold, defaultThreshold(providers, draft.road.provider === '' ? null : draft.road.provider)))"
          :disabled="busy"
          :aria-label="$t('agents.label.column_threshold')"
        />
      </UFormField>
      <UFormField :label="$t('agents.label.work_repository')" name="repository" :error="errorAt('repository')">
        <ChoiceSelect v-model="draft.repository" :items="repositoryItems" value-key="value" class="w-full" :disabled="busy" :aria-label="$t('agents.label.work_repository')" />
      </UFormField>
    </div>

    <p v-if="refusal !== null && !FIELDS.has(refusal.field ?? '')" role="alert" class="break-words text-sm text-error">{{ refusal.text }}</p>
  </div>
</template>

<script setup lang="ts">
import { useFormPart, useOpenedWith } from "bmo-ui/app/domain/form-save";

import { defaultThreshold, emptyRoad, fractionOf, isDefaultThreshold, markedDefault, percentOf, providerWord, refusalOf, RESEARCH_LINE, ROAD_FIELDS, SUPERVISOR_LINE, useProviders } from "~/domain/axes";
import { sameValue } from "~/domain/form-values";

import type { AgentRoadView, RepositoryView, ResearchRoadKind, ResearchRoadView, RoadView, SupervisorView } from "#shared/axes";

// `callNames` stands the names it is called by among its fields; the reader's own BMO holds them in its profile instead.
const props = withDefaults(defineProps<{ supervisor: SupervisorView; callNames?: boolean }>(), { callNames: true });
const emit = defineEmits<{ saved: [supervisor: SupervisorView] }>();

const { t } = useI18n();
const { data: providers } = useProviders();
const { data: repositories } = useFetch<RepositoryView[]>("/api/repositories", { key: "repositories", lazy: true, server: false });

const FIELDS = new Set(["label", "nameTag", "aliases", "warming", "foldRatio", "repository", "researchRoad", ...ROAD_FIELDS]);

interface Draft {
  label: string;
  // Its name tag as written, empty for the default.
  nameTag: string;
  // The names it is called by, in its row's order.
  callNames: string[];
  // Its road, one whose provider is empty where it names none.
  road: RoadView;
  warming: Record<string, boolean>;
  threshold: number;
  repository: string;
  researchRoad: ResearchRoadView;
}

function draftOf(supervisor: SupervisorView): Draft {
  return {
    label: supervisor.label,
    nameTag: supervisor.nameTag ?? "",
    callNames: (supervisor.aliases ?? "").split(",").map((name) => name.trim()).filter((name) => name !== ""),
    road: { ...(supervisor.road ?? emptyRoad()) },
    warming: { ...supervisor.warming },
    threshold: percentOf(supervisor.foldRatio),
    repository: supervisor.repository ?? "",
    researchRoad: { ...supervisor.researchRoad }
  };
}

const saved = computed(() => draftOf(props.supervisor));
const draft = ref<Draft>(draftOf(props.supervisor));
const busy = ref(false);
const refusal = ref<{ field: string | null; text: string } | null>(null);

const repositoryItems = computed(() => (repositories.value ?? []).map((one) => ({ label: one.label, value: one.name, description: one.name })));
// The road its warming is switched on, none while it names none.
function roadOf(held: Draft): RoadView[] {
  return held.road.provider === "" ? [] : [held.road];
}

const researchRoadItems = computed(() => [
  { label: markedDefault(t, t("agents.label.research_road_agent"), true), value: "agent" as const },
  { label: t("agents.label.research_road_supervisor"), value: "supervisor" as const },
  { label: t("agents.label.research_road_chosen"), value: "chosen" as const }
]);

function pickResearchRoad(kind: ResearchRoadKind): void {
  draft.value.researchRoad = kind === "chosen" ? { ...draft.value.researchRoad, kind } : { kind, provider: "", model: "" };
}

// The chosen research road as the road field reads and writes it: its provider and model alone.
const researchRoadShown = computed<RoadView>({
  get: () => ({ ...emptyRoad(), provider: draft.value.researchRoad.provider, model: draft.value.researchRoad.model }),
  set: (road) => {
    draft.value.researchRoad = { kind: "chosen", provider: road.provider, model: road.model };
  }
});

function errorAt(field: string): string | undefined {
  return refusal.value?.field === field ? refusal.value.text : undefined;
}

const changes = useOpenedWith(() => draft.value);

// What differs from what is saved, as the agency takes it.
function changed(): Record<string, unknown> {
  const body: Record<string, unknown> = {};

  if (draft.value.label.trim() !== saved.value.label) body.label = draft.value.label.trim();
  if (draft.value.nameTag.trim() !== saved.value.nameTag) body.nameTag = draft.value.nameTag.trim() === "" ? null : draft.value.nameTag.trim();
  if (props.callNames && !sameValue(draft.value.callNames, saved.value.callNames)) body.aliases = draft.value.callNames;
  // A road is sent whole once it names its provider and model.
  if (!sameValue(draft.value.road, saved.value.road) && draft.value.road.model !== "") body.road = draft.value.road;
  if (!sameValue(draft.value.warming, saved.value.warming)) body.warming = draft.value.warming;
  if (draft.value.threshold !== saved.value.threshold) body.foldRatio = fractionOf(draft.value.threshold);
  if (draft.value.repository !== saved.value.repository) body.repository = draft.value.repository === "" ? null : draft.value.repository;
  // A chosen research road is sent once it names its model.
  const research = draft.value.researchRoad;
  if (!sameValue(research, saved.value.researchRoad) && (research.kind !== "chosen" || research.model !== "")) {
    body.researchRoad = research.kind === "chosen" ? research : { kind: research.kind };
  }

  return body;
}

// A change of its roads reads the supervisor again, so its first road stands above as the list now holds it; a field
// of its own the form holds unsaved is kept.
async function roadsChanged(_roads: AgentRoadView[]): Promise<void> {
  const answered = await $fetch<SupervisorView>(`/api/supervisors/${encodeURIComponent(props.supervisor.name)}`).catch(() => null);

  if (answered === null) return;

  draft.value = { ...draft.value, road: { ...(answered.road ?? emptyRoad()) } };
  emit("saved", answered);
}

async function save(): Promise<boolean> {
  busy.value = true;
  refusal.value = null;

  try {
    const answered = await $fetch<SupervisorView>(`/api/supervisors/${encodeURIComponent(props.supervisor.name)}`, { method: "PATCH", body: changed() });

    draft.value = draftOf(answered);
    emit("saved", answered);

    return true;
  } catch (failure) {
    refusal.value = refusalOf(t, failure);

    return false;
  } finally {
    busy.value = false;
  }
}

useFormPart({
  dirty: changes,
  save,
  discard: () => {
    draft.value = draftOf(props.supervisor);
    refusal.value = null;
  }
});
</script>
