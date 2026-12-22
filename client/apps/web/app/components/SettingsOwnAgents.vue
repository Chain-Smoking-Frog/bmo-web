<template>
  <!-- The own-agents section (docs/web.md, 「Settings」, the own-agents section): the agents the reader's organisation
       supplies, each role's seats first with where they came from, and the reader's own changes over them — an agent
       added, a road chosen, a supplied agent switched off — each put back to what was supplied by its way back; then the
       organisation's instructions, read only, and the reader's own. Every value of a row is a cell that shows it, what
       the agent is doing now among them, whose press opens its log; the
       row's settings button opens its settings — a supervisor's own dialog, an agent's road, switch and instruction in
       one form — where they are changed. A change a unit above withholds stands disabled with who decided it. Each
       supervisor and each agent opens what it is given of the reader's skills and MCP servers through its skills and
       MCP button. -->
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
          <!-- One add, opening the window where what the agent stands as is chosen with its name, skills and MCP
               servers: the reader's own BMO made again where they hold none and their organisation lets them
               personalise it, a supervisor under any name filed under the administrator's own account (the
               administrator's act alone), or an agent of a role with a seat left. -->
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-material-symbols-add"
            :label="$t('own_agents.action.add')"
            :disabled="!addable || busy !== ''"
            data-own-agent-add
            @click="adding = true"
          />
        </div>
        <p v-if="addLine !== null" class="px-4 py-2 text-sm text-muted" data-own-add-decided>{{ addLine }}</p>
        <p v-if="roadLocked !== null" class="px-4 py-2 text-sm text-muted" data-own-road-decided>{{ roadLocked }}</p>
        <EmptyState v-if="rows.length === 0" class="px-4 py-3" data-own-agents-empty :text="$t('own_agents.label.no_agents')" />

        <SettingsTable v-else :data="rows" :columns="columns" :row-key="rowKey" fit data-own-agents-table>
          <template #agent-cell="{ row }">
            <span :class="CELL_TEXT" class="flex-row items-center justify-start gap-2 ps-4" :data-own-agent="row.original.kind === 'agent' ? row.original.agent.name : undefined" :data-own-supervisor="row.original.kind === 'supervisor' ? row.original.supervisor.name : undefined">
              <ProfilePhoto v-if="row.original.kind === 'supervisor'" :face="agentAvatar(avatars, row.original.supervisor.name, row.original.supervisor.label)" :name="row.original.supervisor.label" size="sm" class="shrink-0" data-supervisor-picture />
              <span class="truncate text-sm font-medium" :class="rowOn(row.original) ? 'text-highlighted' : 'text-dimmed'">{{ rowName(row.original) }}</span>
            </span>
          </template>
          <template #role-cell="{ row }">
            <span :class="CELL_TEXT"><span class="truncate text-sm text-toned">{{ row.original.kind === "supervisor" ? $t("agents.label.column_supervisor") : row.original.role.label }}</span></span>
          </template>
          <!-- What the agent is doing now; a press opens its log. -->
          <template #state-cell="{ row }">
            <AgentStateCell :doings="doings.doingsOf(rowAgentName(row.original))" :known="doings.known.value" :now="doings.now.value * 1000" :rest="doings.restOf(rowAgentName(row.original))" :workable="row.original.kind === 'agent' && doings.peakResting(row.original.agent.name)" :working="busy === rowAgentName(row.original)" @work="row.original.kind === 'agent' && void workNow(row.original.agent)" @open="(at: number) => doings.openLog(rowAgentName(row.original), at)" />
          </template>
          <template #origin-cell="{ row }">
            <span :class="CELL_TEXT"><span class="truncate text-sm text-muted" data-own-agent-origin>{{ row.original.kind === "supervisor" ? callNamesOf(row.original.supervisor) : originLine(row.original.agent) }}</span></span>
          </template>
          <template #road-cell="{ row }">
            <span v-if="row.original.kind === 'supervisor'" :class="CELL_TEXT" class="w-full">
              <span class="truncate text-sm" :class="row.original.supervisor.road === null ? 'text-muted' : 'text-default'" data-own-supervisor-road>{{ (row.original.supervisor.road === null ? null : roadText(providers, row.original.supervisor.road)) ?? "—" }}</span>
            </span>
            <span v-else :class="CELL_TEXT" class="w-full">
              <span class="truncate text-sm" :class="row.original.agent.held ? 'text-default' : 'text-muted'" data-own-agent-road>{{ roadLine(row.original.agent.road, view.providers, $t("agents.label.agent_follows")) }}</span>
            </span>
          </template>
          <template #enabled-cell="{ row }">
            <span :class="CELL_TEXT">
              <span v-if="row.original.kind === 'agent' && row.original.agent.held" class="whitespace-nowrap text-sm" :class="row.original.agent.enabled ? 'text-highlighted' : 'text-muted'" data-own-agent-enabled>{{ row.original.agent.enabled ? $t("agents.label.switch_on") : $t("agents.label.switch_off") }}</span>
            </span>
          </template>
          <!-- Whether the reader's own BMO keeps its persona, as a word with where it comes from (docs/web.md, the own agents
               section). -->
          <template #persona-cell="{ row }">
            <span :class="CELL_TEXT">
              <PersonaChoiceRow v-if="row.original.kind === 'supervisor' && row.original.supervisor.name === ownBmoName" cell />
              <span v-else class="text-sm text-muted">—</span>
            </span>
          </template>
          <!-- The reader's own instruction to this agent. -->
          <template #instruction-cell="{ row }">
            <span :class="CELL_TEXT" class="w-full" :data-own-instruction="rowAgentName(row.original)">
              <span class="truncate text-sm" :class="instructionOf(row.original) === null ? 'text-muted' : 'text-default'">{{ instructionOf(row.original) ?? $t("org_agents.label.instructions_none") }}</span>
            </span>
          </template>
          <!-- The row's settings button first, then its own presses. -->
          <template #actions-cell="{ row }">
            <span :class="CELL_TEXT" class="flex-row items-center justify-end gap-1 pe-2">
              <IconButton size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: rowName(row.original) })" :disabled="busy !== ''" data-row-settings @click="openSettings(row.original)" />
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
                  :aria-label="$t('attachments.aria.open', { name: ownAgentText(row.original.agent.name) })"
                  :disabled="busy !== ''"
                  data-own-attachments
                  @click="row.original.kind === 'agent' && openAttachments('agent', row.original.agent.name, ownAgentText(row.original.agent.name))"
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
                  :label="$t('own_agents.aria.remove', { name: ownAgentText(row.original.agent.name) })"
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

      <SupervisorSettingsDialog v-if="settingsOf !== ''" v-model:open="settingsOpen" :name="settingsOf" :own-refused="ownInstruction?.refused === true" :reread="async () => void (await rereadSupervisors())">
        <template #own>
          <OwnInstructionField
            v-if="instructions !== null"
            ref="ownInstruction"
            :held="instructions.agents[settingsOf] ?? null"
            :allowed="instructions.allowed.allowed"
            :most="instructions.mostCharacters"
            :save="(words: string) => writeInstruction(settingsOf, words)"
          />
        </template>
      </SupervisorSettingsDialog>
      <AgentSessionDialog v-model:open="sessionOpen" :ask="sessionAsk" />
      <AgentLogDialog v-if="doings.log.value !== null" v-model:open="doings.logOpen.value" :name="doings.log.value.name" :place="doings.log.value.place" :run="doings.log.value.run" :rooms="doings.rooms.value ?? []" />

      <AgentAddDialog
        v-model:open="adding"
        :roles="addRoles"
        :own-bmo="ownBmoAddable"
        :own-bmo-name="ownBmoName"
        :call-names="ownBmoView?.own.callNames ?? []"
        :supervisor="administrator"
        :seed="addSeed"
        :attachments="attachments"
        @added="void readAdded()"
      />

      <AttachmentsDialog
        v-if="attachingHolder !== null && attachments !== null"
        v-model:open="attaching"
        :holder="attachingHolder"
        :label="attachingLabel"
        :items="{ skills: attachments.skills, mcp: attachments.mcp }"
        :may="attachments.may"
        @saved="saveHolder"
        @installed="void rereadAttachments()"
      />

      <RoadDialog
        v-if="rowFor !== null"
        v-model:open="rowOpen"
        :title="ownAgentText(rowFor.agent.name)"
        :providers="view.providers"
        :line="rowFor.role.line"
        :road="rowFor.agent.road"
        :none-label="$t('agents.label.agent_follows')"
        :models-url="(provider: string) => `/api/account/own-agents/models/${encodeURIComponent(provider)}`"
        :road-disabled="!rowFor.agent.held || !view.road.allowed || holds(rowFor.agent, 'roads')"
        :road-note="rowFor.agent.held ? roadLocked : null"
        :road-list="rowFor.agent.held ? { url: `/api/role-agents/${encodeURIComponent(rowFor.agent.name)}/roads`, roads: rowFor.agent.roads } : null"
        :switches="rowSwitches(rowFor.agent)"
        :instruction="instructions === null ? null : { held: instructions.agents[rowFor.agent.name] ?? null, allowed: instructions.allowed.allowed, most: instructions.mostCharacters }"
        :save="saveRow"
        @roads-changed="void read()"
      />

      <!-- Every agent's instruction, typed as one text; an empty text leaves none. -->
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
import { useAgentDoings } from "~/domain/agent-doings";
import { agentSessionItems } from "~/domain/agent-session";
import { STATE_CEILING } from "~/domain/agent-state";
import { useAdministrator, useSignedUser } from "~/domain/access";
import { catalogueLabel } from "~/domain/agents";
import { useAgentCatalogue } from "~/domain/catalogue";
import { useAvatars } from "~/domain/avatars";
import { roadText, useProviders } from "~/domain/axes";
import { roadLine } from "~/domain/own-agents";
import { agentAvatar } from "~/domain/room";
import { useSectionAccess } from "~/domain/section-access";
import { CELL_TEXT } from "~/domain/settings-cells";
import { mayRead } from "#shared/sections";
import { DECLARATION_GROUPS } from "#shared/organisation-supply";

import type { DropdownMenuItem } from "@nuxt/ui";
import type { AttachmentHolder, Attachments } from "#shared/attachments";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { AgentSessionAsk } from "~/domain/agent-session";
import type { SupervisorView } from "#shared/axes";
import type { OwnBmoView } from "#shared/bmo-profile";
import type { InstructedAgent, OwnAgentView, OwnAgentsView, OwnInstructionsView, OwnRoad, OwnRoleView } from "#shared/own-agents";
import type { RowChanges, RowSwitch } from "~/domain/own-agents";
import type { DeclarationGroup } from "#shared/organisation-supply";

const { t } = useI18n();

// The catalogue the agents' names are read from, read once for every screen.
useAgentCatalogue();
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
// What each of the reader's agents is doing now, and the log its state cell opens.
const doings = useAgentDoings();
// The providers' words a supervisor's road is written in.
const { data: providers } = useProviders();
// The reader's own BMO, `u<user>`, whose persona their own word sets.
const ownBmoName = computed(() => (signedId.value === null ? "" : `u${signedId.value}`));
const agentRows = computed<AgentRow[]>(() => (view.value?.roles ?? []).flatMap((role) => role.agents.map((agent) => ({ kind: "agent" as const, role, agent }))));
const rows = computed<Row[]>(() => [...ownSupervisors.value.map((supervisor) => ({ kind: "supervisor" as const, supervisor })), ...agentRows.value]);
const columns = computed<SettingsColumn<Row>[]>(() => [
  { id: "agent", header: t("agents.label.column_agent") },
  { id: "role", header: t("agents.label.column_role"), fold: 6 },
  { id: "state", header: t("agents.label.column_state"), ceiling: STATE_CEILING },
  { id: "origin", header: t("own_agents.label.column_origin"), fold: 4 },
  { id: "road", header: t("agents.label.column_road"), ceiling: 320, fold: 5 },
  { id: "enabled", header: t("agents.label.column_enabled"), fold: 3 },
  { id: "persona", header: t("org_agents.label.persona_use"), fold: 2 },
  { id: "instruction", header: t("own_agents.title.instructions"), ceiling: 320, fold: 1 },
  { id: "actions", header: "" }
]);

function rowKey(row: Row): string {
  return row.kind === "supervisor" ? `supervisor:${row.supervisor.name}` : row.agent.name;
}

function rowAgentName(row: Row): string {
  return row.kind === "supervisor" ? row.supervisor.name : row.agent.name;
}

function rowName(row: Row): string {
  return row.kind === "supervisor" ? row.supervisor.label : ownAgentText(row.agent.name);
}

// What one of the reader's agents is called (docs/web.md, 「An agent's own name」): the catalogue's label for it, and where
// that holds none its role's name, numbered from the second of the reader's agents of the role; never the registration
// the agency keys it by, which carries the reader's account.
function ownAgentText(name: string): string {
  const own = view.value?.roles.flatMap((one) => one.agents).find((agent) => agent.name === name)?.label ?? null;
  const label = own ?? catalogueLabel(name);

  if (label !== null) return label;

  const role = view.value?.roles.find((one) => one.agents.some((agent) => agent.name === name));

  if (role === undefined) return t("agents.label.column_agent");

  const at = role.agents.findIndex((agent) => agent.name === name);

  return at <= 0 ? role.label : `${role.label} ${at + 1}`;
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

// A supervisor's row menu: its own screen for a reader who reads the supervisors, its settings, what it is given of the
// reader's skills and MCP servers, and its session's acts.
const administrator = useAdministrator();
const sectionAccess = useSectionAccess();
const readsSupervisors = computed(() => administrator.value || mayRead(sectionAccess.value, "supervisors"));
const settingsOf = ref("");
const ownInstruction = useTemplateRef<{ refused: boolean }>("ownInstruction");
const settingsOpen = ref(false);
const sessionAsk = ref<AgentSessionAsk | null>(null);
const sessionOpen = ref(false);

function supervisorItems(supervisor: SupervisorView): DropdownMenuItem[] {
  return [
    ...(readsSupervisors.value ? [{ label: t("common.action.open"), icon: "i-material-symbols-open-in-new", to: `/agents/${encodeURIComponent(supervisor.name)}` }] : []),
    ...(holderOf("supervisor", supervisor.name) === null
      ? []
      : [{ label: t("attachments.action.open"), icon: "i-material-symbols-extension-outline", onSelect: () => openAttachments("supervisor", supervisor.name, supervisor.label) }]),
    ...agentSessionItems(t, [supervisor.name], null, (ask) => {
      sessionAsk.value = ask;
      sessionOpen.value = true;
    }),
    // A supervisor taken away by the administrator, disabled, saying why, for one the deployment seeds and for the
    // default answerer, which the receiver refuses to remove.
    ...(administrator.value && supervisor.name !== ownBmoName.value
      ? [
          {
            label: t("common.action.delete"),
            icon: "i-material-symbols-delete-outline",
            color: "error" as const,
            disabled: supervisor.seeded || supervisor.defaultAnswerer || busy.value !== "",
            ...(supervisor.seeded
              ? { description: t("agents.message.supervisor_seeded") }
              : supervisor.defaultAnswerer
                ? { description: t("agents.message.supervisor_is_default_answerer") }
                : {}),
            onSelect: () => void removeSupervisor(supervisor)
          }
        ]
      : []),
    // The reader's own BMO taken away by the same delete, where their organisation lets them personalise it.
    ...(supervisor.name === ownBmoName.value && ownBmoView.value?.personalize === true
      ? [{ label: t("common.action.delete"), icon: "i-material-symbols-delete-outline", color: "error" as const, disabled: busy.value !== "", onSelect: () => void removeOwnBmo(supervisor) }]
      : [])
  ];
}

// The add's window, a supervisor's road seeded from the default answerer's.
const adding = ref(false);
const addSeed = computed(() => (listed.value ?? []).find((one) => one.defaultAnswerer)?.road ?? null);

// A removal is asked first, naming what goes and that the rooms it answered stay with their messages and documents.
async function removeSupervisor(supervisor: SupervisorView): Promise<void> {
  if (!(await confirm({ title: t("agents.message.supervisor_delete_confirm", { name: supervisor.label }), effect: t("agents.message.supervisor_delete_takes"), confirm: t("common.action.delete") }))) return;

  await act(supervisor.name, () => $fetch(`/api/supervisors/${encodeURIComponent(supervisor.name)}`, { method: "DELETE" }));
  await rereadSupervisors();
}

// The reader's own BMO's standing: whether their organisation lets them personalise it, and whether they hold one.
const { data: ownBmoView, refresh: rereadOwnBmo } = useFetch<OwnBmoView>("/api/account/agent", { key: "own-bmo-view", lazy: true, server: false });
const ownBmoAddable = computed(() => ownBmoView.value?.personalize === true && !ownSupervisors.value.some((one) => one.name === ownBmoName.value));

// The reader's own BMO taken away, asked first naming it as its row does.
async function removeOwnBmo(supervisor: SupervisorView): Promise<void> {
  if (!(await confirm({ title: t("own_agents.message.remove"), item: supervisor.label, effect: t("own_agents.message.remove_effect"), confirm: t("common.action.delete") }))) return;

  await act("own-bmo", () => $fetch("/api/account/own-bmo", { method: "DELETE" }));
  await Promise.all([rereadSupervisors(), rereadOwnBmo()]);
}
const offRoles = computed(() => (view.value?.roles ?? []).filter((role) => role.off));

// The roles an agent may be added to: on, and holding fewer than the most of one role, where the reader may add any.
const addRoles = computed<OwnRoleView[]>(() =>
  view.value?.add.allowed ? view.value.roles.filter((role) => !role.off && role.agents.filter((agent) => agent.held).length < role.most) : []
);
// The add stands open while anything at all may be added.
const addable = computed(() => ownBmoAddable.value || administrator.value || addRoles.value.length > 0);

// Every list an add may change, read again once the agent stands.
async function readAdded(): Promise<void> {
  await Promise.all([read(), readInstructions(), rereadSupervisors(), rereadOwnBmo(), readAttachments()]);
}

const addLine = computed(() => (view.value === null || view.value.add.allowed ? null : t("own_agents.label.add_decided", { decided: decidedLine(t, view.value.add.decided) ?? "" })));
const roadLocked = computed(() => (view.value === null || view.value.road.allowed ? null : t("own_agents.label.road_decided", { decided: decidedLine(t, view.value.road.decided) ?? "" })));
const instructionsDecided = computed(() =>
  instructions.value === null || instructions.value.allowed.allowed ? null : t("own_agents.label.instructions_decided", { decided: decidedLine(t, instructions.value.allowed.decided) ?? "" })
);

// Where an agent came from, and whether the reader's own change stands over it.
// Whether the agent was given of a declaration that holds `group` of its settings fixed, which leaves the reader no
// change of it.
function holds(agent: OwnAgentView, group: DeclarationGroup): boolean {
  return agent.supplied?.fixed.includes(group) === true;
}

// What the organisation fixed of the agent, said after where it came from: all of it, some of it, or nothing.
function fixedLabel(agent: OwnAgentView): string | null {
  const fixed = agent.supplied?.fixed.length ?? 0;

  if (fixed === 0) return null;

  return fixed < DECLARATION_GROUPS.length ? t("own_agents.label.fixed_some") : t("own_agents.label.fixed");
}

function originLine(agent: OwnAgentView): string {
  const fixed = fixedLabel(agent);

  if (fixed !== null && agent.held && !agent.changed) return `${suppliedLine(agent)} · ${fixed}`;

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
  if (one.kind === "supervisor") return one.label ?? t("agents.label.column_supervisor");

  return one.label ?? ownAgentText(one.name);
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

async function change(agent: OwnAgentView, body: { enabled?: boolean; projectUse?: boolean; peakRest?: boolean; peakWork?: boolean; road?: OwnRoad | null }): Promise<void> {
  await act(agent.name, () => $fetch<{ ok: true }>(`/api/account/own-agents/${encodeURIComponent(agent.name)}`, { method: "PATCH", body }));
}

// An agent resting for peak hours told to work through this peak.
async function workNow(agent: OwnAgentView): Promise<void> {
  await change(agent, { peakWork: true });
  await doings.rereadPeakRest();
}

async function back(agent: OwnAgentView): Promise<void> {
  await act(agent.name, () => $fetch<{ ok: true }>(`/api/account/own-agents/${encodeURIComponent(agent.name)}/back`, { method: "POST" }));
}

async function remove(agent: OwnAgentView): Promise<void> {
  if (!(await confirm({ title: t("own_agents.message.remove"), item: ownAgentText(agent.name), effect: t("own_agents.message.remove_effect"), confirm: t("common.action.delete") }))) return;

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

// Read again once an item was installed from the dialog, which keeps what it held where the read fails.
async function rereadAttachments(): Promise<void> {
  attachments.value = await $fetch<Attachments>("/api/account/attachments").catch(() => attachments.value);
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

// The row whose settings stand open: a supervisor's in its own dialog, an agent's in the form of its road, its switch
// and the reader's instruction to it.
const rowAt = ref<string | null>(null);
const rowFor = computed(() => agentRows.value.find((row) => row.agent.name === rowAt.value) ?? null);
const rowOpen = ref(false);

function openSettings(row: Row): void {
  if (row.kind === "supervisor") {
    settingsOf.value = row.supervisor.name;
    settingsOpen.value = true;

    return;
  }

  rowAt.value = row.agent.name;
  rowOpen.value = true;
}

// The switch an agent's row holds where the reader holds the agent: whether it is on, which a unit above may hold.
function rowSwitches(agent: OwnAgentView): RowSwitch[] {
  if (!agent.held) return [];

  return [
    {
      key: "enabled",
      label: t("agents.label.column_enabled"),
      value: agent.enabled,
      disabled: holds(agent, "switch") || (agent.supplied !== null && agent.enabled && view.value?.add.allowed === false)
    },
    {
      key: "projectUse",
      label: t("own_agents.label.project_use"),
      value: agent.projectUse,
      disabled: holds(agent, "switch")
    },
    { key: "peakRest", label: t("own_agents.label.peak_rest"), value: agent.peakRest }
  ];
}

// What the row's form changed, written: the agent's road and switch in one change, then the reader's instruction to
// it; a refusal stays in the form.
async function saveRow(changes: RowChanges): Promise<void> {
  const target = rowFor.value;

  if (target === null) return;

  const body: { road?: OwnRoad | null; enabled?: boolean; projectUse?: boolean; peakRest?: boolean } = {};

  if (changes.road !== undefined) body.road = changes.road;
  if (changes.switches.enabled !== undefined) body.enabled = changes.switches.enabled;
  if (changes.switches.projectUse !== undefined) body.projectUse = changes.switches.projectUse;
  if (changes.switches.peakRest !== undefined) body.peakRest = changes.switches.peakRest;

  try {
    if (Object.keys(body).length > 0) await $fetch<{ ok: true }>(`/api/account/own-agents/${encodeURIComponent(target.agent.name)}`, { method: "PATCH", body });
    if (changes.instruction !== undefined) await writeInstruction(target.agent.name, changes.instruction);
  } finally {
    await Promise.all([read(), doings.rereadPeakRest()]);
  }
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

  return named === undefined ? ownAgentText(editingAgent.value) : namedLabel(named);
});
const heldText = computed(() => (editingAgent.value === null ? (instructions.value?.all ?? "") : (instructions.value?.agents[editingAgent.value] ?? "")));
const draftChanged = computed(() => draft.value.trim() !== heldText.value.trim());

function openInstruction(agent: string | null): void {
  editingAgent.value = agent;
  draft.value = agent === null ? (instructions.value?.all ?? "") : (instructions.value?.agents[agent] ?? "");
  dialogFailure.value = "";
  editing.value = true;
}

// One agent's instruction written into the instructions, sent whole; an empty text leaves it none.
async function writeInstruction(agent: string, words: string): Promise<void> {
  const held = instructions.value;

  if (held === null) return;

  const agents = { ...held.agents };

  if (words === "") delete agents[agent];
  else agents[agent] = words;

  instructions.value = await $fetch<OwnInstructionsView>("/api/account/own-instructions", { method: "PUT", body: { all: held.all, agents } });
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
