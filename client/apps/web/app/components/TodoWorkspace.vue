<template>
  <!-- The item's workspace (docs/web.md, 「An item's workspace」): its job branch in every repository it stands in, how
       far it stands from main, the files it changes and its diff, the dev server of the checkout on it, and the files
       another item at work changes too; then the merge, which passes the job's last stage so its close lands the
       branch, and the clean, which takes the checkouts and the dev server down once no job of it works. -->
  <section class="min-w-0 rounded-md border border-default p-3" :aria-label="$t('todo.title.workspace')" data-item-workspace>
    <div class="flex min-h-8 flex-wrap items-center gap-2">
      <p class="text-sm font-medium">{{ $t("todo.title.workspace") }}</p>
      <span v-if="workspace !== null && workspace !== undefined" class="min-w-0 break-all font-mono text-sm text-muted">{{ workspace.branch }}</span>
      <!-- Three or fewer, so icon buttons, each named by its tooltip. -->
      <div class="ms-auto flex items-center gap-1">
        <UTooltip v-if="mergeable !== null" :text="$t('todo.action.workspace_merge')">
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-material-symbols-merge"
            :aria-label="$t('todo.action.workspace_merge')"
            :loading="acting === 'merge'"
            :disabled="acting !== null"
            data-workspace-merge
            @click="void merge(mergeable)"
          />
        </UTooltip>
        <UTooltip v-if="workspace !== null && workspace !== undefined && workspace.branches.length > 0" :text="$t('todo.action.workspace_clean')">
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-material-symbols-cleaning-services-outline"
            :aria-label="$t('todo.action.workspace_clean')"
            :loading="acting === 'clean'"
            :disabled="acting !== null || workspace.atWork"
            data-workspace-clean
            @click="void clean()"
          />
        </UTooltip>
        <UTooltip :text="$t('common.action.refresh')">
          <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-refresh" :loading="reading" :aria-label="$t('common.action.refresh')" @click="void read()" />
        </UTooltip>
      </div>
    </div>

    <div v-if="workspace === undefined" class="mt-2 flex flex-col gap-1" aria-busy="true" :aria-label="$t('todo.title.workspace')">
      <USkeleton class="h-5 w-48" />
      <USkeleton class="h-5 w-64" />
    </div>

    <div v-else-if="workspace === null" class="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <p class="text-error">{{ failure ?? $t("todo.status.unreadable") }}</p>
    </div>

    <template v-else>
      <!-- Another item at work changing the same files, first, since it bears on whether to merge now. -->
      <ul v-if="workspace.overlaps.length > 0" class="mt-2 flex flex-col gap-1" data-workspace-overlaps>
        <li v-for="overlap in workspace.overlaps" :key="`${overlap.repository}:${overlap.items.join(':')}`" class="flex items-start gap-2 text-sm">
          <UIcon name="i-material-symbols-warning-outline" class="mt-0.5 size-5 shrink-0" :class="overlap.clash.length > 0 ? 'text-error' : 'text-warning'" />
          <span class="min-w-0 break-words">
            {{ overlapLine(overlap) }}
            <span class="break-all font-mono text-muted">{{ overlap.files.join(", ") }}</span>
          </span>
        </li>
      </ul>

      <EmptyState v-if="workspace.branches.length === 0" class="mt-1" :text="$t('todo.status.no_workspace')" />

      <article v-for="branch in workspace.branches" :key="branch.repository" class="mt-3 flex min-w-0 flex-col gap-2" :data-workspace-branch="branch.repository">
        <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span class="font-medium text-highlighted">{{ branch.repository }}</span>
          <UBadge v-if="branch.landed" size="sm" color="success" variant="subtle" :label="$t('todo.status.workspace_landed')" />
          <span class="text-muted tabular-nums" data-workspace-counts>{{ $t("todo.label.workspace_counts", { main: branch.main, ahead: countText(branch.ahead), behind: countText(branch.behind) }) }}</span>
          <span v-if="branch.checkout !== null" class="text-muted">· {{ branch.checkout }}</span>
        </p>

        <!-- The dev server of the checkout standing on the branch: where it answers, and the last lines it wrote. -->
        <div v-if="branch.devServer !== null" class="flex flex-col gap-1" data-workspace-dev-server>
          <p class="flex flex-wrap items-center gap-2 text-sm">
            <span class="text-muted">{{ $t("todo.label.workspace_dev_server") }}</span>
            <template v-if="branch.devServer.running && branch.devServer.addresses.length > 0">
              <ULink v-for="address in branch.devServer.addresses" :key="address" :to="address" target="_blank" class="break-all font-mono text-primary" data-workspace-address>{{ address }}</ULink>
            </template>
            <span v-else class="text-muted">{{ branch.devServer.running ? $t("todo.status.workspace_server_no_address") : $t("todo.status.workspace_server_stopped") }}</span>
          </p>
          <UCollapsible v-if="branch.devServer.logTail.length > 0" class="flex min-w-0 flex-col gap-1" data-workspace-log>
            <UButton
              size="sm"
              color="neutral"
              variant="ghost"
              class="group self-start"
              trailing-icon="i-material-symbols-keyboard-arrow-down"
              :ui="{ trailingIcon: 'group-data-[state=open]:rotate-180 motion-safe:transition-transform' }"
              :label="$t('todo.action.workspace_server_log', { n: countText(branch.devServer.logTail.length) })"
            />
            <template #content>
              <MarkdownText :text="fenced(branch.devServer.logTail.join('\n'), 'text')" kind="document" />
            </template>
          </UCollapsible>
        </div>

        <ul v-if="branch.files.length > 0" class="flex flex-col text-sm" data-workspace-files>
          <li v-for="file in branch.files" :key="file.path" class="flex min-w-0 items-baseline gap-2">
            <span class="min-w-0 grow break-all font-mono">{{ file.path }}</span>
            <span v-if="file.open" class="shrink-0 text-warning">{{ $t("todo.status.workspace_open") }}</span>
            <span v-if="file.added !== null" class="shrink-0 text-success tabular-nums">+{{ countText(file.added) }}</span>
            <span v-if="file.removed !== null" class="shrink-0 text-error tabular-nums">−{{ countText(file.removed) }}</span>
          </li>
        </ul>

        <UCollapsible v-if="branch.patch !== ''" class="flex min-w-0 flex-col gap-1" data-workspace-diff>
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            class="group self-start"
            trailing-icon="i-material-symbols-keyboard-arrow-down"
            :ui="{ trailingIcon: 'group-data-[state=open]:rotate-180 motion-safe:transition-transform' }"
            :label="$t('todo.action.workspace_diff')"
          />
          <template #content>
            <MarkdownText :text="fenced(branch.patch, 'diff')" kind="document" />
            <p v-if="branch.patchCut" class="text-sm text-muted">{{ $t("todo.status.workspace_diff_cut") }}</p>
          </template>
        </UCollapsible>
      </article>
    </template>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useIsland } from "bmo-ui/app/domain/island";
import { useConfirm } from "~/domain/confirm";
import { countText } from "~/domain/numbers";
import { keepWorkspace, keptWorkspace, workspaceFresh } from "~/domain/workspace-reads";
import { WORKSPACE_FRESH_MS } from "#shared/config";

import type { Workspace, WorkspaceJob, WorkspaceOverlap } from "#shared/workspace";

// `itemId` is the item the dialog stands open on; `title` names it in the merge's question; `standing` says where the
// item and its jobs stand, and the section reads itself again each time it moves. `changed` is emitted once a merge or
// a clean went through, so the dialog reads the item's jobs again.
const props = defineProps<{ itemId: number; title: string; standing: string }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const askFirst = useConfirm();
const island = useIsland(t);

// Undefined while the first read is out, null where it could not be read.
const workspace = ref<Workspace | null | undefined>(undefined);
const failure = ref<string | null>(null);
const reading = ref(false);
const acting = ref<"merge" | "clean" | null>(null);

// The job a merge passes: the newest under review at the last stage of its plan.
const mergeable = computed<WorkspaceJob | null>(() => workspace.value?.jobs.find((job) => job.lastStage) ?? null);

async function read(): Promise<void> {
  const asked = props.itemId;

  reading.value = true;

  try {
    const answer = await $fetch<Workspace>(`/api/todos/${asked}/workspace`);

    if (asked === props.itemId) {
      workspace.value = answer;
      failure.value = null;
      keepWorkspace(asked, answer, props.standing, Date.now());
    }
  } catch (error) {
    if (asked === props.itemId && workspace.value === undefined) {
      workspace.value = null;
      failure.value = failureText(error, t("todo.status.unreadable"));
    }
  } finally {
    reading.value = false;
  }
}

// Text as a fenced block of the language named, which the console's code viewer draws and colours, the fence longer
// than any run of backticks in it.
function fenced(text: string, language: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((run) => run[0].length));
  const fence = "`".repeat(Math.max(3, longest + 1));

  return `${fence}${language}\n${text}\n${fence}`;
}

function overlapLine(overlap: WorkspaceOverlap): string {
  const other = overlap.items.find((item) => item !== props.itemId) ?? overlap.items[0];

  return overlap.clash.length > 0
    ? t("todo.status.workspace_clash", { item: other, repository: overlap.repository })
    : t("todo.status.workspace_overlap", { item: other, repository: overlap.repository });
}

async function merge(job: WorkspaceJob): Promise<void> {
  const through = await askFirst({
    title: t("todo.message.workspace_merge_question"),
    item: `#${props.itemId} ${props.title}`,
    effect: t("todo.message.workspace_merge_effect"),
    confirm: t("todo.action.workspace_merge")
  });

  if (!through) return;

  await act("merge", () => $fetch(`/api/todos/${props.itemId}/workspace/merge`, { method: "POST", body: { jobId: job.id } }));
}

async function clean(): Promise<void> {
  const through = await askFirst({
    title: t("todo.message.workspace_clean_question"),
    item: `#${props.itemId} ${props.title}`,
    effect: t("todo.message.workspace_clean_effect"),
    confirm: t("todo.action.workspace_clean")
  });

  if (!through) return;

  await act("clean", () => $fetch(`/api/todos/${props.itemId}/workspace/clean`, { method: "POST" }));
}

async function act(kind: "merge" | "clean", call: () => Promise<unknown>): Promise<void> {
  acting.value = kind;

  try {
    await call();
    emit("changed");
    await read();
  } catch (error) {
    // A press that failed is news, told in the console's one message in the agency's own words where it gave any.
    island.fail(error, t(kind === "merge" ? "todo.error.workspace_merge_failed" : "todo.error.workspace_clean_failed"));
  } finally {
    acting.value = null;
  }
}

// The item's last read stands at once where there is one, and is read afresh only once it has grown old or the
// item has moved since.
watch(
  () => props.itemId,
  (item) => {
    workspace.value = keptWorkspace(item) ?? undefined;

    if (!workspaceFresh(item, props.standing, Date.now(), WORKSPACE_FRESH_MS)) void read();
  },
  { immediate: true }
);

watch(
  () => props.standing,
  () => {
    if (acting.value === null) void read();
  }
);
</script>
