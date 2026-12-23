<template>
  <!-- One agent added (docs/web.md, the own agents section): what it stands as first — the reader's own BMO, a
       supervisor under any name (the administrator's act alone) or an agent of a role with a seat left — then its
       name, the fields a supervisor's add needs, and the reader's skills and MCP servers it is given. A refusal of the
       add stands under the field it names; once the agent stands, what was made is said in a notice, and a part of
       it that could not be saved is said there with why. -->
  <SettingsDialog v-model:open="open" wide :title="$t('own_agents.title.add')" :dirty="addChanges">
    <form id="agent-add-form" class="flex flex-col gap-4" data-agent-add-form @submit.prevent="void add()">
      <DialogTabs v-model="tab" :tabs="tabs" :refused="refused" :aria-label="$t('common.aria.dialog_tabs')">
        <template #basic>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="basic">
            <UFormField :label="$t('agents.label.column_role')" name="kind" :error="addErrorAt('kind')">
              <ChoiceSelect v-model="draft.kind" :items="kindItems" value-key="value" class="w-full sm:w-1/2" :aria-label="$t('agents.label.column_role')" data-agent-add-kind />
            </UFormField>

            <template v-if="chosen?.kind === 'supervisor'">
              <div class="grid gap-4 sm:grid-cols-2">
                <UFormField required :label="$t('common.label.name')" name="name" :error="addErrorAt('name')">
                  <UInput v-model="draft.name" class="w-full font-mono" :aria-label="$t('common.label.name')" data-agent-add-key />
                </UFormField>
                <UFormField required :label="$t('agents.label.display_name')" name="label" :error="addErrorAt('label')">
                  <UInput v-model="draft.label" class="w-full" :aria-label="$t('agents.label.display_name')" data-agent-add-name />
                </UFormField>
              </div>

              <UFormField required :label="$t('agents.label.room_title')" name="room" :error="addErrorAt('room')">
                <UInput v-model="draft.room" class="w-full" :aria-label="$t('agents.label.room_title')" />
              </UFormField>

              <RoadField v-model="draft.road" :line="SUPERVISOR_LINE" :whole="false" :refusal="addRefusal" :disabled="addBusy" />

              <UFormField required :label="$t('agents.label.work_repository')" name="repository" :error="addErrorAt('repository')">
                <ChoiceSelect v-model="draft.repository" :items="repositoryItems" value-key="value" class="w-full sm:w-1/2" :aria-label="$t('agents.label.work_repository')" />
              </UFormField>
            </template>

            <UFormField :hint="$t('common.label.optional')" v-else-if="chosen !== null" :label="$t('common.label.name')" name="label" :help="nameHelp" :error="addErrorAt('label') ?? addErrorAt('name')">
              <UInput v-model="draft.label" class="w-full sm:w-1/2" :maxlength="AGENT_LABEL_MOST" :placeholder="namePlaceholder" :aria-label="$t('common.label.name')" data-agent-add-name />
            </UFormField>
          </div>
        </template>
        <template #attachments>
          <!-- The reader's skills and MCP servers the agent is given, each group disabled and saying so where the agent's
               line takes none of it. -->
          <div class="flex min-w-0 flex-col gap-6" data-dialog-tab="attachments">
            <section v-for="group in shownGroups" :key="group" class="flex flex-col gap-2" :data-agent-add-group="group">
              <h3 class="text-sm font-semibold text-highlighted">{{ $t(GROUP_WORDS[group].title) }}</h3>
              <p v-if="!takes(group)" class="text-sm text-muted">{{ $t(GROUP_WORDS[group].takesNone) }}</p>
              <PickList v-else :model-value="draft[group]" :items="itemsOf(group)" :label="$t(GROUP_WORDS[group].title)" :disabled="addBusy" @update:model-value="(chosen) => (draft[group] = chosen)" />
            </section>
          </div>
        </template>
      </DialogTabs>

      <p v-if="addRefusal !== null && !FIELDS.has(addRefusal.field ?? '')" role="alert" class="break-words text-sm text-error" data-agent-add-refusal>{{ addRefusal.text }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="addBusy" @click="close()" />
      <UButton type="submit" form="agent-add-form" :label="$t('common.action.add')" :loading="addBusy" :disabled="addBusy || !addComplete" data-agent-add-save />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useIsland } from "bmo-ui/app/domain/island";

import { emptyRoad, refusalOf, SUPERVISOR_LINE } from "~/domain/axes";
import { useSectionAccess } from "~/domain/section-access";
import { AGENT_LABEL_MOST } from "#shared/own-agents";
import { mayRead } from "#shared/sections";

import type { AttachableItem, AttachedKind, Attachments } from "#shared/attachments";
import type { RepositoryView, RoadView, SupervisorAddedView } from "#shared/axes";
import type { OwnRoleView } from "#shared/own-agents";

// `roles` are the roles an agent may be added to now; `ownBmo` whether the reader may make their own BMO again, whose
// key `ownBmoName` is and whose call names `callNames` stand, kept as they are when its name is set; `supervisor`
// whether the reader may add a supervisor under any name; `seed` the road such a supervisor starts on;
// `attachments` the reader's holders and the items they may give. `added` is told once the agent stands, so the
// lists are read again.
interface Props {
  roles: OwnRoleView[];
  ownBmo: boolean;
  ownBmoName: string;
  callNames: string[];
  supervisor: boolean;
  seed?: RoadView | null;
  attachments: Attachments | null;
}

const props = withDefaults(defineProps<Props>(), { seed: null });
const emit = defineEmits<{ added: [] }>();
const open = defineModel<boolean>("open", { required: true });

const { t, locale } = useI18n();
const island = useIsland(t);

// The repository chooser reads the repositories tab, which this reader may not read.
const access = useSectionAccess();
const { data: repositories } = useFetch<RepositoryView[]>("/api/repositories", { key: "repositories", lazy: true, server: false, immediate: props.supervisor && mayRead(access.value, "repositories") });

// The fields a refusal of the add may stand under.
const FIELDS = new Set(["kind", "name", "label", "room", "repository", "provider", "model"]);
const tab = ref("basic");
const tabs = computed(() => [
  { value: "basic", label: t("common.label.tab_basic"), fields: ["kind", "name", "label", "room", "repository", "provider", "model"] },
  ...(shownGroups.value.length > 0 ? [{ value: "attachments", label: t("common.label.tab_attachments") }] : [])
]);
const refused = computed(() => (typeof addRefusal.value?.field === "string" ? [addRefusal.value.field] : []));
const GROUPS: readonly AttachedKind[] = ["skills", "mcp"];
const GROUP_WORDS: Readonly<Record<AttachedKind, { title: string; takesNone: string }>> = {
  skills: { title: "attachments.label.skills", takesNone: "attachments.label.takes_no_skills" },
  mcp: { title: "attachments.label.mcp", takesNone: "attachments.label.takes_no_mcp" }
};

// What the agent stands as: the reader's own BMO, a supervisor under a name of its own, or an agent of a role.
type Kind = { kind: "own-bmo" } | { kind: "supervisor" } | { kind: "role"; role: OwnRoleView };

const kinds = computed<{ value: string; label: string; kind: Kind }[]>(() => [
  ...(props.ownBmo ? [{ value: "own-bmo", label: t("own_agents.label.kind_own_bmo"), kind: { kind: "own-bmo" as const } }] : []),
  ...(props.supervisor ? [{ value: "supervisor", label: t("agents.label.column_supervisor"), kind: { kind: "supervisor" as const } }] : []),
  ...props.roles.map((role) => ({ value: `role:${role.role}`, label: role.label, kind: { kind: "role" as const, role } }))
]);
const kindItems = computed(() => kinds.value.map(({ value, label }) => ({ value, label })));

interface AddDraft {
  kind: string;
  // The name the agent is shown by.
  label: string;
  // A supervisor's key, the title of the console room it answers alone, its road and its repository.
  name: string;
  room: string;
  road: RoadView;
  repository: string;
  skills: string[];
  mcp: string[];
}

function emptyDraft(): AddDraft {
  const seed = props.seed;

  return {
    kind: kinds.value[0]?.value ?? "",
    label: "",
    name: "",
    room: "",
    road: seed === null ? emptyRoad() : { ...emptyRoad(), provider: seed.provider, model: seed.model },
    repository: "",
    skills: [],
    mcp: []
  };
}

const addBusy = ref(false);
const draft = ref<AddDraft>(emptyDraft());
const addRefusal = ref<{ field: string | null; text: string } | null>(null);
// Each opening starts from an empty form on the first choice, set before the opened form is taken as unchanged.
watch(
  open,
  (now) => {
    if (!now) return;

    draft.value = emptyDraft();
    addRefusal.value = null;
    tab.value = "basic";
  },
  { flush: "sync" }
);
const addChanges = useOpenedWith(() => ({ ...draft.value, skills: [...draft.value.skills].sort(), mcp: [...draft.value.mcp].sort() }), { open });

const chosen = computed<Kind | null>(() => kinds.value.find((one) => one.value === draft.value.kind)?.kind ?? null);
const repositoryItems = computed(() => (repositories.value ?? []).map((one) => ({ label: one.label, value: one.name, description: one.name })));
const addComplete = computed(() => {
  const kind = chosen.value;

  if (kind === null) return false;
  if (kind.kind !== "supervisor") return true;

  const held = draft.value;

  return held.name.trim() !== "" && held.label.trim() !== "" && held.room.trim() !== "" && held.repository !== "" && held.road.provider !== "" && held.road.model !== "";
});

// The name an agent left unnamed is shown by: its role's, or the own BMO's as the reader's organisation sets it.
const namePlaceholder = computed(() => (chosen.value?.kind === "role" ? chosen.value.role.label : undefined));
const nameHelp = computed(() => (chosen.value?.kind === "role" ? t("own_agents.label.name_empty_role") : t("own_agents.label.name_empty_bmo")));

// Whether the chosen agent's line takes a group at all, read off an agent of the reader's on the same line; where
// none stands to say, the group is offered and the agency judges it.
function takes(group: AttachedKind): boolean {
  const kind = chosen.value;
  const holders = props.attachments?.holders ?? [];

  if (kind === null) return false;

  const like = kind.kind === "role" ? holders.find((holder) => holder.kind === "agent" && holder.line === kind.role.line) : holders.find((holder) => holder.kind === "supervisor");

  return like?.takes[group] ?? true;
}

// A group stands where the reader holds anything to give in it.
const shownGroups = computed(() => (chosen.value === null ? [] : GROUPS.filter((group) => (props.attachments?.[group].length ?? 0) > 0)));

function itemTitle(item: AttachableItem): string {
  return item.titles[locale.value] ?? item.title ?? item.name;
}

function itemsOf(group: AttachedKind): { value: string; label: string; description: string }[] {
  return (props.attachments?.[group] ?? []).map((item) => ({ value: item.name, label: itemTitle(item), description: t(item.origin === "installed" ? "skills.label.installed" : "skills.label.own") }));
}

// The control a refusal of the field names stands in: the name's input for a name, else the save button.
function refusedField(field: string | null): HTMLElement | null {
  const marked = field === "name" && chosen.value?.kind === "supervisor" ? "data-agent-add-key" : field === "name" || field === "label" ? "data-agent-add-name" : "data-agent-add-save";

  return document.querySelector<HTMLElement>(`[${marked}] input, input[${marked}], button[${marked}]`);
}

function addErrorAt(field: string): string | undefined {
  return addRefusal.value?.field === field ? addRefusal.value.text : undefined;
}

// The agent made as its kind asks, answered with the holder its skills and MCP servers are given on, the name it is
// shown by, and the parts after it still to save.
async function made(kind: Kind): Promise<{ holder: { kind: "supervisor" | "agent"; name: string }; shown: string; after: (() => Promise<unknown>)[]; takenBack: boolean }> {
  const label = draft.value.label.trim();

  if (kind.kind === "role") {
    const added = await $fetch<{ name: string }>("/api/account/own-agents", { method: "POST", body: { role: kind.role.role, ...(label === "" ? {} : { label }) } });

    return { holder: { kind: "agent", name: added.name }, shown: label === "" ? kind.role.label : label, after: [], takenBack: false };
  }

  if (kind.kind === "own-bmo") {
    await $fetch("/api/account/own-bmo", { method: "POST" });

    return {
      holder: { kind: "supervisor", name: props.ownBmoName },
      shown: label === "" ? t("own_agents.label.kind_own_bmo") : label,
      after: label === "" ? [] : [() => $fetch("/api/account/agent", { method: "PUT", body: { name: label, callNames: props.callNames } })],
      takenBack: false
    };
  }

  const room = draft.value.room.trim();
  const added = await $fetch<SupervisorAddedView>("/api/supervisors", { method: "POST", body: { ...draft.value, name: draft.value.name.trim(), label, room } });

  return { holder: { kind: "supervisor", name: added.name }, shown: label, after: [], takenBack: added.takenBack };
}

// The add makes the agent whole or nothing of it; what is set on it after it stands — the own BMO's name, the skills
// and MCP servers it is given — is said in the notice where it could not be saved, the agent standing.
async function add(): Promise<void> {
  const kind = chosen.value;

  if (kind === null) return;

  addBusy.value = true;
  addRefusal.value = null;

  let stood: Awaited<ReturnType<typeof made>>;

  try {
    stood = await made(kind);
  } catch (failure) {
    addRefusal.value = refusalOf(t, failure);
    addBusy.value = false;
    await nextTick();
    // The save button let focus go while the add was under way; it comes back to the field the refusal names, or
    // to the save button, so the next key — Escape among them — reaches the window.
    refusedField(addRefusal.value.field)?.focus();

    return;
  }

  const { skills, mcp } = draft.value;
  const after = [...stood.after];

  if (skills.length > 0 || mcp.length > 0) {
    after.push(() => $fetch(`/api/account/attachments/${stood.holder.kind}/${encodeURIComponent(stood.holder.name)}`, { method: "PUT", body: { skills, mcp } }));
  }

  const failures: string[] = [];

  for (const step of after) {
    try {
      await step();
    } catch (failure) {
      failures.push(failureText(failure, t("common.error.save_failed")));
    }
  }

  // What was added holds no change from here on, so nothing while the lists are read again asks to throw it away.
  await addChanges.take();
  addBusy.value = false;
  emit("added");
  open.value = false;

  if (failures.length > 0) {
    island.say({ key: `agent-added:${stood.holder.name}`, tone: "warning", title: t("own_agents.message.added_part", { name: stood.shown }), description: failures.join("\n") });
  } else {
    island.say({ key: `agent-added:${stood.holder.name}`, tone: "success", title: t("own_agents.message.added", { name: stood.shown }) });
  }

  // A console room already standing under the title was taken back rather than made anew, and the reader is told so.
  if (stood.takenBack) island.say({ key: `room-taken-back:${stood.holder.name}`, title: t("agents.message.supervisor_room_taken_back", { label: stood.shown, title: draft.value.room.trim() }) });
}
</script>
