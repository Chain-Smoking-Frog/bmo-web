<template>
  <!-- The own-agents section (docs/web.md, 「Settings」, the own-agents section): the agents the reader's organisation
       supplies, each role's seats first with where they came from, and the reader's own changes over them — an agent
       added, a road chosen, a supplied agent switched off — each put back to what was supplied by its way back; then the
       organisation's instructions, read only, and the reader's own. A change a unit above withholds stands disabled
       with who decided it. Each supervisor and each agent opens what it is given of the reader's skills and MCP
       servers through its skills and MCP button. -->
  <div class="flex flex-col gap-6" data-own-agents>
    <ContentSkeleton v-if="view === null && failure === ''" :rows="3" list-class="flex flex-col divide-y divide-default" :label="$t('own_agents.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-1/2" />
        </div>
        <SkeletonBar class="h-8 w-20 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <div v-else-if="view === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" @click="void read()" />
    </div>

    <template v-else>
      <!-- The reader's agents as one table, the supervisors' table above it standing their own supervisors: a row an
           agent, its role and name, where it came from, its road, whether it is on and its presses. -->
      <section class="flex min-w-0 flex-col" :aria-label="$t('own_agents.title.agents')" data-own-agents-list>
        <div class="flex h-12 shrink-0 items-center justify-between gap-2 px-4">
          <h2 class="text-sm font-medium text-highlighted">{{ $t("own_agents.title.agents") }}</h2>
          <!-- The reader's own BMO made again where they hold none and their organisation lets them personalise it. -->
          <UButton
            v-if="ownBmoAddable"
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-material-symbols-add"
            :label="$t('bmo_profile.action.own_bmo_add')"
            :loading="busy === 'own-bmo'"
            :disabled="busy !== ''"
            data-own-bmo-add
            @click="void ownBmo('POST')"
          />
          <UDropdownMenu :items="addItems" :content="{ align: 'end' }" :disabled="!view.add.allowed || addItems.length === 0 || busy !== ''">
            <UButton
              size="sm"
              color="neutral"
              variant="ghost"
              icon="i-material-symbols-add"
              :label="$t('own_agents.action.add')"
              :loading="busy === 'add'"
              :disabled="!view.add.allowed || addItems.length === 0 || busy !== ''"
              data-own-agent-add
            />
          </UDropdownMenu>
        </div>
        <p v-if="addLine !== null" class="px-4 py-2 text-sm text-muted" data-own-add-decided>{{ addLine }}</p>
        <p v-if="roadLocked !== null" class="px-4 py-2 text-sm text-muted" data-own-road-decided>{{ roadLocked }}</p>
        <EmptyState v-if="rows.length === 0" class="px-4 py-3" data-own-agents-empty :text="$t('own_agents.label.no_agents')" />

        <SettingsTable v-else :data="rows" :columns="columns" :row-key="rowKey" data-own-agents-table>
          <template #agent-cell="{ row }">
            <span :class="CELL_TEXT" class="flex-row items-center justify-start gap-2 ps-4" :data-own-agent="row.original.kind === 'agent' ? row.original.agent.name : undefined" :data-own-supervisor="row.original.kind === 'supervisor' ? row.original.supervisor.name : undefined">
              <ProfilePhoto v-if="row.original.kind === 'supervisor'" :face="agentAvatar(avatars, row.original.supervisor.name, row.original.supervisor.label)" :name="row.original.supervisor.label" size="sm" class="shrink-0" data-supervisor-picture />
              <span class="truncate text-sm font-medium" :class="rowOn(row.original) ? 'text-highlighted' : 'text-dimmed'">{{ rowName(row.original) }}</span>
            </span>
          </template>
          <template #role-cell="{ row }">
            <span :class="CELL_TEXT"><span class="truncate text-sm text-toned">{{ row.original.kind === "supervisor" ? $t("agents.label.column_supervisor") : row.original.role.label }}</span></span>
          </template>
          <template #origin-cell="{ row }">
            <span :class="CELL_TEXT"><span class="truncate text-sm text-muted" data-own-agent-origin>{{ row.original.kind === "supervisor" ? callNamesOf(row.original.supervisor) : originLine(row.original.agent) }}</span></span>
          </template>
          <template #road-cell="{ row }">
            <SupervisorRoadCell
              v-if="row.original.kind === 'supervisor'"
              :road="row.original.supervisor.road"
              :name="row.original.supervisor.label"
              :runs-as-owner="row.original.supervisor.runsAsOwner"
              :save="(road) => changeSupervisor(row.original.kind === 'supervisor' ? row.original.supervisor.name : '', { road })"
            />
            <button
              v-else-if="row.original.agent.held"
              type="button"
              :class="CELL_BUTTON"
              :disabled="busy !== '' || !view.road.allowed || fixed(row.original.agent)"
              :aria-label="$t('own_agents.aria.road', { name: row.original.agent.name })"
              data-own-agent-road-change
              @click="openRoad(row.original)"
            >
              <span class="truncate text-sm text-default" data-own-agent-road>{{ roadLine(row.original.agent.road, view.providers, $t("agents.label.agent_follows")) }}</span>
            </button>
            <span v-else :class="CELL_TEXT"><span class="truncate text-sm text-muted" data-own-agent-road>{{ roadLine(row.original.agent.road, view.providers, $t("agents.label.agent_follows")) }}</span></span>
          </template>
          <template #enabled-cell="{ row }">
            <span :class="CELL_TEXT">
              <USwitch
                v-if="row.original.kind === 'agent' && row.original.agent.held"
                :model-value="row.original.agent.enabled"
                :aria-label="$t('own_agents.aria.switch', { name: row.original.agent.name })"
                :loading="busy === row.original.agent.name"
                :disabled="busy !== '' || fixed(row.original.agent) || (row.original.agent.supplied !== null && row.original.agent.enabled && !view.add.allowed)"
                data-own-agent-switch
                @update:model-value="(on: boolean) => row.original.kind === 'agent' && void change(row.original.agent, { enabled: on })"
              />
            </span>
          </template>
          <!-- Whether the reader's own BMO keeps its persona, a cell of its own row (docs/web.md, the own agents section). -->
          <template #persona-cell="{ row }">
            <span :class="CELL_TEXT">
              <PersonaChoiceRow v-if="row.original.kind === 'supervisor' && row.original.supervisor.name === ownBmoName" cell />
              <span v-else class="text-sm text-muted">—</span>
            </span>
          </template>
          <!-- The reader's own instruction to this agent, its words shown and changed in its own form. -->
          <template #instruction-cell="{ row }">
            <button
              type="button"
              :class="CELL_BUTTON"
              :disabled="instructions === null || !instructions.allowed.allowed || savingInstructions"
              :aria-label="$t('own_agents.aria.instruction', { name: rowName(row.original) })"
              :data-own-instruction="rowAgentName(row.original)"
              @click="openInstruction(rowAgentName(row.original))"
            >
              <span class="truncate text-sm" :class="instructionOf(row.original) === null ? 'text-muted' : 'text-default'">{{ instructionOf(row.original) ?? $t("org_agents.label.instructions_none") }}</span>
            </button>
          </template>
          <template #actions-cell="{ row }">
            <span :class="CELL_TEXT" class="flex-row items-center justify-end gap-1 pe-2">
              <template v-if="row.original.kind === 'supervisor'">
                <UDropdownMenu :items="supervisorItems(row.original.supervisor)" :content="{ align: 'end' }">
                  <UButton color="neutral" variant="ghost" size="sm" icon="i-material-symbols-more-vert" :aria-label="$t('common.aria.menu_of', { name: row.original.supervisor.label })" data-own-supervisor-menu />
                </UDropdownMenu>
              </template>
              <template v-else>
                <UButton
                  v-if="row.original.agent.held && holderOf('agent', row.original.agent.name) !== null"
                  size="sm"
                  color="neutral"
                  variant="ghost"
                  :label="$t('attachments.action.open')"
                  :aria-label="$t('attachments.aria.open', { name: row.original.agent.name })"
                  :disabled="busy !== ''"
                  data-own-attachments
                  @click="row.original.kind === 'agent' && openAttachments('agent', row.original.agent.name, `${row.original.role.label} · ${row.original.agent.name}`)"
                />
                <IconButton
                  v-if="row.original.agent.supplied !== null && row.original.agent.changed"
                  size="sm"
                  icon="i-material-symbols-restart-alt"
                  :label="$t('own_agents.action.back')"
                  :disabled="busy !== ''"
                  data-own-agent-back
                  @click="row.original.kind === 'agent' && void back(row.original.agent)"
                />
                <IconButton
                  v-if="row.original.agent.supplied === null"
                  size="sm"
                  color="error"
                  icon="i-material-symbols-delete-outline"
                  :label="$t('own_agents.aria.remove', { name: row.original.agent.name })"
                  :disabled="busy !== '' || row.original.agent.carries"
                  data-own-agent-remove
                  @click="row.original.kind === 'agent' && void remove(row.original.agent)"
                />
              </template>
            </span>
          </template>
        </SettingsTable>

        <p v-for="role in offRoles" :key="`off:${role.role}`" class="px-4 py-2 text-sm text-muted" :data-own-role-off="role.role">{{ role.label }} · {{ offLine(role) }}</p>
        <p v-if="actionFailure !== ''" role="alert" class="break-words px-4 py-2 text-sm text-error" data-own-agents-failure>{{ actionFailure }}</p>
      </section>

      <SettingsGroup :title="$t('own_agents.title.organisation_instructions')" data-own-org-instructions>
        <p v-if="instructions === null && instructionsFailure !== ''" role="alert" class="py-3 text-sm text-error">{{ instructionsFailure }}</p>
        <ContentSkeleton v-else-if="instructions === null" :rows="1" list-class="flex flex-col" :label="$t('own_agents.status.loading')">
          <div class="flex items-center py-3"><SkeletonLine width="w-1/2" /></div>
        </ContentSkeleton>
        <EmptyState v-else-if="instructions.organisation.length === 0" :text="$t('own_agents.label.organisation_none')" />
        <template v-else>
          <SettingsRow v-for="(one, index) in instructions.organisation" :key="index" :label="decidedLine(t, one.by) ?? $t('org_agents.label.decided_unit')">
            <template #description>
              <span class="line-clamp-4 whitespace-pre-wrap text-sm text-default wrap-anywhere">{{ one.text }}</span>
            </template>
          </SettingsRow>
          <p class="py-2 text-sm text-muted">{{ $t("own_agents.label.organisation_first") }}</p>
        </template>
      </SettingsGroup>

      <SettingsGroup v-if="instructions !== null" :title="$t('own_agents.title.instructions')" data-own-instructions>
        <p v-if="instructionsDecided !== null" class="py-2 text-sm text-muted" data-own-instructions-decided>{{ instructionsDecided }}</p>
        <SettingsRow :label="$t('own_agents.label.all_agents')" data-own-instruction="all">
          <template #description>
            <span class="line-clamp-3 whitespace-pre-wrap text-sm wrap-anywhere" :class="instructions.all === null ? 'text-muted' : 'text-default'">{{ instructions.all ?? $t("org_agents.label.instructions_none") }}</span>
          </template>
          <UButton color="neutral" variant="outline" :label="$t('account.action.change')" :disabled="!instructions.allowed.allowed || savingInstructions" data-own-instruction-change @click="openInstruction(null)" />
        </SettingsRow>
      </SettingsGroup>

      <SupervisorSettingsDialog v-if="settingsOf !== ''" v-model:open="settingsOpen" :name="settingsOf" :reread="async () => void (await rereadSupervisors())" />
      <AgentSessionDialog v-model:open="sessionOpen" :ask="sessionAsk" />

      <AttachmentsDialog
        v-if="attachingHolder !== null && attachments !== null"
        v-model:open="attaching"
        :holder="attachingHolder"
        :label="attachingLabel"
        :items="{ skills: attachments.skills, mcp: attachments.mcp }"
        @saved="saveHolder"
      />

      <RoadDialog
        v-if="roadFor !== null"
        v-model:open="roadOpen"
        :title="`${roadFor.role.label} · ${roadFor.agent.name}`"
        :providers="view.providers"
        :line="roadFor.role.line"
        :road="roadFor.agent.road"
        :none-label="$t('agents.label.agent_follows')"
        :models-url="(provider: string) => `/api/account/own-agents/models/${encodeURIComponent(provider)}`"
        :save="saveRoad"
      />

      <!-- One instruction, typed as one text; an empty text leaves none. -->
      <SettingsDialog v-model:open="editing" :title="editingTitle" :description="$t('own_agents.label.instructions_note')" :dirty="draftChanged">
        <form id="own-instruction-form" class="flex flex-col gap-2" @submit.prevent="void saveInstruction()">
          <UTextarea v-model="draft" class="w-full" :rows="8" autoresize :maxlength="instructions?.mostCharacters || undefined" :aria-label="editingTitle" data-own-instruction-text />
          <p class="text-end text-xs text-muted tabular-nums">{{ $t("own_agents.label.characters", { count: draft.length, most: instructions?.mostCharacters ?? 0 }) }}</p>
          <p v-if="dialogFailure !== ''" role="alert" class="break-words text-sm text-error">{{ dialogFailure }}</p>
        </form>
        <template #footer="{ close: shut }">
          <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="savingInstructions" @click="shut()" />
          <UButton type="submit" form="own-instruction-form" :label="$t('common.action.save')" :loading="savingInstructions" :disabled="savingInstructions || !draftChanged" data-own-instruction-save />
        </template>
      </SettingsDialog>
    </template>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { decidedLine } from "~/domain/chain-decided";
import { useConfirm } from "~/domain/confirm";
import { agentSessionItems } from "~/domain/agent-session";
import { useAdministrator, useSignedUser } from "~/domain/access";
import { useAvatars } from "~/domain/avatars";
import { refusalOf } from "~/domain/axes";
import { roadLine } from "~/domain/own-agents";
import { agentAvatar } from "~/domain/room";
import { useSectionAccess } from "~/domain/section-access";
import { CELL_BUTTON, CELL_TEXT } from "~/domain/settings-cells";
import { mayRead } from "#shared/sections";

import type { DropdownMenuItem } from "@nuxt/ui";
import type { AttachmentHolder, Attachments } from "#shared/attachments";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { AgentSessionAsk } from "~/domain/agent-session";
import type { RoadView, SupervisorView } from "#shared/axes";
import type { OwnBmoView } from "#shared/bmo-profile";
import type { InstructedAgent, OwnAgentView, OwnAgentsView, OwnInstructionsView, OwnRoad, OwnRoleView } from "#shared/own-agents";

const { t } = useI18n();
const confirm = useConfirm();

const view = ref<OwnAgentsView | null>(null);
const failure = ref("");
const actionFailure = ref("");
const busy = ref("");
const instructions = ref<OwnInstructionsView | null>(null);
const instructionsFailure = ref("");

async function read(): Promise<void> {
  failure.value = "";
  try {
    view.value = await $fetch<OwnAgentsView>("/api/account/own-agents");
  } catch (error) {
    view.value = null;
    failure.value = failureText(error, t("own_agents.error.read_failed"));
  }
}

async function readInstructions(): Promise<void> {
  instructionsFailure.value = "";
  try {
    instructions.value = await $fetch<OwnInstructionsView>("/api/account/own-instructions");
  } catch (error) {
    instructions.value = null;
    instructionsFailure.value = failureText(error, t("own_agents.error.read_failed"));
  }
}

// Every agent of the reader's, role by role, the seats supplied before their own.
type AgentRow = { kind: "agent"; role: OwnRoleView; agent: OwnAgentView };
type SupervisorRow = { kind: "supervisor"; supervisor: SupervisorView };
type Row = SupervisorRow | AgentRow;

// The reader's own supervisors, read from the supervisors' list as filed under their account, then their agents role
// by role, in one table (docs/web.md, the own agents section).
const signedId = useSignedUser();
const { data: listed, refresh: rereadSupervisors } = useFetch<SupervisorView[]>("/api/supervisors", { key: "own-person-supervisors", lazy: true, server: false, default: () => [] });
const ownSupervisors = computed(() =>
  (listed.value ?? []).filter((one) => signedId.value !== null && one.ownerAccount !== null && String(one.ownerAccount) === String(signedId.value))
);
const avatars = useAvatars();
// The reader's own BMO, `u<user>`, whose persona their own word sets.
const ownBmoName = computed(() => (signedId.value === null ? "" : `u${signedId.value}`));
const agentRows = computed<AgentRow[]>(() => (view.value?.roles ?? []).flatMap((role) => role.agents.map((agent) => ({ kind: "agent" as const, role, agent }))));
const rows = computed<Row[]>(() => [...ownSupervisors.value.map((supervisor) => ({ kind: "supervisor" as const, supervisor })), ...agentRows.value]);
const columns = computed<SettingsColumn<Row>[]>(() => [
  { id: "agent", header: t("agents.label.column_agent") },
  { id: "role", header: t("agents.label.column_role") },
  { id: "origin", header: t("own_agents.label.column_origin") },
  { id: "road", header: t("agents.label.column_road"), ceiling: 320 },
  { id: "enabled", header: t("agents.label.column_enabled") },
  { id: "persona", header: t("org_agents.label.persona_use") },
  { id: "instruction", header: t("own_agents.title.instructions"), ceiling: 320 },
  { id: "actions", header: "" }
]);

function rowKey(row: Row): string {
  return row.kind === "supervisor" ? `supervisor:${row.supervisor.name}` : row.agent.name;
}

function rowAgentName(row: Row): string {
  return row.kind === "supervisor" ? row.supervisor.name : row.agent.name;
}

function rowName(row: Row): string {
  return row.kind === "supervisor" ? row.supervisor.label : row.agent.name;
}

function rowOn(row: Row): boolean {
  return row.kind === "supervisor" || row.agent.enabled;
}

function instructionOf(row: Row): string | null {
  return instructions.value?.agents[rowAgentName(row)] ?? null;
}

function callNamesOf(supervisor: SupervisorView): string {
  return (supervisor.aliases ?? "")
    .split(/[,\n]/)
    .map((name) => name.trim())
    .filter((name) => name !== "")
    .join(", ");
}

// A supervisor's road saved whole; the refusal with the field it names.
async function changeSupervisor(name: string, body: { road: RoadView }): Promise<{ field: string | null; text: string } | null> {
  try {
    await $fetch<SupervisorView>(`/api/supervisors/${encodeURIComponent(name)}`, { method: "PATCH", body });
    await rereadSupervisors();

    return null;
  } catch (failure) {
    return refusalOf(t, failure);
  }
}

// A supervisor's row menu: its own screen for a reader who reads the supervisors, its settings, what it is given of the
// reader's skills and MCP servers, and its session's acts.
const administrator = useAdministrator();
const sectionAccess = useSectionAccess();
const readsSupervisors = computed(() => administrator.value || mayRead(sectionAccess.value, "supervisors"));
const settingsOf = ref("");
const settingsOpen = ref(false);
const sessionAsk = ref<AgentSessionAsk | null>(null);
const sessionOpen = ref(false);

function supervisorItems(supervisor: SupervisorView): DropdownMenuItem[] {
  return [
    ...(readsSupervisors.value ? [{ label: t("common.action.open"), icon: "i-material-symbols-open-in-new", to: `/agents/${encodeURIComponent(supervisor.name)}` }] : []),
    {
      label: t("agents.action.settings"),
      icon: "i-material-symbols-settings-outline",
      onSelect: () => {
        settingsOf.value = supervisor.name;
        settingsOpen.value = true;
      }
    },
    ...(holderOf("supervisor", supervisor.name) === null
      ? []
      : [{ label: t("attachments.action.open"), icon: "i-material-symbols-extension-outline", onSelect: () => openAttachments("supervisor", supervisor.name, supervisor.label) }]),
    ...agentSessionItems(t, [supervisor.name], null, (ask) => {
      sessionAsk.value = ask;
      sessionOpen.value = true;
    }),
    // The reader's own BMO taken away, where their organisation lets them personalise it.
    ...(supervisor.name === ownBmoName.value && ownBmoView.value?.personalize === true
      ? [{ label: t("bmo_profile.action.own_bmo_remove"), icon: "i-material-symbols-delete-outline", color: "error" as const, onSelect: () => void removeOwnBmo() }]
      : [])
  ];
}

// The reader's own BMO's standing: whether their organisation lets them personalise it, and whether they hold one.
const { data: ownBmoView, refresh: rereadOwnBmo } = useFetch<OwnBmoView>("/api/account/agent", { key: "own-bmo-view", lazy: true, server: false });
const ownBmoAddable = computed(() => ownBmoView.value?.personalize === true && !ownSupervisors.value.some((one) => one.name === ownBmoName.value));

async function ownBmo(method: "POST" | "DELETE"): Promise<void> {
  await act("own-bmo", () => $fetch("/api/account/own-bmo", { method }));
  await Promise.all([rereadSupervisors(), rereadOwnBmo()]);
}

async function removeOwnBmo(): Promise<void> {
  if (!(await confirm({ title: t("bmo_profile.action.own_bmo_remove"), item: ownBmoName.value, effect: t("own_agents.message.remove_effect"), confirm: t("common.action.delete") }))) return;

  await ownBmo("DELETE");
}
const offRoles = computed(() => (view.value?.roles ?? []).filter((role) => role.off));

// The roles an agent may be added to: on, and holding fewer than the most of one role.
const addItems = computed<DropdownMenuItem[]>(() =>
  (view.value?.roles ?? [])
    .filter((role) => !role.off && role.agents.filter((agent) => agent.held).length < role.most)
    .map((role) => ({ label: role.label, onSelect: () => void add(role) }))
);

const addLine = computed(() => (view.value === null || view.value.add.allowed ? null : t("own_agents.label.add_decided", { decided: decidedLine(t, view.value.add.decided) ?? "" })));
const roadLocked = computed(() => (view.value === null || view.value.road.allowed ? null : t("own_agents.label.road_decided", { decided: decidedLine(t, view.value.road.decided) ?? "" })));
const instructionsDecided = computed(() =>
  instructions.value === null || instructions.value.allowed.allowed ? null : t("own_agents.label.instructions_decided", { decided: decidedLine(t, instructions.value.allowed.decided) ?? "" })
);

// Where an agent came from, and whether the reader's own change stands over it.
// Whether the agent was given of a declaration its organisation fixed, which leaves the reader no change of it.
function fixed(agent: OwnAgentView): boolean {
  return agent.supplied?.fixed === true;
}

function originLine(agent: OwnAgentView): string {
  if (fixed(agent) && agent.held && !agent.changed) return `${suppliedLine(agent)} · ${t("own_agents.label.fixed")}`;

  if (agent.supplied === null) return agent.enabled ? t("own_agents.label.own") : `${t("own_agents.label.own")} · ${t("org_agents.label.state_off")}`;
  if (!agent.held) return t("own_agents.label.gone");
  if (agent.changed) return agent.enabled ? t("own_agents.label.changed") : `${t("own_agents.label.changed")} · ${t("org_agents.label.state_off")}`;

  return suppliedLine(agent);
}

// Who supplied a seat: the platform, or a unit by its name.
function suppliedLine(agent: OwnAgentView): string {
  const by = agent.supplied?.by ?? null;

  return by === null || by.by === "platform" ? t("own_agents.label.from_platform") : by.name === null ? t("own_agents.label.from_unit_unnamed") : t("own_agents.label.from_unit", { name: by.name });
}

function offLine(role: OwnRoleView): string {
  return `${t("own_agents.label.role_off")} · ${decidedLine(t, role.offBy) ?? t("org_agents.label.decided_unit")}`;
}

function namedLabel(one: InstructedAgent): string {
  if (one.kind === "supervisor") return one.label ?? one.name;

  const role = view.value?.roles.find((held) => held.role === one.role);

  return role === undefined ? one.name : `${role.label} · ${one.name}`;
}

// One act on an agent, the list read again after it; a refusal is said under the list.
async function act(key: string, call: () => Promise<unknown>): Promise<void> {
  busy.value = key;
  actionFailure.value = "";

  let refused = "";

  try {
    await call();
  } catch (error) {
    refused = failureText(error, t("own_agents.error.failed"));
  } finally {
    busy.value = "";
  }

  await Promise.all([read(), readInstructions()]);
  actionFailure.value = refused;
}

async function add(role: OwnRoleView): Promise<void> {
  await act("add", () => $fetch<{ ok: true }>("/api/account/own-agents", { method: "POST", body: { role: role.role } }));
}

async function change(agent: OwnAgentView, body: { enabled?: boolean; road?: OwnRoad | null }): Promise<void> {
  await act(agent.name, () => $fetch<{ ok: true }>(`/api/account/own-agents/${encodeURIComponent(agent.name)}`, { method: "PATCH", body }));
}

async function back(agent: OwnAgentView): Promise<void> {
  await act(agent.name, () => $fetch<{ ok: true }>(`/api/account/own-agents/${encodeURIComponent(agent.name)}/back`, { method: "POST" }));
}

async function remove(agent: OwnAgentView): Promise<void> {
  if (!(await confirm({ title: t("own_agents.message.remove"), item: agent.name, effect: t("own_agents.message.remove_effect"), confirm: t("common.action.delete") }))) return;

  await act(agent.name, () => $fetch<{ ok: true }>(`/api/account/own-agents/${encodeURIComponent(agent.name)}`, { method: "DELETE" }));
}

// --- What each agent is given of the reader's skills and MCP servers ---

// Read as the section opens; where it cannot be read, no agent offers its skills and MCP button.
const attachments = ref<Attachments | null>(null);
const attaching = ref(false);
const attachingAt = ref<{ kind: AttachmentHolder["kind"]; name: string } | null>(null);
const attachingLabel = ref("");

async function readAttachments(): Promise<void> {
  attachments.value = await $fetch<Attachments>("/api/account/attachments").catch(() => null);
}

function holderOf(kind: AttachmentHolder["kind"], name: string): AttachmentHolder | null {
  return attachments.value?.holders.find((holder) => holder.kind === kind && holder.name === name) ?? null;
}

const attachingHolder = computed(() => (attachingAt.value === null ? null : holderOf(attachingAt.value.kind, attachingAt.value.name)));

function openAttachments(kind: AttachmentHolder["kind"], name: string, label: string): void {
  attachingAt.value = { kind, name };
  attachingLabel.value = label;
  attaching.value = true;
}

// The agent as the agency answered it, in its place.
function saveHolder(saved: AttachmentHolder): void {
  const held = attachments.value;

  if (held === null) return;

  attachments.value = { ...held, holders: held.holders.map((holder) => (holder.kind === saved.kind && holder.name === saved.name ? saved : holder)) };
}

// --- One agent's road ---

const roadFor = ref<{ role: OwnRoleView; agent: OwnAgentView } | null>(null);
const roadOpen = ref(false);

function openRoad(row: { role: OwnRoleView; agent: OwnAgentView }): void {
  roadFor.value = row;
  roadOpen.value = true;
}

// The road written; a refusal stays in the form.
async function saveRoad(road: OwnRoad | null): Promise<void> {
  const target = roadFor.value;

  if (target === null) return;

  await $fetch<{ ok: true }>(`/api/account/own-agents/${encodeURIComponent(target.agent.name)}`, { method: "PATCH", body: { road } });
  await read();
}

// --- The reader's own instructions ---

const editing = ref(false);
// The agent whose instruction is edited, null for every agent's.
const editingAgent = ref<string | null>(null);
const draft = ref("");
const dialogFailure = ref("");
const savingInstructions = ref(false);

const editingTitle = computed(() => {
  if (editingAgent.value === null) return t("own_agents.label.all_agents");

  const named = instructions.value?.named.find((one) => one.name === editingAgent.value);

  return named === undefined ? editingAgent.value : namedLabel(named);
});
const heldText = computed(() => (editingAgent.value === null ? (instructions.value?.all ?? "") : (instructions.value?.agents[editingAgent.value] ?? "")));
const draftChanged = computed(() => draft.value.trim() !== heldText.value.trim());

function openInstruction(agent: string | null): void {
  editingAgent.value = agent;
  draft.value = agent === null ? (instructions.value?.all ?? "") : (instructions.value?.agents[agent] ?? "");
  dialogFailure.value = "";
  editing.value = true;
}

// The instructions written whole, the one edited replaced.
async function saveInstruction(): Promise<void> {
  const held = instructions.value;

  if (held === null) return;

  const text = draft.value.trim();
  const agents = { ...held.agents };
  let all = held.all;

  if (editingAgent.value === null) {
    all = text === "" ? null : text;
  } else if (text === "") {
    delete agents[editingAgent.value];
  } else {
    agents[editingAgent.value] = text;
  }

  savingInstructions.value = true;
  dialogFailure.value = "";
  try {
    instructions.value = await $fetch<OwnInstructionsView>("/api/account/own-instructions", { method: "PUT", body: { all, agents } });
    editing.value = false;
  } catch (error) {
    dialogFailure.value = failureText(error, t("own_agents.error.failed"));
  } finally {
    savingInstructions.value = false;
  }
}

onMounted(() => void Promise.all([read(), readInstructions(), readAttachments()]));
</script>
