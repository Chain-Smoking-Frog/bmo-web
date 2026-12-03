<template>
  <!-- One reading of an item's work order: the order itself — what the work is told, as a draft or as it
       runs — the co-workers it sent out, step by step, or the plan as the examinations cut it into bundles.
       All three read the same one answer and none of them reads it twice. -->
  <section
    class="min-w-0 rounded-md border border-default p-3"
    :aria-label="props.part === 'order' ? $t('todo.title.work_order') : props.part === 'plan' ? $t('todo.title.plan_bundles') : $t('todo.title.coworkers')"
    :aria-busy="status === 'pending'"
    :data-item-bundles="props.part === 'plan' ? '' : undefined"
  >
    <p v-if="props.part === 'plan'" class="text-sm font-medium text-muted">{{ $t("todo.title.plan_bundles") }}</p>
    <ContentSkeleton
      v-if="!fetched && !fetchError && props.part === 'order'"
      listClass="flex flex-col gap-2"
      :label="$t('todo.status.work_order_loading')"
    >
      <div class="flex flex-col gap-2">
        <SkeletonLine width="w-1/2" />
        <SkeletonText :lines="2" size="sm" lastWidth="w-2/3" />
      </div>
    </ContentSkeleton>
    <!-- The co-workers' place is the stepper's own: its title, which needs no answer, over one step head. -->
    <template v-if="!fetched && !fetchError && props.part === 'steps'">
      <p class="text-sm font-medium">{{ $t("todo.title.coworkers") }}</p>
      <ContentSkeleton class="mt-2" listClass="flex flex-col gap-3" :label="$t('todo.status.coworkers_loading')">
        <ProgressStepSkeleton detail />
      </ContentSkeleton>
    </template>
    <!-- The plan's place is the bundles' own: its title, which needs no answer, over two bundle heads. -->
    <ContentSkeleton
      v-if="!fetched && !fetchError && props.part === 'plan'"
      class="mt-2"
      :rows="2"
      listClass="flex flex-col gap-3"
      :label="$t('todo.status.work_order_loading')"
    >
      <div class="flex flex-col gap-2">
        <SkeletonLine width="w-1/4" />
        <SkeletonText :lines="2" size="sm" lastWidth="w-1/2" />
      </div>
    </ContentSkeleton>
    <ReadFailure :class="fetched ? 'mb-3' : ''" :failure="readFailure" :message="$t('todo.error.work_order_load_failed')" :reading="status === 'pending'" @retry="refresh()" />
    <template v-if="fetched && props.part === 'order'">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm font-medium">{{ $t("todo.label.work_order_state", { state: closingOrder ? $t('todo.label.order_closing') : order?.status === 'paused' && order.ownerStop ? $t('todo.action.stop') : receivedWord($t, ORDER_STATE_LABELS, order?.status ?? 'draft') }) }}</p>
      <!-- A held item's order is taken up again by releasing the hold, which the bot refuses a resume before. -->
      <UButton v-if="stoppedOrder && !props.held" size="sm" :loading="busy" @click="submit('resume')">{{ $t("todo.action.resume_from_done") }}</UButton>
      <UButton v-if="order?.status === 'done' && !reopening" size="sm" variant="outline" @click="startReopen()">{{ $t("todo.action.edit_reopen") }}</UButton>
    </div>
    <!-- Resuming this one order while the machine itself is stopped writes the order back to
         active and then nothing starts, which reads as a broken button. So the button says what
         the queue's own switch is doing. -->
    <p v-if="stoppedOrder && queuePaused" class="mt-1 text-sm text-warning">
      {{ $t("todo.status.auto_paused_hint") }}
    </p>
    <!-- Where a stopped order stands in its worker's queue and why the bot has not resumed it yet,
         in the words the TODO row uses for it. -->
    <p v-if="placeLine !== null" class="mt-1 text-sm break-words text-warning">{{ $t("todo.label.queue_place", { place: placeLine }) }}</p>
    <!-- An order the owner stopped carries his reason until it is resumed. -->
    <p v-if="stoppedOrder && order?.ownerStop" class="mt-1 text-sm break-words text-muted">{{ $t("todo.label.stop_reason_line", { reason: order.ownerStop.why }) }}</p>
    <!-- A finished order is reopened with its edits in the same request: the item waits in the queue
         again the moment it is reopened, so a second step to edit it could come after the plan. -->
    <template v-if="!order || order.status === 'draft' || reopening">
      <!-- A draft is seeded out of the item's own words, and those words are already standing in
           the instructions block above this one. So while it still says only what the item says, the two
           fields are not drawn at all: one line says so and the press opens them holding it. -->
      <template v-if="repeatsItem">
        <div class="mt-2 flex items-center gap-2">
          <p class="min-w-0 flex-1 text-sm text-muted">{{ $t("todo.label.purpose_same") }}</p>
          <UButton size="sm" variant="outline" @click="apart = true">{{ $t("todo.action.write_separately") }}</UButton>
        </div>
      </template>
      <template v-else>
        <label class="mt-2 block text-sm text-muted">{{ $t("todo.label.purpose_conclusion") }}</label>
        <GrowingTextarea v-model="intent" :aria-label="$t('todo.aria.work_purpose')" :rows="2" class="mt-1" />
        <label class="mt-2 block text-sm text-muted">{{ $t("todo.label.work_todo") }}</label>
        <GrowingTextarea v-model="instruction" :aria-label="$t('todo.aria.work_instruction')" :rows="4" class="mt-1" />
      </template>
      <ExecutionModelSelect v-model="model" :label="$t('todo.label.builder_model')" :line="JOB_LINE" class="mt-2" />
      <template v-if="reopening">
        <div class="mt-2 flex flex-wrap justify-end gap-2">
          <UButton size="sm" :loading="busy" @click="submit('reopen')">{{ $t("todo.action.reopen_keep") }}</UButton>
          <UButton size="sm" variant="ghost" :disabled="busy" @click="reopening = false">{{ $t("common.action.cancel") }}</UButton>
        </div>
      </template>
      <template v-else>
        <div class="mt-2 flex justify-end">
          <UButton size="sm" :loading="busy" @click="submit('save')">{{ $t("common.action.save") }}</UButton>
        </div>
      </template>
    </template>
    <template v-else>
      <!-- The order's purpose and what it says to do, each in the original with its translation a press away. -->
      <TranslatedText :text="order.intent" class="mt-2" text-class="text-sm text-muted" />
      <TranslatedText :text="order.instruction" class="mt-2" text-class="text-sm" />
      <!-- The step the order is at by its name, and how far the build has come counted among the build
           steps alone: a design step is never a count. -->
      <p class="mt-2 text-sm font-medium">{{ phaseName($t, order) }} <RollingNumber v-if="counts.total > 0" :value="counts.done" :text="progressText(counts.done, counts.total)" /><span v-if="counts.skipped > 0" class="text-muted"> · <RollingSentence :keypath="'todo.label.skipped_count'" :figures="{ n: counts.skipped }" /></span></p>
      <!-- Two ways to end an order midway, each taking the reason the item is held with: stopping
           keeps everything to take up again, ending skips what is left for good. -->
      <template v-if="(order.status === 'active' || order.status === 'paused') && !closingOrder">
        <div v-if="!closing && !stopping" class="mt-2 flex flex-wrap justify-end gap-2">
          <UButton v-if="order.status === 'active'" size="sm" variant="outline" color="warning" @click="stopping = true">{{ $t("todo.action.stop") }}</UButton>
          <UButton size="sm" variant="outline" color="error" @click="closing = true">{{ $t("todo.action.end_work_order") }}</UButton>
        </div>
        <template v-else-if="stopping">
          <label class="mt-2 block text-sm text-muted">{{ $t("todo.label.stop_reason") }}</label>
          <GrowingTextarea v-model="stopWhy" :aria-label="$t('todo.label.stop_reason')" :rows="2" class="mt-1" />
          <div class="mt-2 flex flex-wrap justify-end gap-2">
            <UButton size="sm" color="warning" :loading="busy" :disabled="stopWhy.trim() === ''" @click="stop()">{{ $t("todo.action.stop_and_hold") }}</UButton>
            <UButton size="sm" variant="ghost" :disabled="busy" @click="stopping = false">{{ $t("common.action.cancel") }}</UButton>
          </div>
        </template>
        <template v-else>
          <label class="mt-2 block text-sm text-muted">{{ $t("todo.label.end_reason") }}</label>
          <GrowingTextarea v-model="closeWhy" :aria-label="$t('todo.label.end_reason')" :rows="2" class="mt-1" />
          <div class="mt-2 flex flex-wrap justify-end gap-2">
            <UButton size="sm" color="error" :loading="busy" :disabled="closeWhy.trim() === ''" @click="close()">{{ $t("todo.action.skip_and_end") }}</UButton>
            <UButton size="sm" variant="ghost" :disabled="busy" @click="closing = false">{{ $t("common.action.cancel") }}</UButton>
          </div>
        </template>
      </template>
    </template>
    </template>
    <template v-if="fetched && props.part === 'steps'">
      <p class="text-sm font-medium">{{ $t("todo.title.coworkers") }}</p>
      <!-- An order of no stages stands the plan the item's latest job laid out of its own, on the same stepper; a step
           of it opens nothing, since the plan is the job's own work. -->
      <StageStepper v-if="(order === null || steps.length === 0) && planned.length > 0" class="mt-2" :stages="planned" :label="$t('todo.title.coworkers')" data-item-plan />
      <EmptyState v-else-if="order === null || steps.length === 0" class="mt-1" :text="$t('todo.status.no_coworkers')" />
      <template v-else>
      <!-- When the work began and ended, and how long of that it spent running: an order paused
           between the two stamps stood for that time rather than worked it, so what stands as the
           total is the running merged, not the stretch between the stamps. -->
      <p v-if="span !== null" class="mt-1 text-sm text-muted tabular-nums">
        {{ $t("todo.label.span_start", { time: formatStamp(span.start) }) }}<template v-if="span.end !== null"> · {{ $t("todo.label.span_end", { time: formatStamp(span.end) }) }}</template><template v-if="span.seconds !== null"> · {{ $t("todo.label.span_total", { time: spanClock($t, span.seconds) }) }}</template>
      </p>
      <!-- What the runs of every job that carried the item worked, over all its stages: the worked time, the
           tokens whole and the calls, a turn going now counted to this moment (docs/web.md, 「The progress
           stepper」). Nothing is said where the agency answers no stages. -->
      <p v-if="figuresLine !== ''" class="text-sm text-muted tabular-nums" data-item-figures>{{ figuresLine }}</p>
      <!-- The procedure on the console's one stepper, a stage each in the order the steps ran (docs/web.md, 「The
           progress stepper」): its dot, title, roles, models, time and figures, a stage of several branches holding
           them as its sub-stages. Pressing a stage or a sub-stage opens the co-work step dialog at it. -->
      <StageStepper class="mt-2" :stages="stages" :label="$t('todo.title.coworkers')" @open="openStage" />
      </template>
    </template>
    <!-- The plan as the examinations cut it: one bundle per examination, holding the steps since the last
         one, each step with the one repository its work changes. The step the change is next looked at
         whole on is marked with its own words, and a plan that examines nothing at all says so — which is
         how a plan still open reads. Nothing here is folded or scrolled of its own: the tab that holds it
         is the one scroll, and a bundle read at a phone's width gives a step's repository the line under
         its words (docs/web.md, the TODO panel's section). -->
    <template v-if="fetched && props.part === 'plan'">
      <EmptyState v-if="bundles.length === 0" class="mt-2" :text="$t('todo.status.no_plan')" />
      <div v-else class="mt-2 flex flex-col gap-3">
        <div v-for="(bundle, at) in bundles" :key="at" class="min-w-0" data-item-bundle>
          <p class="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
            <span class="font-medium text-highlighted">{{ $t("todo.label.bundle", { n: countText(at + 1) }) }}</span>
            <span class="text-muted" :class="bundle.examines ? '' : 'text-warning'">
              {{ bundle.examines ? $t("todo.label.bundle_examined") : $t("todo.label.bundle_unexamined") }}
            </span>
          </p>

          <ol class="mt-2 flex flex-col gap-2">
            <li
              v-for="step in bundle.steps"
              :key="step.id"
              class="min-w-0 border-s-2 ps-2"
              :class="step.nextExamination ? 'border-primary' : 'border-transparent'"
              data-item-step
            >
              <p class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span class="min-w-0 break-words text-sm text-highlighted">{{ step.title === "" ? $t("todo.label.step_stage") : step.title }}</span>
                <span v-if="step.repository !== null" class="break-words text-sm text-muted">{{ $t("todo.label.bundle_repository", { name: step.repository }) }}</span>
                <span v-if="step.nextExamination" class="text-sm font-medium text-primary" data-item-next-examination>{{ $t("todo.label.next_examination") }}</span>
              </p>
            </li>
          </ol>
        </div>
      </div>
    </template>
    <p v-if="fetched && props.part === 'order' && (error || order?.error)" class="mt-2 text-sm whitespace-pre-wrap break-words text-error">{{ error || order?.error }}</p>

    <!-- One dialog for the whole list: which step it is reading is what the list hands it. -->
    <WorkTaskDialog v-model:open="taskOpen" :step="openedStep" :task-id="openedTask" :ended="order?.ended ?? {}" :todo-id="props.todoId" :order-status="order?.status ?? null" :agent="order?.worker ?? props.worker ?? WORKER_AGENT" @changed="order = $event" />
  </section>
</template>
<script setup lang="ts">
import type { ItemFigures, WorkOrderView } from "#shared/types";
import { WORKER_AGENT } from "#shared/config";
import type { WorkStep } from "~/domain/workorder";
import { queuePlaceText, workOrderClosing, workOrderStop } from "~/domain/queue-place";
import { draftRepeatsItem } from "#shared/todo-blocks";
import { JOB_LINE } from "~/domain/axes";
import { useLiveRefresh, useReadFailure } from "~/domain/events";
import { usePolling } from "~/domain/polling";
import { useLastRead } from "bmo-ui/app/domain/loading";
import { spanClock, formatStamp } from "bmo-ui/app/domain/time";
import { countText, progressText } from "~/domain/numbers";
import { figuresTokensText, figuresToolsText, orderSpan, phaseName, planBundles, taskCounts, taskStageKey, workStages, workSteps } from "~/domain/workorder";
import { receivedWord } from "~/domain/received-word";
import { planStages } from "~/domain/stepper";
import type { PlanStep } from "~/domain/tool-view";
// `now` is the clock of the panel this stands in, so a running step's time moves with it.
// `part` is which reading of the order this stands: the order, its co-workers, or its plan's bundles.
// `held` is whether the item is set aside, which is what a resume waits for to be taken back.
// `item` is whether the item is finished and what it is merged into: an order over an item that is
// either stands only to be closed, and is never shown as stopped.
// `worker` is the item's worker and `plan` the plan its latest job laid out of its own.
// `figures` is what the item's runs worked per stage, read with them; null where none were read.
const props = defineProps<{ part: "order" | "steps" | "plan"; todoId: number; title: string; instruction: string; queuePaused: boolean; now: number; held?: boolean; item?: { done: boolean; mergedInto: number | null }; worker?: string | null; plan?: PlanStep[]; figures?: ItemFigures | null }>();
const { t } = useI18n();
const { data: orderRead, refresh, status, error: fetchError } = useFetch<WorkOrderView | null>(() => `/api/todos/${props.todoId}/work-order`, { default: () => null });
// A failed read puts the order back to none; the order last read stays through it instead.
const order = useLastRead(orderRead, status);
const readFailure = useReadFailure({ failed: () => !!fetchError.value, reading: () => status.value === "pending", reread: () => void refresh() });
const fetched = ref(status.value === "success");
watch(status, value => { if (value === "success") fetched.value = true; });
// The plan cut where the examinations cut it, read off the order the panel already holds.
const bundles = computed(() => planBundles(order.value?.tasks ?? []));
const intent = ref(props.title), instruction = ref(props.instruction), model = ref("");
const busy = ref(false), error = ref(""), reopening = ref(false), closing = ref(false), closeWhy = ref("");
const stopping = ref(false), stopWhy = ref("");
// Whether the draft is still the item's own words, and whether somebody has asked to write it
// apart. The press is what opens the fields; saving words the item does not carry is what keeps
// them open afterwards, because the draft has then become part of what the work is.
const apart = ref(false);
const repeatsItem = computed(() =>
  !apart.value && !reopening.value && order.value !== null && order.value.status === "draft"
  && draftRepeatsItem(props.instruction, order.value)
);
// The draft as it was last read. A field still holding exactly that is one nobody has typed into,
// so a draft rewritten elsewhere — the chat agent shaping it in the item talk — shows here as it arrives;
// a field somebody has typed into keeps what they typed until they save it or leave.
const saved = { intent: "", instruction: "", model: "" };
let initialized = false;
watch([status, order], ([value, current]) => {
  if (value !== "success" || current?.status !== "draft") return;
  if (!initialized || intent.value === saved.intent) intent.value = current.intent;
  if (!initialized || instruction.value === saved.instruction) instruction.value = current.instruction;
  if (!initialized || model.value === saved.model) model.value = current.model;
  initialized = true;
  Object.assign(saved, { intent: current.intent, instruction: current.instruction, model: current.model });
}, { immediate: true });
useLiveRefresh(
  () => { void refresh(); },
  {
    on: ["work-order"],
    where: event => event.type === "work-order" && event.todoId === props.todoId
  }
);
// While the order runs its steps are read again every few seconds too, so a task starting or ending moves the list as
// it happens even where no word of it arrives.
usePolling(() => { if (props.part === "steps" && order.value?.status === "active") void refresh(); }, 5000);
// The word each state of the order is read by; one the bot answers that the console has no word for
// stands under its own name.
const ORDER_STATE_LABELS = { draft: "todo.label.order_draft", active: "todo.label.order_active", paused: "todo.label.order_paused", done: "todo.label.order_done" };
const taskOpen = ref(false), openedStep = ref<WorkStep | null>(null), openedTask = ref<string | null>(null);
const closingOrder = computed(() => workOrderClosing(order.value, props.item ?? null));
const stoppedOrder = computed(() => order.value?.status === "paused" && !closingOrder.value);
const placeLine = computed(() => {
  const stop = closingOrder.value ? null : workOrderStop(t, order.value);
  return stop?.place ? queuePlaceText(t, stop.place, stop.failures) : null;
});
function startReopen() {
  if (!order.value) return;
  intent.value = order.value.intent; instruction.value = order.value.instruction; model.value = order.value.model;
  reopening.value = true;
}
function open(step: WorkStep, task: string) {
  openedStep.value = step; openedTask.value = task; taskOpen.value = true;
}
const steps = computed<WorkStep[]>(() => order.value ? workSteps(t, order.value) : []);
// Each step as the stepper stands it, its time counted against the panel's clock.
const stages = computed(() => workStages(t, steps.value, order.value?.ended ?? {}, props.now, props.figures ?? null));

// The whole over the stages: its worked time counting a turn going now to the panel's clock, and nothing at
// all where the agency answers no stage for any of the item's runs.
const figuresLine = computed(() => {
  const figures = props.figures;

  if (figures === null || figures === undefined || figures.stages.length === 0) return "";

  const seconds = figures.total.seconds + (figures.running === null ? 0 : Math.max(0, props.now - figures.readAt));

  return [t("todo.label.figures_total"), spanClock(t, seconds), figuresTokensText(t, figures.total.spent), figuresToolsText(t, figures.total.tools)].join(" · ");
});
// A stage opens the dialog at its first task, a sub-stage at its own.
function openStage(key: string) {
  for (const step of steps.value) {
    if (step.key === key && step.tasks[0] !== undefined) return open(step, step.tasks[0].id);

    const task = step.tasks.find(one => taskStageKey(step, one) === key);

    if (task !== undefined) return open(step, task.id);
  }
}
const counts = computed(() => taskCounts(order.value?.tasks ?? []));
// The plan the item's latest job laid out of its own, which stands where the order holds no stages.
const planned = computed(() => planStages(t, props.plan ?? [], props.worker ?? t("todo.label.base_worker")));
const span = computed(() => order.value ? orderSpan(steps.value, order.value.status, props.now) : null);
// The dialog reads the step as the order now stands: a verb pressed in it or an event read after it
// brings a new body, and the step it had open is looked for again by its name there.
watch(steps, current => {
  if (openedStep.value !== null) openedStep.value = current.find(step => step.key === openedStep.value!.key) ?? openedStep.value;
});
async function close() {
  busy.value = true; error.value = "";
  try {
    orderRead.value = await $fetch<WorkOrderView>(`/api/todos/${props.todoId}/work-order`, { method: "POST", body: { action: "close", why: closeWhy.value } });
    closing.value = false; closeWhy.value = "";
  }
  catch (cause) { error.value = (cause as { data?: { message?: string } }).data?.message ?? t("todo.error.work_order_fold_failed"); }
  finally { busy.value = false; }
}
// The owner's stop of the whole item, through the same verb as the TODO panel's: the order stops at once
// and keeps what it finished, and the item is held with the reason.
async function stop() {
  busy.value = true; error.value = "";
  try {
    await $fetch("/api/todos", { method: "POST", body: { action: "stop", id: props.todoId, why: stopWhy.value.trim() } });
    stopping.value = false; stopWhy.value = "";
    await refresh();
  }
  catch (cause) { error.value = (cause as { data?: { message?: string } }).data?.message ?? t("todo.error.work_order_stop_failed"); }
  finally { busy.value = false; }
}
async function submit(action: "save" | "resume" | "reopen") {
  busy.value = true; error.value = "";
  try {
    orderRead.value = await $fetch<WorkOrderView>(`/api/todos/${props.todoId}/work-order`, { method: "POST", body: { action, intent: intent.value, instruction: instruction.value, model: model.value } });
    reopening.value = false;
  }
  catch (cause) { error.value = (cause as { data?: { message?: string } }).data?.message ?? t("todo.error.work_order_save_failed"); }
  finally { busy.value = false; }
}
</script>
