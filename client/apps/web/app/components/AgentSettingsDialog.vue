<template>
  <!-- One of the reader's own agents, its settings in tabs with one save (docs/web.md, 「Settings」, the own-agents
       section): its road and switches; its sessions; its prompts and the reader's instruction to it; and what it is
       given. A setting its role holds follows the role until it is set here, one with no role value stands at its
       default, and each says which. Its road list saves each change at once. -->
  <SettingsDialog v-model:open="open" wide :title="props.title" :description="props.title === props.role.label ? undefined : props.role.label" :dirty="dirty">
    <form :id="formId" class="flex min-w-0 flex-col gap-4" data-agent-settings @submit.prevent="void save()">
      <DialogTabs v-model="tab" :tabs="tabs" :refused="refused" :aria-label="$t('common.aria.dialog_tabs')">
        <template #general>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="general">
            <!-- The road list carries its own heading. -->
            <div v-if="props.agent.held" class="flex min-w-0 flex-col gap-2">
              <AgentRoads
                :url="`/api/role-agents/${encodeURIComponent(props.agent.name)}/roads`"
                :line="props.role.line"
                :roads="props.agent.roads"
                :disabled="!props.view.road.allowed || props.agent.fixed.includes('roads')"
                :empty-text="$t('agents.label.agent_follows')"
                :supply="{ providers: props.view.providers, modelsUrl }"
                @changed="emit('roadsChanged')"
                @unsaved="(held: boolean) => (roadUnsaved = held)"
              />
              <p v-if="roadNote !== undefined" class="text-sm text-muted">{{ roadNote }}</p>
            </div>
            <UFormField v-else :label="$t('agents.label.column_road')" name="provider">
              <p class="text-sm text-muted" data-agent-road>{{ roadLine(props.agent.road, props.view.providers, $t("agents.label.agent_follows")) }}</p>
            </UFormField>

            <template v-if="form !== null && shown !== null">
              <LaidField
                v-model:own="form.own.followsAsker"
                :label="$t('agents.label.agent_follows')"
                name="followsAsker"
                :error="errorAt('followsAsker')"
                :switch-label="$t('own_agents.label.set_own')"
                :state="originWords('followsAsker')"
                :disabled="locked('followsAsker') || props.agent.road === null"
                :fixed="heldLine('followsAsker') ?? (props.agent.road === null ? $t('own_agents.label.no_road') : undefined)"
              >
                <ChoiceSelect
                  :model-value="props.agent.road === null || shown.followsAsker ? 'on' : 'off'"
                  :items="switchItems(props.role.preset.followsAsker)"
                  value-key="value"
                  class="w-full sm:w-48"
                  :disabled="!editable('followsAsker') || !form.own.followsAsker || props.agent.road === null"
                  :aria-label="$t('agents.label.agent_follows')"
                  data-agent-follows
                  @update:model-value="(value: string) => form && (form.followsAsker = value === 'on')"
                />
              </LaidField>

              <div class="flex flex-col gap-3">
                <USwitch v-model="switches.enabled" :label="$t('agents.label.column_enabled')" :disabled="busy || enabledHeld" data-agent-enabled />
                <USwitch v-model="switches.projectUse" :label="$t('own_agents.label.project_use')" :disabled="busy || props.agent.fixed.includes('switch')" data-agent-project-use />
                <USwitch v-model="switches.peakRest" :label="$t('own_agents.label.peak_rest')" :disabled="busy" data-agent-peak-rest />
                <p v-if="props.agent.fixed.includes('switch')" class="text-sm text-muted">{{ $t("own_agents.label.fixed") }}</p>
              </div>
            </template>
          </div>
        </template>

        <template #sessions>
          <div v-if="form !== null" class="flex min-w-0 flex-col gap-4" data-dialog-tab="sessions">
            <LaidField v-bind="defaultField('sessions')" :label="$t('agents.label.column_sessions')" name="sessions" :error="errorAt('sessions')" @revert="form.sessions = DEFAULT_SESSIONS">
              <ChoiceSelect v-model="form.sessions" :items="sessionItems" value-key="value" class="w-full sm:w-48" :disabled="!editable('sessions')" :aria-label="$t('agents.label.column_sessions')" data-agent-sessions />
            </LaidField>
            <LaidField v-bind="defaultField('keepsCache')" :label="$t('agents.label.column_warming')" name="keepsCache" :error="errorAt('keepsCache')" @revert="form.keepsCache = DEFAULT_KEEPS_CACHE">
              <ChoiceSelect
                :model-value="form.keepsCache ? 'on' : 'off'"
                :items="switchItems(DEFAULT_KEEPS_CACHE)"
                value-key="value"
                class="w-full sm:w-48"
                :disabled="!editable('keepsCache')"
                :aria-label="$t('agents.label.column_warming')"
                data-agent-keeps-cache
                @update:model-value="(value: string) => form && (form.keepsCache = value === 'on')"
              />
            </LaidField>
            <LaidField v-bind="defaultField('foldRatio')" :label="$t('agents.label.column_threshold')" name="foldRatio" :error="errorAt('foldRatio')" @revert="form.threshold = null">
              <NumberInput
                :model-value="form.threshold ?? undefined"
                :digits="9"
                unit="%"
                :min="1"
                :max="100"
                :step="1"
                :placeholder="thresholdPlaceholder"
                :disabled="!editable('foldRatio')"
                :aria-label="$t('agents.label.column_threshold')"
                data-agent-threshold
                @update:model-value="(value: number | null | undefined) => form && (form.threshold = value ?? null)"
              />
            </LaidField>
          </div>
        </template>

        <template #prompt>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="prompt">
            <template v-if="form !== null && shown !== null">
              <LaidField
                v-model:own="form.own.prompt"
                :label="$t('own_agents.label.agent_prompt')"
                name="prompt"
                :help="$t('own_agents.label.prompt_blank')"
                :error="errorAt('prompt')"
                :switch-label="$t('own_agents.label.set_own')"
                :state="originWords('prompt')"
                :disabled="locked('prompt')"
                :fixed="heldLine('prompt')"
              >
                <RoleFieldControl :text="shown.prompt" :label="$t('own_agents.label.agent_prompt')" :disabled="!editable('prompt') || !form.own.prompt" data-agent-prompt @update:text="(text: string) => form && (form.prompt = text)" />
              </LaidField>
              <LaidField
                v-for="provider in Object.keys(form.providerPrompts)"
                :key="provider"
                v-model:own="form.providerPrompts[provider]!.own"
                :label="providerLabel(provider)"
                name="providerPrompts"
                :help="$t('own_agents.label.provider_blank')"
                :switch-label="$t('own_agents.label.set_own')"
                :state="words(providerOrigin(provider, form, stored!, props.agent.origins))"
                :disabled="locked('providerPrompts')"
                :fixed="heldLine('providerPrompts')"
              >
                <RoleFieldControl
                  :text="shown.providerPrompts[provider]"
                  :rows="2"
                  :label="providerLabel(provider)"
                  :disabled="!editable('providerPrompts') || !form.providerPrompts[provider]!.own"
                  :data-provider-prompt="provider"
                  @update:text="(text: string) => form && (form.providerPrompts[provider]!.text = text)"
                />
              </LaidField>
            </template>
            <UFormField v-if="props.instruction !== null" :label="$t('own_agents.title.instructions')" name="instruction" :help="$t('own_agents.label.instructions_note')">
              <UTextarea
                v-model="text"
                class="w-full"
                :rows="6"
                autoresize
                :maxlength="props.instruction.most || undefined"
                :disabled="busy || !props.instruction.allowed"
                :aria-label="$t('own_agents.title.instructions')"
                data-own-instruction-text
              />
              <p class="mt-1 text-end text-sm text-muted tabular-nums">{{ $t("own_agents.label.characters", { count: text.length, most: props.instruction.most }) }}</p>
            </UFormField>
          </div>
        </template>

        <template #features>
          <div v-if="form !== null && shown !== null" class="flex min-w-0 flex-col gap-4" data-dialog-tab="features">
            <LaidField v-model:own="form.own.bundles" :label="$t('agents.label.column_bundles')" name="bundles" :error="errorAt('bundles')" :switch-label="$t('own_agents.label.set_own')" :state="originWords('bundles')" :disabled="locked('bundles')" :fixed="heldLine('bundles')">
              <RoleFieldControl :chosen="shown.bundles" :items="bundleItems" :label="$t('agents.label.column_bundles')" :disabled="!editable('bundles') || !form.own.bundles" data-agent-bundles @update:chosen="(chosen: string[]) => form && (form.bundles = chosen)" />
            </LaidField>
            <LaidField v-model:own="form.own.skills" :label="$t('agents.label.agent_skills')" name="skills" :error="errorAt('skills')" :switch-label="$t('own_agents.label.set_own')" :state="originWords('skills')" :disabled="locked('skills')" :fixed="heldLine('skills')">
              <RoleFieldControl :chosen="shown.skills" :items="skillItems" :label="$t('agents.label.agent_skills')" :disabled="!editable('skills') || !form.own.skills" data-agent-skills @update:chosen="(chosen: string[]) => form && (form.skills = chosen)" />
            </LaidField>
            <LaidField v-bind="defaultField('mcpOff')" tall :label="$t('own_agents.label.builtin_mcp')" name="mcpOff" :error="errorAt('mcpOff')" @revert="form.mcpOff = []">
              <p v-if="props.builtInMcp === null" class="text-sm text-muted">{{ $t("own_agents.label.mcp_unread") }}</p>
              <RoleFieldControl v-else :chosen="mcpUsed" :items="mcpItems" :label="$t('own_agents.label.builtin_mcp')" :disabled="!editable('mcpOff')" data-agent-mcp @update:chosen="useMcp" />
            </LaidField>
          </div>
        </template>
      </DialogTabs>

      <p v-if="refusal !== null" role="alert" class="break-words text-sm text-error" data-agent-settings-refusal>{{ refusal.text }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton type="submit" :form="formId" :label="$t('common.action.save')" :loading="busy" :disabled="busy || !changed" data-agent-settings-save />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { DEFAULT_KEEPS_CACHE, DEFAULT_SESSIONS, laidChange, laidFormOf, laidShown, providerOrigin, settingLock, settingOrigin } from "~/domain/agent-laid";
import { defaultThreshold, markedDefault, percentOf, providerWord, refusalOf, useProviders } from "~/domain/axes";
import { decidedLine } from "~/domain/chain-decided";
import { roadLine } from "~/domain/own-agents";

import type { BuiltInItem } from "#shared/attachments";
import type { OwnAgentChange, OwnAgentView, OwnAgentsView, OwnOrigin, OwnRoleView } from "#shared/own-agents";
import type { AgentLaidForm, DefaultSetting, LaidSetting, OwnSetting } from "~/domain/agent-laid";

interface Props {
  // The agent as its row names it.
  title: string;
  view: OwnAgentsView;
  role: OwnRoleView;
  agent: OwnAgentView;
  // The built-in MCP sets the agent is handed; null where they could not be read.
  builtInMcp: BuiltInItem[] | null;
  // The reader's own instruction to the agent; null where the instructions could not be read.
  instruction: { held: string | null; allowed: boolean; most: number } | null;
  // The agent's change and the instruction where each moved, written; a refusal it throws is said under the form.
  save: (change: OwnAgentChange, instruction: string | undefined) => Promise<void>;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { default: false });
// A change of the road list, saved already.
const emit = defineEmits<{ roadsChanged: [] }>();

const { t, locale } = useI18n();
const formId = useId();
const { data: providers } = useProviders();

const tab = ref("general");
const form = ref<AgentLaidForm | null>(null);
const switches = reactive({ enabled: true, projectUse: true, peakRest: false });
const text = ref("");
const busy = ref(false);
const refusal = ref<{ field: string | null; text: string } | null>(null);
// A road row of the list open with a change, which saves on its own.
const roadUnsaved = ref(false);

const stored = computed(() => props.agent.settings);
const shown = computed(() => (form.value === null ? null : laidShown(form.value, props.role.preset)));

const tabs = computed(() => [
  { value: "general", label: t("agents.label.agent_tab_general"), fields: ["provider", "model", "followsAsker", "enabled", "projectUse", "peakRest"] },
  ...(stored.value === null ? [] : [{ value: "sessions", label: t("agents.label.column_sessions"), fields: ["sessions", "keepsCache", "foldRatio"] }]),
  { value: "prompt", label: t("agents.label.agent_prompt"), fields: ["prompt", "providerPrompts"] },
  ...(stored.value === null ? [] : [{ value: "features", label: t("agents.label.agent_tab_features"), fields: ["bundles", "skills", "mcpOff"] }])
]);
const refused = computed(() => (typeof refusal.value?.field === "string" ? [refusal.value.field] : []));
const errorAt = (field: string): string | undefined => (refusal.value?.field === field ? refusal.value.text : undefined);

const modelsUrl = (provider: string): string => `/api/account/own-agents/models/${encodeURIComponent(provider)}`;
// Why the road list is held, said under it; the list saves on its own, so the form being busy holds nothing of it.
const roadNote = computed(() => {
  if (props.agent.fixed.includes("roads")) return t("own_agents.label.fixed");

  return props.view.road.allowed ? undefined : t("own_agents.label.road_decided", { decided: decidedLine(t, props.view.road.decided) ?? "" });
});

// A supplied agent switched off is a change the organisation may withhold.
const enabledHeld = computed(() => props.agent.fixed.includes("switch") || (props.agent.supplied !== null && props.agent.enabled && !props.view.add.allowed));

const lockOf = (setting: OwnSetting) => settingLock(setting, props.agent.fixed, { ownRoles: props.view.ownRoles.allowed, extensions: props.view.extensions.allowed, road: props.view.road.allowed });
const locked = (setting: OwnSetting): boolean => busy.value || lockOf(setting) !== null;
const editable = (setting: OwnSetting): boolean => !locked(setting);

// Why a setting is held, said over its control.
function heldLine(setting: OwnSetting): string | undefined {
  const lock = lockOf(setting);

  if (lock === null) return undefined;
  if (lock === "fixed") return t("own_agents.label.fixed");

  const said = { ownRoles: "own_agents.label.prompts_decided", extensions: "attachments.label.withheld", road: "own_agents.label.road_decided" }[lock];

  return t(said, { decided: decidedLine(t, props.view[lock].decided) ?? "" });
}

// What a setting stands as; one at its default says nothing, its value marked as the default instead.
function words(origin: OwnOrigin): string {
  if (origin === "role") return t("own_agents.label.follows_role");
  if (origin === "supplied") return t("own_agents.label.from_organisation");

  return origin === "own" ? t("own_agents.label.changed") : "";
}

function originWords(setting: LaidSetting): string {
  return form.value === null || stored.value === null ? "" : words(settingOrigin(setting, form.value, stored.value, props.agent.origins));
}

// A setting with no role value: what it stands as and the press back to its default, held while it stands there.
function defaultField(setting: DefaultSetting) {
  const origin = form.value === null || stored.value === null ? "default" : settingOrigin(setting, form.value, stored.value, props.agent.origins);

  return { state: words(origin), revertLabel: t("own_agents.action.default_back"), disabled: locked(setting) || origin === "default", fixed: heldLine(setting) };
}

const switchItems = (fallback: boolean) => [
  { value: "on", label: markedDefault(t, t("agents.label.switch_on"), fallback) },
  { value: "off", label: markedDefault(t, t("agents.label.switch_off"), !fallback) }
];
const sessionItems = computed(() => [
  { value: "keep", label: markedDefault(t, t("own_agents.label.sessions_keep"), true) },
  { value: "fresh", label: t("own_agents.label.sessions_fresh") }
]);
const thresholdPlaceholder = computed(() => {
  const fallback = defaultThreshold(providers.value, props.agent.road?.provider ?? null);

  return fallback === null ? undefined : markedDefault(t, String(percentOf(fallback)), true);
});

const providerLabel = (provider: string): string => t("agents.aria.provider_prompt_of", { provider: providerWord(providers.value, provider) });
const bundleItems = computed(() => props.view.bundles.map((bundle) => ({ value: bundle.name, label: bundle.label })));
const skillItems = computed(() => props.view.skills.map((skill) => ({ value: skill, label: skill })));
const mcpItems = computed(() => (props.builtInMcp ?? []).map((item) => ({ value: item.name, label: item.titles[locale.value] ?? item.title ?? item.name, description: item.description ?? undefined })));
const mcpUsed = computed(() => mcpItems.value.map((item) => item.value).filter((name) => !(form.value?.mcpOff.includes(name) ?? false)));

// A name held off that the list no longer offers stays held off.
function useMcp(used: string[]): void {
  if (form.value === null) return;

  const offered = mcpItems.value.map((item) => item.value);

  form.value.mcpOff = [...form.value.mcpOff.filter((name) => !offered.includes(name)), ...offered.filter((name) => !used.includes(name))];
}

// The agent's change the form holds now, empty where nothing moved.
const change = computed<OwnAgentChange>(() => {
  if (form.value === null || stored.value === null) return {};

  const moved = (Object.keys(switches) as (keyof typeof switches)[]).filter((key) => switches[key] !== props.agent[key]);

  return { ...Object.fromEntries(moved.map((key) => [key, switches[key]])), ...laidChange(form.value, stored.value, props.agent.fixed) };
});
const instructionMoved = computed(() => props.instruction !== null && text.value.trim() !== (props.instruction.held ?? "").trim());
const changed = computed(() => Object.keys(change.value).length > 0 || instructionMoved.value);
const dirty = computed(() => changed.value || roadUnsaved.value);

// Filled as the dialog opens alone, so a road saved from it rereads the agent and leaves what was written.
watch(
  open,
  (standing) => {
    if (!standing) return;

    const carrying = props.view.providers.filter((one) => one.lines.length === 0 || one.lines.includes(props.role.line)).map((one) => one.name);

    form.value = stored.value === null ? null : laidFormOf(stored.value, props.role.preset, carrying);
    Object.assign(switches, { enabled: props.agent.enabled, projectUse: props.agent.projectUse, peakRest: props.agent.peakRest });
    text.value = props.instruction?.held ?? "";
    refusal.value = null;
    tab.value = "general";
  },
  { immediate: true }
);

// The instructions are read beside the agents, so theirs may arrive after the dialog opened.
watch(
  () => props.instruction === null,
  (unread) => {
    if (!unread) text.value = props.instruction?.held ?? "";
  }
);

async function save(): Promise<void> {
  if (!changed.value) return;

  busy.value = true;
  refusal.value = null;

  try {
    await props.save(change.value, instructionMoved.value ? text.value.trim() : undefined);
    open.value = false;
  } catch (failure) {
    refusal.value = refusalOf(t, failure);
  } finally {
    busy.value = false;
  }
}
</script>
