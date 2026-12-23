<template>
  <!-- What one of the reader's agents is given (docs/web.md, 「System and organisation」, the agents tab at the reader's own node): per
       group, skills and MCP servers, a supervisor's built-ins marked as built-ins, a role agent's being set in its
       settings, then the reader's own and installed items, each checked where the agent uses or holds it. A group the
       agent's line takes none of stands disabled with a line saying so; where the delegation chain withholds the change
       or a declaration holds the built-ins, a line says who decided and those checkboxes stand disabled. An item is installed from a GitHub repository or a registry in
       place and attached to this agent. The save writes every group whole. -->
  <SettingsDialog v-model:open="open" :title="$t('attachments.title.dialog')" :description="props.label" :dirty="changes">
    <form id="attachments-form" class="flex flex-col gap-6" data-attachments-form @submit.prevent="void save()">
      <p v-if="lockLine !== null" class="text-sm text-muted" data-attachments-locked>{{ lockLine }}</p>

      <DialogTabs v-model="tab" :tabs="tabs" :aria-label="$t('common.aria.dialog_tabs')">
        <template v-for="group in GROUPS" :key="group" #[group]>
          <section class="flex min-w-0 flex-col gap-2" :aria-label="$t(GROUP_WORDS[group].title)" :data-attachments-group="group" :data-attachments-takes="props.holder.takes[group]">
            <p v-if="!props.holder.takes[group]" class="text-sm text-muted" data-attachments-takes-none>{{ $t(GROUP_WORDS[group].takesNone) }}</p>
            <EmptyState v-if="choices[group].length === 0" data-attachments-empty :text="$t(GROUP_WORDS[group].none)" />
            <PickList v-else :model-value="picked(group)" :items="choices[group]" :label="$t(GROUP_WORDS[group].title)" :disabled="busy" @update:model-value="(next) => pick(group, next)" />
          </section>
        </template>
      </DialogTabs>

      <div class="flex flex-wrap justify-end gap-2">
        <UButton
          color="neutral"
          variant="outline"
          icon="i-logos-github-icon"
          :label="$t('app_catalogue.action.from_github')"
          :disabled="!props.may.allowed || busy"
          data-attachments-github
          @click="githubOpen = true"
        />
        <UButton
          color="neutral"
          variant="outline"
          icon="i-material-symbols-travel-explore"
          :label="$t('app_catalogue.action.from_registry')"
          :disabled="!props.may.allowed || busy"
          data-attachments-registry
          @click="registryOpen = true"
        />
      </div>

      <p v-if="refusal !== ''" role="alert" class="break-words text-sm text-error" data-attachments-refusal>{{ refusal }}</p>
    </form>

    <template #footer="{ close }">
      <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" :disabled="busy" @click="close()" />
      <UButton type="submit" form="attachments-form" :label="$t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value" data-attachments-save />
    </template>
  </SettingsDialog>

  <CatalogueGithubDialog v-model:open="githubOpen" @installed="installed" />
  <CatalogueRegistryDialog v-model:open="registryOpen" @installed="installed" />
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { decidedLine } from "~/domain/chain-decided";

import type { CatalogueApp, CataloguePart } from "#shared/app-catalogue";
import type { AttachableItem, AttachedKind, AttachmentHolder, BuiltInItem } from "#shared/attachments";
import type { OwnPermission } from "#shared/own-agents";

interface Props {
  holder: AttachmentHolder;
  // The agent as its row names it.
  label: string;
  items: Record<AttachedKind, AttachableItem[]>;
  // Whether the reader may change what their agents are handed.
  may: OwnPermission;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ saved: [holder: AttachmentHolder]; installed: [] }>();
const { t, locale } = useI18n();

const GROUPS: readonly AttachedKind[] = ["skills", "mcp"];
const GROUP_WORDS: Readonly<Record<AttachedKind, { title: string; none: string; takesNone: string }>> = {
  skills: { title: "attachments.label.skills", none: "attachments.label.skills_none", takesNone: "attachments.label.takes_no_skills" },
  mcp: { title: "attachments.label.mcp", none: "attachments.label.mcp_none", takesNone: "attachments.label.takes_no_mcp" }
};
// The catalogue kind an installed item is attached under.
const KIND_GROUPS: Readonly<Partial<Record<CataloguePart["kind"], AttachedKind>>> = { skill: "skills", mcp: "mcp" };

interface PickItem {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  disabled: boolean;
}

const tab = ref<string>("skills");
const tabs = computed(() => GROUPS.map((group) => ({ value: group, label: t(GROUP_WORDS[group].title) })));
const chosen = reactive<Record<AttachedKind, string[]>>({ skills: [], mcp: [] });
const used = reactive<Record<AttachedKind, string[]>>({ skills: [], mcp: [] });
const busy = ref(false);
const refusal = ref("");
const githubOpen = ref(false);
const registryOpen = ref(false);

const changes = useOpenedWith(
  () => ({ skills: [...chosen.skills].sort(), mcp: [...chosen.mcp].sort(), builtSkills: [...used.skills].sort(), builtMcp: [...used.mcp].sort() }),
  { open }
);

// A role agent's built-ins are its own settings', which a write here leaves as they stand.
const builtInHeld = computed<Record<AttachedKind, BuiltInItem[]>>(() => (props.holder.kind === "supervisor" ? props.holder.builtIn : { skills: [], mcp: [] }));

const builtInLocked = computed(() => !props.may.allowed || props.holder.builtInFixed);

// Who keeps the reader from changing what this agent is handed: the delegation chain, else the declaration.
const lockLine = computed(() => {
  if (!props.may.allowed) return t("attachments.label.withheld", { decided: decidedLine(t, props.may.decided) ?? "" });
  if (props.holder.builtInFixed && (builtInHeld.value.skills.length > 0 || builtInHeld.value.mcp.length > 0)) return t("attachments.label.built_in_fixed");

  return null;
});

watch(
  open,
  (standing) => {
    if (!standing) return;

    chosen.skills = [...props.holder.skills];
    chosen.mcp = [...props.holder.mcp];
    used.skills = builtInHeld.value.skills.filter((item) => item.on).map((item) => item.name);
    used.mcp = builtInHeld.value.mcp.filter((item) => item.on).map((item) => item.name);
    refusal.value = "";
    tab.value = "skills";
  },
  { immediate: true }
);

// An item by its title in the reader's locale where it carries one, else the maker's, else its name.
function itemTitle(item: AttachableItem | BuiltInItem): string {
  return item.titles[locale.value] ?? item.title ?? item.name;
}

// The built-ins and the reader's own items stand in one list, told apart by the prefix of the value.
const BUILT_IN = "built-in:";
const OWN = "own:";

const choices = computed<Record<AttachedKind, PickItem[]>>(() => ({ skills: choicesOf("skills"), mcp: choicesOf("mcp") }));

function choicesOf(group: AttachedKind): PickItem[] {
  const builtIn = builtInHeld.value[group].map((item) => ({
    value: `${BUILT_IN}${item.name}`,
    label: itemTitle(item),
    description: item.description ?? undefined,
    badge: t("attachments.label.built_in"),
    disabled: builtInLocked.value
  }));
  const own = props.items[group].map((item) => ({
    value: `${OWN}${item.name}`,
    label: itemTitle(item),
    description: t(item.origin === "installed" ? "skills.label.installed" : "skills.label.own"),
    disabled: !props.holder.takes[group] || !props.may.allowed
  }));

  return [...builtIn, ...own];
}

function picked(group: AttachedKind): string[] {
  const listed = new Set(choices.value[group].map((one) => one.value));

  return [...used[group].map((name) => `${BUILT_IN}${name}`), ...chosen[group].map((name) => `${OWN}${name}`)].filter((value) => listed.has(value));
}

// A name held that the list no longer offers is kept as it stands.
function pick(group: AttachedKind, next: string[]): void {
  const namesOf = (prefix: string): string[] => next.filter((value) => value.startsWith(prefix)).map((value) => value.slice(prefix.length));
  const gone = chosen[group].filter((name) => !props.items[group].some((item) => item.name === name));

  used[group] = namesOf(BUILT_IN);
  chosen[group] = [...namesOf(OWN), ...gone];
}

// A plugin installed from its repository has its items listed once the reader's are read again, each checked for this
// agent where its kind is one the agent's line takes.
function installed(app: CatalogueApp): void {
  emit("installed");

  for (const part of app.parts) {
    const group = KIND_GROUPS[part.kind];

    if (group !== undefined && props.holder.takes[group]) chosen[group] = [...new Set([...chosen[group], part.name])];
  }
}

async function save(): Promise<void> {
  if (!changes.dirty.value) return;

  busy.value = true;
  refusal.value = "";

  try {
    const path = `/api/account/attachments/${props.holder.kind}/${encodeURIComponent(props.holder.name)}`;
    const body = { skills: chosen.skills, mcp: chosen.mcp, ...(props.holder.kind === "supervisor" ? { builtIn: { skills: used.skills, mcp: used.mcp } } : {}) };
    const saved = await $fetch<AttachmentHolder>(path, { method: "PUT", body });

    emit("saved", saved);
    open.value = false;
  } catch (error) {
    refusal.value = failureText(error, t("attachments.error.save_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
