<template>
  <!-- One person's agents tab, the administrator's alone (docs/web.md, 「System and organisation」, the people tab): the
       supervisors and role agents filed under their account in one table, each row with what it is doing now, its log a
       press of that cell away, and a menu that opens the agent's own screen and, for a supervisor the receiver lets go,
       removes it. -->
  <section class="flex min-w-0 flex-col" :aria-label="$t('agents.label.column_agent')" data-person-agents>
    <FailedRead v-if="agents.failure.value !== ''" class="px-4 py-3" :message="agents.failure.value" :reading="agents.reading.value" @retry="agents.read" />
    <ContentSkeleton v-else-if="agents.data.value === null" :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('roster.status.agents_loading')">
      <div class="flex items-center gap-3 px-4 py-3">
        <SkeletonBar class="size-6 shrink-0 rounded-full" />
        <SkeletonLine width="w-1/3" />
      </div>
    </ContentSkeleton>
    <EmptyState v-else-if="agents.data.value.length === 0" class="px-4 py-3" :text="$t('roster.label.no_agents')" />

    <SettingsTable v-else :data="agents.data.value" :columns="columns" :row-key="(row: RosterAgent) => row.name" fit data-person-agents-table>
      <template #agent-cell="{ row }">
        <span :class="CELL_TEXT" class="flex-row items-center justify-start gap-2 ps-4" :data-person-agent="row.original.name">
          <ProfilePhoto v-if="row.original.kind === 'supervisor'" :face="agentAvatar(avatars, row.original.name, row.original.label)" :name="row.original.label" size="sm" class="shrink-0" />
          <AgentMark v-else :agent="markOf(row.original)" icon-class="size-5" aria-hidden="true" />
          <span class="truncate text-sm font-medium" :class="row.original.enabled ? 'text-highlighted' : 'text-dimmed'">{{ row.original.label }}</span>
        </span>
      </template>
      <template #role-cell="{ row }">
        <span :class="CELL_TEXT"><span class="truncate text-sm text-toned">{{ row.original.kind === "supervisor" ? $t("agents.label.column_supervisor") : (row.original.role ?? "") }}</span></span>
      </template>
      <template #state-cell="{ row }">
        <AgentStateCell :doings="doings.doingsOf(row.original.name)" :known="doings.known.value" :now="doings.now.value * 1000" :rest="doings.restOf(row.original.name)" @open="(at: number) => doings.openLog(row.original.name, at)" />
      </template>
      <template #road-cell="{ row }">
        <span :class="CELL_TEXT" class="w-full">
          <span class="truncate text-sm" :class="row.original.road === null ? 'text-muted' : 'text-default'">{{ (row.original.road === null ? null : roadText(providers, row.original.road)) ?? "—" }}</span>
        </span>
      </template>
      <template #enabled-cell="{ row }">
        <span :class="CELL_TEXT">
          <span class="whitespace-nowrap text-sm" :class="row.original.enabled ? 'text-highlighted' : 'text-muted'">{{ row.original.enabled ? $t("agents.label.switch_on") : $t("agents.label.switch_off") }}</span>
        </span>
      </template>
      <template #actions-cell="{ row }">
        <span :class="CELL_TEXT" class="flex-row items-center justify-end pe-2">
          <UDropdownMenu :items="itemsOf(row.original)" :content="{ align: 'end' }">
            <UButton color="neutral" variant="ghost" size="sm" icon="i-material-symbols-more-vert" :aria-label="$t('common.aria.menu_of', { name: row.original.label })" :disabled="busy" data-person-agent-menu />
          </UDropdownMenu>
        </span>
      </template>
    </SettingsTable>

    <p v-if="refusal !== ''" role="alert" class="break-words px-4 py-2 text-sm text-error" data-person-agents-failure>{{ refusal }}</p>

    <AgentLogDialog v-if="doings.log.value !== null" v-model:open="doings.logOpen.value" :name="doings.log.value.name" :place="doings.log.value.place" :run="doings.log.value.run" :rooms="doings.rooms.value ?? []" />
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useAgentDoings } from "~/domain/agent-doings";
import { groupIcon } from "~/domain/agents";
import { STATE_CEILING } from "~/domain/agent-state";
import { useAvatars } from "~/domain/avatars";
import { roadText, useProviders } from "~/domain/axes";
import { useConfirm } from "~/domain/confirm";
import { groupRead } from "~/domain/group-read";
import { personBase } from "~/domain/person-panes";
import { agentAvatar } from "~/domain/room";
import { CELL_TEXT } from "~/domain/settings-cells";
import { agentLink } from "~/domain/status";

import type { DropdownMenuItem } from "@nuxt/ui";
import type { AgentMarkSubject } from "~/domain/agent-face";
import type { PersonPaneProps } from "~/domain/person-panes";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { RosterAgent } from "#shared/roster";

const props = defineProps<PersonPaneProps>();

const { t } = useI18n();
const confirm = useConfirm();
const avatars = useAvatars();
const { data: providers } = useProviders();
const doings = useAgentDoings();

const agents = groupRead(() => $fetch<RosterAgent[]>(`${personBase(props.user)}/agents`), t("roster.error.agents_read_failed"));

const columns = computed<SettingsColumn<RosterAgent>[]>(() => [
  { id: "agent", header: t("agents.label.column_agent") },
  { id: "role", header: t("agents.label.column_role"), fold: 3 },
  { id: "state", header: t("agents.label.column_state"), ceiling: STATE_CEILING },
  { id: "road", header: t("agents.label.column_road"), ceiling: 320, fold: 1 },
  { id: "enabled", header: t("agents.label.column_enabled"), fold: 2 },
  { id: "actions", header: "" }
]);

function markOf(agent: RosterAgent): AgentMarkSubject {
  return { name: agent.name, label: agent.label, chatId: null, group: "role", icon: groupIcon("role") };
}

const busy = ref(false);
const refusal = ref("");

// A row's menu: the agent's own screen, and for a supervisor its removal, disabled with why where the receiver keeps
// it.
function itemsOf(agent: RosterAgent): DropdownMenuItem[] {
  const open: DropdownMenuItem = { label: t("common.action.open"), icon: "i-material-symbols-open-in-new", to: agentLink(agent.name) };

  if (agent.kind !== "supervisor") return [open];

  return [
    open,
    {
      label: t("common.action.delete"),
      icon: "i-material-symbols-delete-outline",
      color: "error" as const,
      disabled: agent.kept !== null,
      ...(agent.kept === "seeded" ? { description: t("agents.message.supervisor_seeded") } : agent.kept === "default-answerer" ? { description: t("agents.message.supervisor_is_default_answerer") } : {}),
      onSelect: () => void remove(agent)
    }
  ];
}

// A removal is asked first, naming what goes and that the rooms it answered stay; a refusal is said under the table.
async function remove(agent: RosterAgent): Promise<void> {
  if (!(await confirm({ title: t("agents.message.supervisor_delete_confirm", { name: agent.label }), effect: t("agents.message.supervisor_delete_takes"), confirm: t("common.action.delete") }))) return;

  busy.value = true;
  refusal.value = "";
  try {
    await $fetch(`/api/supervisors/${encodeURIComponent(agent.name)}`, { method: "DELETE" });
  } catch (error) {
    refusal.value = failureText(error, t("own_agents.error.failed"));
  } finally {
    busy.value = false;
  }

  await agents.read();
}

onMounted(() => void agents.read());
</script>
