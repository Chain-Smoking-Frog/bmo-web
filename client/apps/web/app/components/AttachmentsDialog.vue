<template>
  <!-- What one of the reader's agents is given (docs/web.md, 「System and organisation」, the agents tab at the reader's own node): per
       group, skills and MCP servers, the built-ins the system hands it marked as built-ins, then the reader's own and installed
       items, each checked where the agent uses or holds it. A group the agent's line takes none of stands disabled with a
       line saying so; where the delegation chain withholds the change or a declaration holds the built-ins, a line says
       who decided and those checkboxes stand disabled. An item is installed from a GitHub repository or a registry in
       place and attached to this agent. The save writes every group whole. -->
  <SettingsDialog v-model:open="open" :title="$t('attachments.title.dialog')" :description="props.label" :dirty="changes">
    <form id="attachments-form" class="flex flex-col gap-6" data-attachments-form @submit.prevent="void save()">
      <p v-if="lockLine !== null" class="text-sm text-muted" data-attachments-locked>{{ lockLine }}</p>

      <section v-for="group in GROUPS" :key="group" class="flex flex-col gap-2" :data-attachments-group="group" :data-attachments-takes="props.holder.takes[group]">
        <h3 class="text-sm font-semibold text-highlighted">{{ $t(GROUP_WORDS[group].title) }}</h3>
        <p v-if="!props.holder.takes[group]" class="text-sm text-muted" data-attachments-takes-none>{{ $t(GROUP_WORDS[group].takesNone) }}</p>
        <EmptyState v-else-if="props.items[group].length === 0 && props.holder.builtIn[group].length === 0" data-attachments-empty :text="$t(GROUP_WORDS[group].none)" />
        <div v-if="props.holder.builtIn[group].length > 0 || props.items[group].length > 0" role="group" :aria-label="$t(GROUP_WORDS[group].title)" class="flex flex-col gap-3">
          <!-- The checkbox hands its attributes to its box alone, so the mark the item carries is held by a wrapper. -->
          <div v-for="item in props.holder.builtIn[group]" :key="`built-in:${item.name}`" :data-attachments-built-in="item.name">
            <UCheckbox
              :model-value="used[group].includes(item.name)"
              :description="item.description ?? undefined"
              :disabled="builtInLocked || busy"
              @update:model-value="(on: boolean | 'indeterminate') => use(group, item.name, on === true)"
            >
              <template #label>
                <span class="inline-flex items-center gap-2">
                  <span>{{ itemTitle(item) }}</span>
                  <UBadge color="neutral" variant="soft" size="sm" :label="$t('attachments.label.built_in')" data-attachments-built-in-mark />
                </span>
              </template>
            </UCheckbox>
          </div>
          <UCheckbox
            v-for="item in props.items[group]"
            :key="item.name"
            :model-value="chosen[group].includes(item.name)"
            :label="itemTitle(item)"
            :description="item.origin === 'installed' ? $t('skills.label.installed') : $t('skills.label.own')"
            :disabled="!props.holder.takes[group] || !props.may.allowed || busy"
            :data-attachments-item="item.name"
            @update:model-value="(on: boolean | 'indeterminate') => choose(group, item.name, on === true)"
          />
        </div>
      </section>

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

import type { CatalogueApp } from "#shared/app-catalogue";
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
const KIND_GROUPS: Readonly<Partial<Record<CatalogueApp["kind"], AttachedKind>>> = { skill: "skills", mcp: "mcp" };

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

const builtInLocked = computed(() => !props.may.allowed || props.holder.builtInFixed);

// Who keeps the reader from changing what this agent is handed: the delegation chain, else the declaration.
const lockLine = computed(() => {
  if (!props.may.allowed) return t("attachments.label.withheld", { decided: decidedLine(t, props.may.decided) ?? "" });
  if (props.holder.builtInFixed && (props.holder.builtIn.skills.length > 0 || props.holder.builtIn.mcp.length > 0)) return t("attachments.label.built_in_fixed");

  return null;
});

watch(
  open,
  (standing) => {
    if (!standing) return;

    chosen.skills = [...props.holder.skills];
    chosen.mcp = [...props.holder.mcp];
    used.skills = props.holder.builtIn.skills.filter((item) => item.on).map((item) => item.name);
    used.mcp = props.holder.builtIn.mcp.filter((item) => item.on).map((item) => item.name);
    refusal.value = "";
  },
  { immediate: true }
);

// An item by its title in the reader's locale where it carries one, else the maker's, else its name.
function itemTitle(item: AttachableItem | BuiltInItem): string {
  return item.titles[locale.value] ?? item.title ?? item.name;
}

function choose(group: AttachedKind, name: string, on: boolean): void {
  chosen[group] = on ? [...new Set([...chosen[group], name])] : chosen[group].filter((one) => one !== name);
}

function use(group: AttachedKind, name: string, on: boolean): void {
  used[group] = on ? [...new Set([...used[group], name])] : used[group].filter((one) => one !== name);
}

// An item installed from its repository is listed once the reader's items are read again, and checked for this agent
// where its kind is one the agent's line takes.
function installed(app: CatalogueApp): void {
  const group = KIND_GROUPS[app.kind];

  emit("installed");

  if (group !== undefined && props.holder.takes[group]) choose(group, app.name, true);
}

async function save(): Promise<void> {
  if (!changes.dirty.value) return;

  busy.value = true;
  refusal.value = "";

  try {
    const path = `/api/account/attachments/${props.holder.kind}/${encodeURIComponent(props.holder.name)}`;
    const body = { skills: chosen.skills, mcp: chosen.mcp, builtIn: { skills: used.skills, mcp: used.mcp } };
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
