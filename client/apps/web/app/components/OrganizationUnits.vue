<template>
  <!-- One part of the chart page (docs/web.md, 「System and organisation」, its chart) for the node chosen in the organisation
       tree, a unit or the company itself: the unit with its heads, its people, or its posts, in the tab's reading column; the
       tab draws no tree of its own. What a unit is called is its name alone. -->
  <div class="flex min-w-0 flex-col gap-4">
    <!-- A read that failed, and a deployment holding no unit, say so in its place. -->
    <div v-if="failed" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="read" />
    </div>
    <EmptyState v-else-if="empty" :text="$t('organization.label.none')" />

    <ContentSkeleton v-else-if="chosen === null" class="w-full" :label="$t('organization.status.loading')">
      <!-- The unit's head and its heads, or a list of people, each piece at the real one's height; the words that
           need no read stand as they are, and the row the edit button stands on is kept for it. -->
      <div v-if="part === 'info'" class="flex flex-col gap-4">
        <div class="flex flex-col gap-2">
          <div class="flex flex-col">
            <SkeletonLine width="w-1/3" />
            <SkeletonLine size="lg" width="w-1/2" />
          </div>
          <div class="h-8" />
        </div>
        <SettingsGroup :title="$t('organization.label.heads')">
          <div class="flex h-14 items-center"><SkeletonBar class="h-4 w-1/3" /></div>
        </SettingsGroup>
      </div>
      <div v-else class="flex flex-col">
        <div class="flex min-h-8 items-center"><SkeletonBar class="h-4 w-24" /></div>
        <div class="flex flex-col divide-y divide-default">
          <div v-for="row in 2" :key="row" class="flex h-14 items-center"><SkeletonBar class="h-4 w-1/3" /></div>
        </div>
      </div>
    </ContentSkeleton>

    <section v-else class="flex w-full min-w-0 flex-col gap-4" :data-unit-chosen="chosen.id">
      <template v-if="part === 'info'">
        <!-- The unit's head: its path standing whole above its name, the name a row of its own, and the edit
             button on the row under it at its right end. -->
        <div class="flex flex-col gap-2">
          <div class="flex min-w-0 flex-col items-start">
            <p v-if="pathOf(chosen.id).length > 1" class="max-w-full text-sm break-keep text-muted [overflow-wrap:anywhere]" data-unit-path>{{ pathText(chosen.id, false) }}</p>
            <h2 class="max-w-full text-lg font-semibold break-keep text-highlighted [overflow-wrap:anywhere]">{{ chosen.name }}</h2>
            <div v-if="chosen.kind || chosen.shortName || reportsToOf(chosen) !== null" class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted" data-unit-attributes>
              <UBadge v-if="chosen.kind" :label="chosen.kind.name" color="neutral" variant="subtle" size="sm" data-unit-kind />
              <span v-if="chosen.shortName" data-unit-short-name>{{ $t("organization.label.short_name_line", { name: chosen.shortName }) }}</span>
              <ULink v-if="reportsToOf(chosen) !== null" class="text-start text-sm break-keep [overflow-wrap:anywhere]" data-unit-reports-to @click="choose(reportsToOf(chosen)!)">{{ $t("organization.label.reports_to_line", { path: pathText(reportsToOf(chosen)!, true) }) }}</ULink>
            </div>
          </div>
          <div class="flex justify-end gap-2">
            <UButton color="neutral" variant="subtle" icon="i-material-symbols-edit-outline" :label="$t('organization.action.edit')" data-unit-edit @click="openEdit" />
          </div>
        </div>

        <SettingsGroup :title="$t('organization.label.heads')">
          <template #aside>
            <ChoiceSelect
              :model-value="undefined"
              :items="people(chosen.heads)"
              value-key="value"
              icon="i-material-symbols-person-add-outline"
              size="sm"
              :placeholder="$t('organization.action.add_head')"
              :disabled="busy"
              class="w-56 min-w-0 shrink"
              :ui="PICKER_UI"
              :loading="working === 'heads'"
              data-unit-add-head
              @update:model-value="(user: unknown) => user && setHead(String(user), true)"
            />
          </template>
          <EmptyState v-if="chosen.heads.length === 0" :text="$t('organization.label.no_heads')" />
          <SettingsRow v-for="head in chosen.heads" :key="head" :label="nameOf(head)" data-unit-head>
            <template #description>
              <span v-if="actingUser === head || postHeads.has(head)" class="flex gap-1">
                <UBadge v-if="actingUser === head" :label="$t('organization.label.acting_mark')" color="neutral" variant="subtle" size="sm" data-unit-head-acting />
                <UBadge v-if="postHeads.has(head)" :label="$t('organization.label.post_mark')" color="neutral" variant="subtle" size="sm" data-unit-head-post />
              </span>
            </template>
            <UTooltip v-if="actingUser !== head" :text="$t('organization.action.remove_head', { name: nameOf(head) })">
              <UButton color="neutral" variant="ghost" icon="i-material-symbols-person-remove-outline" :aria-label="$t('organization.action.remove_head', { name: nameOf(head) })" :loading="working === `head:${head}`" :disabled="busy" @click="setHead(head, false)" />
            </UTooltip>
          </SettingsRow>
        </SettingsGroup>

        <!-- The person acting for the unit's head while an appointment runs (docs/accounts.md, 「Acting」). -->
        <SettingsGroup :title="$t('organization.label.acting')" data-unit-acting>
          <template #aside>
            <UButton color="neutral" variant="subtle" size="sm" icon="i-material-symbols-person-add-outline" :label="$t('organization.action.appoint')" :disabled="busy || view === null" data-unit-appoint @click="actingOpen = true" />
          </template>
          <div v-if="view === null" class="flex h-14 items-center"><SkeletonBar class="h-4 w-1/3" /></div>
          <SettingsRow v-else-if="view.acting" :label="nameOf(view.acting.user)" :description="$t('organization.label.acting_until', { date: lastDay(view.acting.until) })" data-unit-acting-row>
            <UButton color="neutral" variant="outline" :label="$t('organization.action.end_acting')" :aria-label="$t('organization.action.end_acting_of', { name: nameOf(view.acting.user) })" :loading="working === 'acting'" :disabled="busy" data-unit-end-acting @click="endActing" />
          </SettingsRow>
          <EmptyState v-else :text="$t('organization.label.acting_none')" />
        </SettingsGroup>
      </template>

      <!-- Several people are chosen at once, a run of them by Shift or a held finger, and moved into another unit
           together after the move's preview (docs/web.md, 「System and organisation」, the units tab). -->
      <div v-if="part === 'members'" ref="memberList">
        <SettingsGroup :title="$t('organization.label.members', { count: countText(chosen.members.length) })">
          <template #aside>
            <ChoiceSelect
              :model-value="undefined"
              :items="people(chosen.members)"
              value-key="value"
              icon="i-material-symbols-group-add-outline"
              size="sm"
              :placeholder="$t('organization.action.place')"
              :disabled="busy"
              class="w-56 min-w-0 shrink"
              :ui="PICKER_UI"
              :loading="working === 'members'"
              data-unit-place
              @update:model-value="(user: unknown) => user && place(String(user))"
            />
          </template>
          <div v-if="choosable.length > 0" class="flex min-h-12 items-center gap-2" data-unit-choice>
            <ChooseAll :keys="choosable" :selected="new Set(chosenPeople)" @choose="chooseAll" />
            <span v-if="chosenPeople.length > 0" class="text-sm whitespace-nowrap text-muted tabular-nums" data-unit-chosen-count>{{ $t("organization.label.chosen", { count: countText(chosenPeople.length) }) }}</span>
            <UButton class="ms-auto shrink-0" color="neutral" variant="subtle" icon="i-material-symbols-move-item-outline" :label="$t('organization.action.move')" :disabled="chosenPeople.length === 0 || busy" data-unit-move @click="openMove" />
          </div>
          <SettingsList
            ref="members"
            :rows="chosen.members"
            :columns="memberColumns"
            :row-key="memberKey"
            :fields="memberFields"
            :row-class="memberRowClass"
            :empty="$t('organization.label.no_members')"
            :loading-label="$t('organization.status.loading')"
          >
            <template #leading="{ row }">
              <div v-if="!gone(row)" :class="[CHOOSE_CELL, 'cursor-pointer hover:bg-elevated active:bg-elevated']" data-member-check @click.stop="pick(row, $event.shiftKey)">
                <UCheckbox :model-value="selected.has(row)" :aria-label="$t('organization.action.choose_person', { name: nameOf(row) })" />
              </div>
              <div v-else :class="CHOOSE_CELL" />
            </template>
            <template #title="{ row }">
              <span class="block break-words" data-unit-member :data-member-row="row" :data-member-choosable="gone(row) ? undefined : ''">{{ memberName(row) }}</span>
            </template>
            <template #sub="{ row }">
              <div v-if="!gone(row) && chosenRoles.length > 0 && view !== null" class="w-36" @click.stop @keydown.stop>
                <ChoiceSelect :model-value="roleOfMember(row)" :items="roleItems" value-key="value" size="sm" class="w-full" :disabled="busy" :loading="working === `role:${row}`" :aria-label="$t('organization.label.position_of', { name: nameOf(row) })" data-member-position @update:model-value="(value: string) => setRole(row, value)" />
              </div>
            </template>
            <template #name-cell="{ row, query }">
              <div data-unit-member :data-member-row="row.original" :data-member-choosable="gone(row.original) ? undefined : ''" :draggable="!gone(row.original) && !busy" @dragstart="carryPeople($event, row.original)">
                <SearchText :text="memberName(row.original)" :query="query" />
              </div>
            </template>
            <template #position-cell="{ row }">
              <ChoiceSelect
                v-if="!gone(row.original) && view !== null"
                :model-value="roleOfMember(row.original)"
                :items="roleItems"
                value-key="value"
                size="sm"
                class="w-36"
                :disabled="busy"
                :loading="working === `role:${row.original}`"
                :aria-label="$t('organization.label.position_of', { name: nameOf(row.original) })"
                data-member-position
                @update:model-value="(value: string) => setRole(row.original, value)"
              />
            </template>
            <template #actions="{ row }">
              <span class="flex items-center gap-1" data-member-marks>
                <IconButton v-if="!gone(row)" icon="i-material-symbols-computer-outline" :label="$t('organization.label.machine', { name: nameOf(row) })" @click="openMachine(row)" />
                <IconButton v-if="!gone(row)" icon="i-material-symbols-person-off-outline" :label="$t('organization.action.mark_left', { name: nameOf(row) })" :loading="working === `left:${row}`" :disabled="busy" @click="markLeft(row)" />
                <IconButton v-if="administrator" color="error" icon="i-material-symbols-delete-forever-outline" :label="$t('removal.action.delete_of', { name: nameOf(row) })" :disabled="busy" data-member-delete @click="openRemoval('account', row, nameOf(row))" />
              </span>
            </template>
          </SettingsList>
        </SettingsGroup>
      </div>

      <!-- The people holding a post in the unit, beside the people whose home unit it is (docs/accounts.md,
           「Concurrent posts」). -->
      <SettingsGroup v-if="part === 'posts'" :title="$t('organization.label.posts', { count: countText(view?.concurrent.length ?? 0) })" data-unit-posts>
        <template #aside>
          <UButton color="neutral" variant="subtle" size="sm" icon="i-material-symbols-group-add-outline" :label="$t('organization.action.add_post')" :disabled="busy || view === null" data-unit-add-post @click="openPost(null)" />
        </template>
        <SettingsList
          :rows="view === null ? null : view.concurrent"
          :columns="postColumns"
          :row-key="(post: Post) => post.user"
          :fields="(post: Post) => [{ label: '', text: nameOf(post.user), shown: true }, { label: '', text: post.role?.name ?? '', shown: true }]"
          :empty="$t('organization.label.no_posts')"
          :loading-label="$t('organization.status.loading')"
        >
          <template #title="{ row }"><span data-unit-post>{{ nameOf(row.user) }}</span></template>
          <template #sub="{ row }">{{ postLine(row) }}</template>
          <template #name-cell="{ row, query }"><SearchText data-unit-post :text="nameOf(row.original.user)" :query="query" /></template>
          <template #position-cell="{ row }">{{ postLine(row.original) }}</template>
          <template #actions="{ row }">
            <IconButton icon="i-material-symbols-edit-outline" :label="$t('organization.action.edit_post', { name: nameOf(row.user) })" :disabled="busy" data-unit-edit-post @click="openPost(row.user)" />
            <IconButton icon="i-material-symbols-person-remove-outline" :label="$t('organization.action.remove_post', { name: nameOf(row.user) })" :loading="working === `post:${row.user}`" :disabled="busy" data-unit-remove-post @click="removePost(row.user)" />
          </template>
        </SettingsList>
      </SettingsGroup>

      <p v-if="failure !== ''" role="alert" class="text-sm text-error">{{ failure }}</p>
    </section>

    <SettingsDialog v-model:open="editing" :title="editOf?.name ?? ''" :dirty="editChanges.dirty.value || pictureHolding">
      <UForm id="unit-edit-form" :state="edit" class="flex flex-col gap-4" @submit="saveEdit">
        <!-- The unit's picture, saved on its own press, as every picture the console sets is; a picture picked and not
             saved keeps the dialog from closing without asking. -->
        <UFormField v-if="editOf !== null" :label="$t('picture.label.unit')" name="picture">
          <PictureSetting v-model:holding="pictureHolding" kind="unit" :subject="editOf.id" :avatar="unitAvatar(editOf)" @changed="read" />
        </UFormField>
        <UFormField :label="$t('organization.label.kind')" name="kind">
          <ChoiceSelect v-model="edit.kind" :items="editKindItems" value-key="value" class="w-full" data-unit-edit-kind />
        </UFormField>
        <UFormField :label="$t('organization.label.short_name')" :help="$t('organization.label.short_name_help')" name="shortName">
          <UInput v-model="edit.shortName" class="w-full" :maxlength="20" data-unit-edit-short-name />
        </UFormField>
        <UFormField v-if="editOf !== null && !isCompany(editOf)" :label="$t('organization.label.reports_to')" name="reportsTo">
          <ChoiceSelect v-model="edit.reportsTo" :items="reportsToItems(editOf.id)" v-bind="chosenLead(reportsToItems(editOf.id), edit.reportsTo)" value-key="value" class="w-full" data-unit-edit-reports-to />
        </UFormField>
        <UAlert v-if="formFailure !== ''" color="error" variant="subtle" :description="formFailure" />
      </UForm>
      <template #footer="{ close }">
        <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
        <UButton type="submit" form="unit-edit-form" :label="$t('common.action.save')" :loading="busy" :disabled="busy || !editChanges.dirty.value" />
      </template>
    </SettingsDialog>

    <!-- A person's machine, and a move of the people chosen, each a dialog of its own the people tab opens too. -->
    <PermanentDeleteDialog v-if="removal !== null" v-model:open="removalOpen" :kind="removal.kind" :subject="removal.subject" :name="removal.name" @removed="removed" />
    <OrganizationMachineDialog v-model:open="machineOpen" :user="machineUser" :name="machineUser === null ? '' : nameOf(machineUser)" />
    <OrganizationMoveDialog ref="moveDialog" v-model:open="moving" :units="units ?? []" :name-of="nameOf" :roles-of="rolesOf" @moved="chooseAll(false)" @settled="read" />
    <OrganizationActingDialog v-if="chosen !== null" v-model:open="actingOpen" :unit="chosen.id" :people="companyPeople(chosen.id, [])" :acting="view?.acting ? nameOf(view.acting.user) : null" @saved="read" />
    <OrganizationPostDialog
      v-if="chosen !== null"
      v-model:open="postOpen"
      :title="postUser === null ? $t('organization.action.add_post') : $t('organization.action.edit_post', { name: nameOf(postUser) })"
      :unit="chosen.id"
      :user="postUser"
      :people="companyPeople(chosen.id, [...chosen.members, ...(view?.concurrent ?? []).map((post) => post.user)])"
      :roles="chosenRoles"
      :saved="postSaved"
      @saved="read"
    />
  </div>
</template>

<script setup lang="ts">
import { CHOOSE_CELL } from "bmo-ui/app/domain/chooseall";
import { draggedSelection, useDragSelect } from "bmo-ui/app/domain/dragselect";
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { dayKey, toUnixSeconds } from "bmo-ui/app/domain/time";

import { useAdministrator } from "~/domain/access";
import { useConfirm } from "~/domain/confirm";
import { countText } from "~/domain/numbers";
import { ORGANIZATION_UNITS_KEY, UNIT_KEY, chosenLead, isCompany, organizationNodeAddress, unitAvatar, unitLead, unitPath } from "~/domain/organization";
import { shownName } from "~/domain/people";
import { useChoiceLooks } from "~/domain/room-choices";

import type { Organization, TreeDrop, UnitChoiceItem } from "~/domain/organization";
import type { LookedChoice } from "~/domain/room-choices";
import type { Ref } from "vue";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { SearchField } from "bmo-ui/shared/search";

import type { RoleView } from "#shared/roster";
import type { Unit, UnitRow, UserSummary } from "@web/server-client";

interface Props {
  // The organisation chosen, whose units alone the tab stands for.
  company: Organization;
  part: "info" | "members" | "posts";
}

const props = defineProps<Props>();

const { t } = useI18n();
const { personLook } = useChoiceLooks();
const route = useRoute();
const router = useRouter();
const confirm = useConfirm();
const administrator = useAdministrator();

const units = ref<UnitRow[] | null>(null);
const users = ref<UserSummary[]>([]);
const failure = ref("");
const formFailure = ref("");
const busy = ref(false);
const reading = ref(false);
// Which change of the unit is under way, so the control that asked for it spins until it is done.
const working = ref<string | null>(null);

function unitOf(id: number): UnitRow | null {
  return units.value?.find((unit) => unit.id === id) ?? null;
}

// The units from the company down to the one named.
function pathOf(id: number): UnitRow[] {
  return unitPath(units.value ?? [], id);
}

// A unit's path as words: with itself for a choice among units, without it above its own name.
function pathText(id: number, itself: boolean): string {
  const path = pathOf(id);

  return (itself ? path : path.slice(0, -1)).map((unit) => unit.name).join(" › ");
}

// The node chosen in the organisation tree: the unit the address names, or the organisation itself where it names none
// of its units.
const chosen = computed<UnitRow | null>(() => {
  const asked = unitOf(Number(route.query[UNIT_KEY]));

  return asked ?? units.value?.find((unit) => unit.id === props.company.id) ?? null;
});

// The administrator's read of every unit the screen's tree stands on, laid over with each read here, so a unit made,
// renamed or moved stands in the tree as it does in the tab.
const treeUnits = useNuxtData<UnitRow[]>(ORGANIZATION_UNITS_KEY);

// The read failed, or the deployment holds no unit: either is said in place of the unit.
const failed = computed(() => units.value === null && failure.value !== "");
const empty = computed(() => units.value !== null && chosen.value === null);

// Choosing a unit from the tab — the unit it reports to — chooses it in the organisation tree, a step of the history.
function choose(unit: number): void {
  if (unit === chosen.value?.id) return;

  void router.push(organizationNodeAddress(props.company.id, unit === props.company.id ? null : unit, route.query));
}

function nameOf(user: string): string {
  const found = users.value.find((one) => one.user === user);

  return found === undefined ? user : shownName(found);
}

function gone(user: string): boolean {
  return chosen.value?.left?.includes(user) ?? false;
}

function people(except: string[]): LookedChoice[] {
  return users.value.filter((one) => !except.includes(one.user)).map((one) => ({ label: shownName(one), value: one.user, ...personLook(one.user, shownName(one)) }));
}

// The organisation's units and the people read; a failure stands until a read goes through, so a read asked again
// from it spins on its button rather than giving way to the skeleton. The unit chosen is read whole beside them, and
// the organisation's own lists with them.
async function read(): Promise<void> {
  reading.value = true;
  try {
    const [all, people] = await Promise.all([$fetch<UnitRow[]>("/api/organization/units"), $fetch<UserSummary[]>("/api/users")]);

    units.value = all.filter((unit) => unitPath(all, unit.id)[0]?.id === props.company.id);
    treeUnits.data.value = all;
    users.value = people;
    failure.value = "";
    await Promise.all([readView(), readCatalogues()]);
  } catch (error) {
    failure.value = failureText(error, t("organization.error.failed"));
  } finally {
    reading.value = false;
  }
}

// --- The platform administrator's permanent delete of a person in the unit (docs/web.md, the organisation screen's permanent delete) ---

const removal = ref<{ kind: "account"; subject: string; name: string } | null>(null);
const removalOpen = ref(false);

function openRemoval(kind: "account", subject: string, name: string): void {
  removal.value = { kind, subject, name };
  removalOpen.value = true;
}

// Once a removal has finished the units are read again.
async function removed(): Promise<void> {
  await read();
}

// --- The unit chosen read whole: the roles its people carry, the people holding a post in it, the appointment ---

const view = ref<Unit | null>(null);

async function readView(): Promise<void> {
  const id = chosen.value?.id;

  if (id === undefined) return;

  const read = await $fetch<Unit>(`/api/organization/units/${id}`);

  if (chosen.value?.id === id) view.value = read;
}

watch(
  () => chosen.value?.id,
  (id, before) => {
    if (id === before || units.value === null) return;

    view.value = null;
    readView().catch((error: unknown) => (failure.value = failureText(error, t("organization.error.failed"))));
  }
);

// The person acting for the unit's head, and the people heading it through a post.
const actingUser = computed(() => view.value?.acting?.user ?? null);
const postHeads = computed(() => new Set((view.value?.concurrent ?? []).filter((post) => post.head).map((post) => post.user)));

// The last day an appointment runs: its end is the start of the day after.
function lastDay(until: number): string {
  return dayKey(toUnixSeconds(until - 1));
}

// --- Each company's own lists: its roles, lowest first, and its unit kinds ---

const catalogues = ref<Record<number, { roles: RoleView[]; kinds: { key: string; name: string }[] }>>({});

async function readCatalogues(): Promise<void> {
  const companies = (units.value ?? []).filter(isCompany);
  const read = await Promise.all(
    companies.map(async (company) => {
      const [roles, kinds] = await Promise.all([
        $fetch<RoleView[]>(`/api/organization/companies/${company.id}/roles`),
        $fetch<{ key: string; name: string }[]>(`/api/organization/companies/${company.id}/unit-kinds`)
      ]);

      return [company.id, { roles, kinds }] as const;
    })
  );

  catalogues.value = Object.fromEntries(read);
}

function companyOf(unit: number): number | undefined {
  return pathOf(unit)[0]?.id;
}

/** The roles of the company a unit stands in, lowest first. */
function rolesOf(unit: number): RoleView[] {
  return catalogues.value[companyOf(unit) ?? -1]?.roles ?? [];
}

// The people of a unit's company but those named, for a picker.
function companyPeople(unit: number, except: string[]): LookedChoice[] {
  const company = companyOf(unit);
  const homes = new Map((units.value ?? []).flatMap((one) => one.members.map((member) => [member, one.id] as const)));

  return users.value
    .filter((one) => !except.includes(one.user) && !gone(one.user) && companyOf(homes.get(one.user) ?? -1) === company)
    .map((one) => ({ label: shownName(one), value: one.user, ...personLook(one.user, shownName(one)) }));
}

// --- A person's role in the unit chosen, set as it is chosen ---

// No role is a value of its own, since a select item's value is never empty.
const NO_ROLE = "none";
const chosenRoles = computed(() => (chosen.value === null ? [] : rolesOf(chosen.value.id)));
const roleItems = computed(() => [{ label: t("organization.label.no_position"), value: NO_ROLE }, ...[...chosenRoles.value].reverse().map((role) => ({ label: role.name, value: role.key }))]);

function roleOfMember(user: string): string {
  return view.value?.roles.find((one) => one.user === user)?.role.key ?? NO_ROLE;
}

// The role written by the move that keeps the person where they stand, their place in the unit as it is.
function setRole(user: string, role: string): void {
  const unit = chosen.value;

  if (unit === null || role === roleOfMember(user)) return;

  const head = unit.heads.includes(user) && actingUser.value !== user;
  const people = [{ user, from: unit.id, head, role: role === NO_ROLE ? null : role }];

  void acting(() => $fetch(`/api/organization/units/${unit.id}/members`, { method: "POST", body: { people } }), failure, `role:${user}`);
}

// --- The appointment and the posts ---

const actingOpen = ref(false);

async function endActing(): Promise<void> {
  const unit = chosen.value;
  const who = view.value?.acting?.user;

  if (unit === null || who === undefined) return;

  const taken = await confirm({ title: t("organization.title.end_acting"), item: nameOf(who), effect: t("organization.message.end_acting"), confirm: t("organization.action.end_acting") });

  if (taken) await acting(() => $fetch(`/api/organization/units/${unit.id}/acting`, { method: "DELETE" }), failure, "acting");
}

const postOpen = ref(false);
const postUser = ref<string | null>(null);
const postSaved = computed(() => {
  const post = view.value?.concurrent.find((one) => one.user === postUser.value);

  return post === undefined ? null : { role: post.role?.key ?? null, head: post.head };
});

function openPost(user: string | null): void {
  postUser.value = user;
  postOpen.value = true;
}

async function removePost(user: string): Promise<void> {
  const unit = chosen.value;

  if (unit === null) return;

  const taken = await confirm({ title: t("organization.title.remove_post"), item: nameOf(user), effect: t("organization.message.remove_post"), confirm: t("organization.action.remove_post_confirm") });

  if (taken) await acting(() => $fetch(`/api/organization/units/${unit.id}/posts/${encodeURIComponent(user)}`, { method: "DELETE" }), failure, `post:${user}`);
}

// The unit a unit's matters go up through, where it reports to one.
function reportsToOf(unit: UnitRow): number | null {
  return unit.reportsTo ?? null;
}

// A record of the unit changed as it is done, a head or a person; the units read again so the lists say so, and a
// refusal said under them.
async function acting(work: () => Promise<unknown>, said: Ref<string>, what: string | null = null): Promise<boolean> {
  busy.value = true;
  working.value = what;
  said.value = "";
  try {
    await work();
    await read();

    return true;
  } catch (error) {
    said.value = failureText(error, t("organization.error.failed"));

    return false;
  } finally {
    busy.value = false;
    working.value = null;
  }
}

function setHead(user: string, head: boolean): void {
  const unit = chosen.value?.id;

  if (unit !== undefined) void acting(() => $fetch(`/api/organization/units/${unit}/heads/${encodeURIComponent(user)}`, { method: head ? "PUT" : "DELETE" }), failure, head ? "heads" : `head:${user}`);
}

function place(user: string): void {
  const unit = chosen.value?.id;

  if (unit !== undefined) void acting(() => $fetch(`/api/organization/users/${encodeURIComponent(user)}/unit`, { method: "PUT", body: { unit } }), failure, "members");
}

// A person marked left once the question is answered yes.
async function markLeft(user: string): Promise<void> {
  const taken = await confirm({
    title: t("organization.title.mark_left"),
    item: nameOf(user),
    effect: t("organization.message.mark_left"),
    confirm: t("organization.action.mark_left_confirm")
  });

  if (taken) await acting(() => $fetch(`/api/organization/users/${encodeURIComponent(user)}/leave`, { method: "POST" }), failure, `left:${user}`);
}

// The people chosen in the unit chosen, by their ids, and the person last pressed, from whom a press with Shift chooses
// the run. The choice belongs to the unit chosen: choosing another gives it up.
const selected = ref(new Set<string>());
const anchor = ref<string | null>(null);
const memberList = ref<HTMLElement | null>(null);

// Each keeps one identity: the list's shown rows are read back here, so a function made anew at every render would
// render the two without end.
const memberKey = (member: string): string => member;
const memberFields = (member: string): SearchField[] => [{ label: "", text: nameOf(member), shown: true }];
const memberRowClass = (member: string): string => (selected.value.has(member) && !gone(member) ? "bg-primary/10" : "");

// The people who may be chosen, in the order they stand: everyone the list shows who has not left.
const members = useTemplateRef<{ shown: string[] }>("members");
const choosable = computed(() => (members.value?.shown ?? []).filter((member) => !gone(member)));

const memberName = (user: string): string => (gone(user) ? t("organization.label.left_member", { name: nameOf(user) }) : nameOf(user));
const memberColumns = computed<SettingsColumn<string>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 320 },
  ...(chosenRoles.value.length > 0 ? [{ id: "position", header: t("organization.label.position") }] : [])
]);

type Post = Unit["concurrent"][number];

const postColumns = computed<SettingsColumn<Post>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 320 },
  { id: "position", header: t("organization.label.position"), ceiling: 240 }
]);
const postLine = (post: Post): string => [post.role?.name, post.head ? t("organization.label.role_head") : undefined].filter(Boolean).join(" · ");

watch(
  () => chosen.value?.id,
  () => {
    selected.value = new Set();
    anchor.value = null;
  }
);

function pick(user: string, run: boolean): void {
  if (run && anchor.value !== null) {
    selected.value = draggedSelection(choosable.value, selected.value, anchor.value, user);

    return;
  }

  const next = new Set(selected.value);

  if (!next.delete(user)) next.add(user);
  selected.value = next;
  anchor.value = user;
}

function chooseAll(all: boolean): void {
  selected.value = all ? new Set(choosable.value) : new Set();
  anchor.value = null;
}

// What holds the tab's column and scrolls it: the nearest box above the list that scrolls up and down.
function scrollerOf(element: HTMLElement | null): HTMLElement | null {
  for (let at = element?.parentElement ?? null; at !== null; at = at.parentElement) if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;

  return null;
}

// A finger held on a person chooses them, and one that goes on to move chooses every person it passes, the
// console's own gesture for every list that chooses more than one.
useDragSelect({
  surface: () => memberList.value,
  scroller: () => scrollerOf(memberList.value),
  rowMark: "data-member-row",
  choosableMark: "data-member-choosable",
  keys: () => choosable.value,
  selected,
  hold: (user) => {
    selected.value = new Set([...selected.value, user]);
    anchor.value = user;
  }
});

// A move of the people chosen, in its own dialog: the unit they go to and the role each takes there, then the preview
// of who goes where and the one act that writes it.
const moving = ref(false);
const moveDialog = useTemplateRef<{ start: (people: readonly string[], to?: number | null) => void }>("moveDialog");

// Everyone chosen moves, one a search has since put out of sight among them; one marked as left since does not.
const chosenPeople = computed(() => (chosen.value?.members ?? []).filter((member) => selected.value.has(member) && !gone(member)));

function openMove(): void {
  moveDialog.value?.start(chosenPeople.value);
}

// --- People carried by the pointer onto a unit of the tree ---

// The drag type the people chosen travel under from the unit's list to the organisation tree.
const PEOPLE_DRAG = "application/x-organization-people";
// A person's row carried takes the people chosen with it, or the person alone where they are not chosen.
function carryPeople(event: DragEvent, member: string): void {
  if (!selected.value.has(member)) {
    selected.value = new Set([member]);
    anchor.value = member;
  }

  event.dataTransfer?.setData(PEOPLE_DRAG, member);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

// People carried onto a unit of the organisation tree other than the one chosen: the move's preview, that unit as
// where they go and each staying a member.
const treeDrop: TreeDrop = {
  types: [PEOPLE_DRAG],
  takes: (unit) => unit !== chosen.value?.id && unitOf(unit) !== null,
  onto: (unit) => moveDialog.value?.start(chosenPeople.value, unit)
};

// A person picker's words name its action rather than hint at a value, so they read at the words' own colour.
const PICKER_UI = { placeholder: "text-default" };

// The unit's own form: its kind, its short name and the unit it reports to, held until its one save sends what differs from what is saved.
const editing = ref(false);
const editId = ref<number | null>(null);
const editOf = computed(() => (editId.value === null ? null : unitOf(editId.value)));
const NO_KIND = "none";
const edit = reactive({ name: "", parent: "", kind: NO_KIND, shortName: "", reportsTo: "" });
const editKindItems = computed(() => [
  { label: t("organization.label.no_kind"), value: NO_KIND },
  ...(editOf.value === null ? [] : (catalogues.value[companyOf(editOf.value.id) ?? -1]?.kinds ?? []).map((kind) => ({ label: kind.name, value: kind.key })))
]);

// The units a unit's matters may go up through: those of its company but itself, its parent marked as the default,
// which it reports to where none is set.
function reportsToItems(of: number): UnitChoiceItem[] {
  const unit = unitOf(of);
  const company = companyOf(of);
  const parent = unit === null ? undefined : String(unit.parent ?? "");

  return (units.value ?? [])
    .filter((one) => one.id !== of && companyOf(one.id) === company)
    .map((one) => {
      const label = pathText(one.id, true);

      return { label: String(one.id) === parent ? t("organization.label.default_mark", { label }) : label, value: String(one.id), ...unitLead(one) };
    });
}

// What the unit's form holds as saved: its reports-to the parent where none is set.
function savedEdit(unit: UnitRow): typeof edit {
  const parent = isCompany(unit) ? "" : String(unit.parent);

  return { name: unit.name, parent, kind: unit.kind?.key ?? NO_KIND, shortName: unit.shortName ?? "", reportsTo: unit.reportsTo === undefined || unit.reportsTo === null ? parent : String(unit.reportsTo) };
}

const editChanges = useOpenedWith(() => edit, { open: editing });
// Whether the unit's picture holds a pick not yet saved.
const pictureHolding = ref(false);

function openEdit(): void {
  const unit = chosen.value;

  if (unit === null) return;

  editId.value = unit.id;
  Object.assign(edit, savedEdit(unit));
  formFailure.value = "";
  editing.value = true;
}

async function saveEdit(): Promise<void> {
  const unit = editOf.value;

  if (unit === null || !editChanges.dirty.value) return;

  const saved = savedEdit(unit);
  const body: { kind?: string | null; shortName?: string | null; reportsTo?: number | null } = {};

  if (edit.kind !== saved.kind) body.kind = edit.kind === NO_KIND ? null : edit.kind;
  if (edit.shortName.trim() !== saved.shortName) body.shortName = edit.shortName.trim() === "" ? null : edit.shortName.trim();
  // Reporting to the unit's own parent is reporting to none: the line goes up through the parent then.
  if (edit.reportsTo !== saved.reportsTo) body.reportsTo = edit.reportsTo === edit.parent ? null : Number(edit.reportsTo);

  if (!(await acting(() => $fetch(`/api/organization/units/${unit.id}`, { method: "PATCH", body }), formFailure))) return;

  editing.value = false;
}

// The person whose machine is open in its dialog.
const machineOpen = ref(false);
const machineUser = ref<string | null>(null);

function openMachine(user: string): void {
  machineUser.value = user;
  machineOpen.value = true;
}

onMounted(() => void read());

// What the section takes carried onto the scope tree. A unit is made, renamed, moved and deleted in the unit tree
// section above it.
defineExpose({ treeDrop });
</script>
