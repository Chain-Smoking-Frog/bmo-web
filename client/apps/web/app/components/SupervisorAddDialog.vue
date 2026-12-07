<template>
  <!-- A supervisor added by its name, label, the title of the console room it answers alone, its road's provider and
       model and its repository, filed under the account of the one who adds it; a refusal stands under the field it
       names. -->
  <SettingsDialog v-model:open="open" wide :title="$t('agents.title.supervisor_add')" :dirty="addChanges">
    <form id="supervisor-add-form" class="flex flex-col gap-4" data-supervisor-add-form @submit.prevent="void add()">
      <div class="grid gap-4 sm:grid-cols-2">
        <UFormField :label="$t('common.label.name')" name="name" :error="addErrorAt('name')">
          <UInput v-model="draft.name" class="w-full font-mono" :aria-label="$t('common.label.name')" />
        </UFormField>
        <UFormField :label="$t('agents.label.display_name')" name="label" :error="addErrorAt('label')">
          <UInput v-model="draft.label" class="w-full" :aria-label="$t('agents.label.display_name')" />
        </UFormField>
      </div>

      <UFormField :label="$t('agents.label.room_title')" name="room" :error="addErrorAt('room')">
        <UInput v-model="draft.room" class="w-full" :aria-label="$t('agents.label.room_title')" />
      </UFormField>

      <RoadField v-model="draft.road" :line="SUPERVISOR_LINE" :whole="false" :refusal="addRefusal" :disabled="addBusy" :runs-as-owner="owner.deployment" />

      <UFormField :label="$t('agents.label.work_repository')" name="repository" :error="addErrorAt('repository')">
        <ChoiceSelect v-model="draft.repository" :items="repositoryItems" value-key="value" class="w-full sm:w-1/2" :aria-label="$t('agents.label.work_repository')" />
      </UFormField>

      <p v-if="addRefusal !== null && !ADD_FIELDS.has(addRefusal.field ?? '')" role="alert" class="break-words text-sm text-error">{{ addRefusal.text }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="addBusy" @click="close()" />
      <UButton type="submit" form="supervisor-add-form" :label="$t('common.action.add')" :loading="addBusy" :disabled="addBusy || !addComplete" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useIsland } from "bmo-ui/app/domain/island";

import { emptyRoad, refusalOf, SUPERVISOR_LINE } from "~/domain/axes";
import { useSectionAccess } from "~/domain/section-access";
import { mayRead } from "#shared/sections";

import type { RepositoryView, RoadView, SupervisorAddedView } from "#shared/axes";
import type { OwnerChat } from "#shared/types";

// `seed` is the road a new supervisor starts on, the default answerer's provider and model where one is known; it
// may be changed before the add. `added` is told once the supervisor stands, so the lists are read again.
const props = withDefaults(defineProps<{ seed?: RoadView | null }>(), { seed: null });
const emit = defineEmits<{ added: [] }>();
const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const island = useIsland(t);

// Whether the one signed in is the deployment's own account: a supervisor they add is filed under it, and so runs as
// the owner's own user.
const { data: owner } = useFetch<OwnerChat>("/api/owner", { key: "owner", default: () => ({ chatId: null, senderId: null, senders: [], administrator: false, deployment: false, questions: false, questionRoom: null, name: null }) });
// The repository chooser reads the repositories tab, which this reader may not read.
const access = useSectionAccess();
const { data: repositories } = useFetch<RepositoryView[]>("/api/repositories", { key: "repositories", lazy: true, server: false, immediate: mayRead(access.value, "repositories") });

// The add's fields, and the ones a refusal stands under.
const ADD_FIELDS = new Set(["name", "label", "room", "repository", "provider", "model"]);

interface SupervisorDraft {
  name: string;
  label: string;
  // The title of the console room it answers alone.
  room: string;
  // Its road's provider and model, the rest of the road standing as the provider's own until its row sets it.
  road: RoadView;
  repository: string;
}

function emptyDraft(): SupervisorDraft {
  const seed = props.seed;

  return { name: "", label: "", room: "", road: seed === null ? emptyRoad() : { ...emptyRoad(), provider: seed.provider, model: seed.model }, repository: "" };
}

const addBusy = ref(false);
const draft = ref<SupervisorDraft>(emptyDraft());
const addRefusal = ref<{ field: string | null; text: string } | null>(null);
// Each opening starts from an empty form on the seeded road, set before the opened form is taken as unchanged.
watch(
  open,
  (now) => {
    if (!now) return;

    draft.value = emptyDraft();
    addRefusal.value = null;
  },
  { flush: "sync" }
);
const addChanges = useOpenedWith(() => draft.value, { open });
const addComplete = computed(() =>
  draft.value.name.trim() !== "" && draft.value.label.trim() !== "" && draft.value.room.trim() !== "" && draft.value.repository !== "" && draft.value.road.provider !== "" && draft.value.road.model !== ""
);
const repositoryItems = computed(() => (repositories.value ?? []).map((one) => ({ label: one.label, value: one.name, description: one.name })));

function addErrorAt(field: string): string | undefined {
  return addRefusal.value?.field === field ? addRefusal.value.text : undefined;
}

// An add registers the supervisor whole, or nothing of it where any part is refused.
async function add(): Promise<void> {
  addBusy.value = true;
  addRefusal.value = null;

  try {
    const label = draft.value.label.trim();
    const title = draft.value.room.trim();
    const added = await $fetch<SupervisorAddedView>("/api/supervisors", {
      method: "POST",
      body: { ...draft.value, name: draft.value.name.trim(), label, room: title }
    });

    // What was added holds no change from here on, so nothing while the lists are read again asks to throw it away.
    await addChanges.take();
    emit("added");
    // A console room already standing under the title was taken back rather than made anew, and the owner is told so.
    if (added.takenBack) island.say({ key: `room-taken-back:${added.name}`, title: t("agents.message.supervisor_room_taken_back", { label, title }) });

    open.value = false;
  } catch (failure) {
    addRefusal.value = refusalOf(t, failure);
  } finally {
    addBusy.value = false;
  }
}
</script>
