<template>
  <!-- The permanent delete of a person's account or of a unit with everything under it, a unit's open to a head allowed
       to edit there too (docs/web.md, the organisation screen's permanent delete): what each unit would delete read
       first and listed unit by unit in the pack's words,
       the choices a removal asks for, and the name typed before it goes; once run, what each unit removed or where
       it stopped, with its retry carrying on from there. -->
  <SettingsDialog v-model:open="shown" :title="title" wide :dirty="dirty" data-permanent-delete>
    <ContentSkeleton v-if="view === null && failed === ''" :rows="4" listClass="flex flex-col gap-2" :label="$t('removal.status.loading')">
      <div class="flex min-h-5 items-center"><SkeletonBar class="h-4 w-64 max-w-full" /></div>
    </ContentSkeleton>

    <!-- A refusal no choice answers: its sentence alone. -->
    <p v-else-if="view !== null && outcome === null && refused !== null" role="alert" class="whitespace-pre-line break-words text-sm text-error" data-removal-refused>
      {{ refused }}
    </p>

    <template v-else-if="view !== null && outcome === null">
      <p class="whitespace-pre-line text-sm text-toned">{{ $t("removal.label.irreversible") }}</p>

      <!-- An account not yet left is marked left by the removal itself, so the typed name is all it asks. -->
      <p v-if="notLeft" class="whitespace-pre-line text-sm text-warning" data-removal-not-left>{{ $t("removal.label.not_left") }}</p>

      <div v-if="people.length > 0" class="flex flex-col gap-2 text-sm">
        <p class="text-muted">{{ $t("removal.label.people", { count: countText(people.length) }) }}</p>
        <ul class="flex flex-col gap-1">
          <li v-for="person in people" :key="person.user" class="break-words text-toned">
            {{ person.left ? $t("removal.label.left_person", { name: person.name }) : person.name }}
          </li>
        </ul>
      </div>

      <section v-for="one in counted" :key="one.unit" class="flex flex-col gap-1 text-sm" :data-removal-unit="one.unit">
        <h3 class="font-medium text-highlighted">{{ unitLabel(one.unit, t) }}</h3>
        <p v-if="one.state === 'unset'" class="text-muted">{{ $t("removal.label.unset") }}</p>
        <p v-else-if="one.state === 'failed'" class="text-error">{{ $t("removal.label.unread") }}</p>
        <EmptyState v-else-if="linesOf(one.counts).length === 0" :text="$t('removal.label.nothing')" />
        <dl v-else class="pair-list gap-x-4 gap-y-1">
          <template v-for="line in linesOf(one.counts)" :key="line.label">
            <dt class="text-muted">{{ line.label }}</dt>
            <dd class="tabular-nums text-toned">{{ countText(line.count) }}</dd>
          </template>
        </dl>
      </section>

      <div class="flex flex-col gap-2">
        <p class="break-all font-mono text-sm text-highlighted" data-removal-name>{{ view.name }}</p>
        <!-- A person's sign-in and the unit they stand in, so two people of one name are told apart. -->
        <p v-if="identity !== ''" class="break-words text-sm text-muted" data-removal-identity>{{ identity }}</p>
        <UFormField required :label="$t('removal.label.confirm')" :help="$t('removal.label.confirm_help')" name="confirm" data-removal-confirm-field>
          <UInput v-model="typed" class="w-full" autocomplete="off" spellcheck="false" :disabled="busy" data-removal-confirm />
        </UFormField>
        <!-- Deleting the members takes other people's accounts too, so the choice stands with the name and the button
             that confirm it rather than up with the list. -->
        <UCheckbox v-if="choosesPeople" v-model="withPeople" class="text-sm" :label="$t('removal.label.with_people')" :disabled="busy" data-removal-with-people />
      </div>
    </template>

    <!-- What the removal did, unit by unit, and where it stopped. -->
    <template v-else-if="outcome !== null">
      <p class="whitespace-pre-line text-sm" :class="outcome.finished ? 'text-toned' : 'text-error'" role="status" data-removal-result>{{ headline }}</p>

      <section v-for="person in outcome.people" :key="person.user" class="flex flex-col gap-1 text-sm">
        <h3 class="font-medium text-highlighted">{{ $t("removal.label.person", { name: person.name }) }}</h3>
        <p :class="person.finished ? 'text-muted' : 'text-error'">{{ person.finished ? $t("removal.label.removed") : $t("removal.label.failed") }}</p>
      </section>

      <section v-for="step in outcome.steps" :key="step.unit" class="flex flex-col gap-1 text-sm" :data-removal-step="step.unit">
        <h3 class="flex items-center gap-2 font-medium text-highlighted">
          <span>{{ unitLabel(step.unit, t) }}</span>
          <span class="font-normal" :class="stepTone(step.state)">{{ stepWord(step.state) }}</span>
        </h3>
        <p v-if="step.failure !== null" class="whitespace-pre-line break-words text-error">{{ failureSentence(step.failure, t) }}</p>
        <dl v-if="linesOf(step.removed).length > 0" class="pair-list gap-x-4 gap-y-1">
          <template v-for="line in linesOf(step.removed)" :key="line.label">
            <dt class="text-muted">{{ line.label }}</dt>
            <dd class="tabular-nums text-toned">{{ countText(line.count) }}</dd>
          </template>
        </dl>
      </section>
    </template>

    <p v-if="failed !== ''" role="alert" class="whitespace-pre-line break-words text-sm text-error">{{ failed }}</p>

    <template #footer="{ close }">
      <template v-if="outcome !== null">
        <UButton v-if="!outcome.finished" :label="$t('removal.action.retry')" color="error" variant="soft" :loading="busy" :disabled="busy" data-removal-retry @click="void run()" />
        <UButton :label="$t('removal.action.close')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      </template>
      <UButton v-else-if="!offered" :label="$t('removal.action.close')" color="neutral" variant="ghost" @click="close()" />
      <template v-else>
        <MissingLine id="removal-missing" :lines="busy ? [] : missing" />
        <UButton :label="$t('removal.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
        <UButton color="error" :label="$t('removal.action.delete')" :loading="busy" :disabled="busy || !ready" :aria-describedby="!busy && missing.length > 0 ? 'removal-missing' : undefined" data-removal-run @click="void run()" />
      </template>
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useAdministrator } from "~/domain/access";
import { countText } from "~/domain/numbers";
import { STEP_WORDS, confirmedName, failureSentence, kindLines, refusalSentence, sameName, unitLabel } from "#shared/removal";

import type { AccountRemovalView, RemovalCounts, RemovalOutcome, RemovalPersonView, RemovalStepState, RemovalUnitCount, UnitRemovalView } from "#shared/removal";

interface Props {
  // What is deleted: a person's account by their user id, or a unit by its number.
  kind: "account" | "unit";
  subject: string | number;
  // The name it is shown by on the screen that opened the dialog, standing in the title until the read names it.
  name: string;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ removed: [] }>();

const { t } = useI18n();
// Deleting the members takes other people's accounts, which is the platform administrator's alone; a head the unit
// above allowed to edit deletes only a unit where nobody stands.
const administrator = useAdministrator();

type View = (AccountRemovalView & { kind: "account" }) | (UnitRemovalView & { kind: "unit" });

const view = ref<View | null>(null);
const outcome = ref<RemovalOutcome | null>(null);
const failed = ref("");
const busy = ref(false);
const typed = ref("");
const withPeople = ref(false);

// The dialog stays open while the removal runs; every way out is held until it ends.
const shown = computed({
  get: () => open.value,
  set: (now: boolean) => {
    if (!now && busy.value) return;
    open.value = now;
  }
});

const route = computed(() => `/api/organization/${props.kind === "account" ? "users" : "units"}/${props.subject}/removal`);
const title = computed(() => t(props.kind === "account" ? "removal.title.account" : "removal.title.unit", { name: view.value?.name ?? props.name }));
const counted = computed<RemovalUnitCount[]>(() => (view.value === null ? [] : view.value.kind === "account" ? view.value.units : view.value.counted));
const people = computed<RemovalPersonView[]>(() => (view.value?.kind === "unit" ? view.value.people : []));
const choosesPeople = computed(() => administrator.value && people.value.length > 0);
const notLeft = computed(() => view.value?.kind === "account" && !view.value.left);

// A person's sign-in name, then the unit they stand in with its company where the two differ; nothing for a unit.
const identity = computed(() => {
  if (view.value?.kind !== "account") return "";

  const parts = [t("removal.label.login", { login: view.value.login })];
  const home = view.value.home;

  if (home !== null) {
    parts.push(home.unit === home.company ? t("removal.label.home", { unit: home.unit }) : t("removal.label.home_in", { unit: home.unit, company: home.company }));
  }

  return parts.join(" · ");
});

// A refusal the dialog answers itself is no refusal here: an account not yet left, which the removal marks left
// first, and a unit holding people, which its choice answers for the administrator.
const refused = computed(() => {
  const code = view.value?.refusal ?? null;

  if (code === null || code === "not-left" || (code === "unit-holds-people" && administrator.value)) return null;
  if (code === "unit-holds-people") return t("removal.error.unit_holds_people_head");

  return refusalSentence(code, t);
});
const offered = computed(() => view.value !== null && refused.value === null);
// What the removal still waits for, in the pack's plain words: the name, typed as it stands, and the members' choice.
const missing = computed<string[]>(() => {
  if (view.value === null) return [];

  const lines: string[] = [];

  if (confirmedName(typed.value) === "") lines.push(t("removal.message.missing_name"));
  else if (!sameName(typed.value, view.value.name)) lines.push(t("removal.message.name_differs"));
  if (choosesPeople.value && !withPeople.value) lines.push(t("removal.message.missing_with_people"));

  return lines;
});
const ready = computed(() => view.value !== null && missing.value.length === 0);
// A name typed or a choice made is held as a change until the removal has run.
const dirty = computed(() => outcome.value === null && (typed.value !== "" || withPeople.value));

const headline = computed(() => {
  const done = outcome.value;

  if (done === null) return "";
  if (done.already) return t("removal.label.already");
  if (done.finished) return t("removal.label.finished");
  if (done.refusal !== null) return refusalSentence(done.refusal, t);

  const stoppedPerson = done.people.find((person) => !person.finished);

  if (stoppedPerson !== undefined) return t("removal.label.person_stopped", { name: stoppedPerson.name });

  const stoppedAt = done.steps.find((step) => step.state === "failed");

  return stoppedAt === undefined ? t("removal.error.run_failed") : t("removal.label.stopped", { unit: unitLabel(stoppedAt.unit, t) });
});

function linesOf(counts: RemovalCounts) {
  return kindLines(counts, t);
}

function stepWord(state: RemovalStepState): string {
  return t(STEP_WORDS[state]);
}

function stepTone(state: RemovalStepState): string {
  return state === "failed" ? "text-error" : state === "removed" ? "text-success" : "text-muted";
}

async function read(): Promise<void> {
  try {
    view.value =
      props.kind === "account"
        ? { ...(await $fetch<AccountRemovalView>(route.value)), kind: "account" }
        : { ...(await $fetch<UnitRemovalView>(route.value)), kind: "unit" };
  } catch (error) {
    failed.value = failureText(error, t("removal.error.read_failed"));
  }
}

// Read afresh each time it opens, so what it lists stands as it is now.
watch(open, (now) => {
  if (!now) return;

  view.value = null;
  outcome.value = null;
  failed.value = "";
  typed.value = "";
  withPeople.value = false;
  void read();
}, { immediate: true });

async function run(): Promise<void> {
  if (view.value === null) return;

  busy.value = true;
  failed.value = "";

  try {
    const body = props.kind === "account" ? { confirm: typed.value } : { confirm: typed.value, withPeople: withPeople.value };

    outcome.value = await $fetch<RemovalOutcome>(route.value, { method: "POST", body });

    if (outcome.value.finished) emit("removed");
  } catch (error) {
    failed.value = failureText(error, t("removal.error.run_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
