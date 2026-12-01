<template>
  <!-- People let into a room and supervisors called in, several at once (docs/web.md, the room screen's section on
       opening a room and letting people in): one search finds the people of the reader's directory, each wearing
       their letter with the dot of their presence and its words after their organisation (docs/web.md, 「Presence and typing」), the
       organisations of the reader's company, each standing for the people it lets in, and, for the administrator who
       may change the room, the supervisors it may still call in. Each one pressed joins the choice, which the field
       shows as a chip each, an organisation's wearing its mark. Each person let in may call their own BMO into the
       room from then on, membership being the call right; a supervisor named here answers the room from then on. The
       account service says who may let people in and the receiver who may name supervisors; a refusal is said here
       and nothing changes. Where a messenger carries the room the dialog holds no people and no organisations: the
       line that people are added in the messenger stands in their place, and the choice is supervisors alone. Where
       the owner's account cannot answer the room, every supervisor candidate stands disabled and one line under the
       field says why. -->
  <SettingsDialog :key="openings" v-model:open="open" :title="$t('members.title.let_in')" :description="props.title" :dirty="changes">
    <form id="room-let-in-form" class="flex min-w-0 flex-col gap-3" @submit.prevent="void letIn()">
      <!-- The people are the messenger's to add where a messenger carries the room; the supervisors are the receiver's. -->
      <p v-if="props.messenger" class="text-sm text-muted" data-let-in-messenger>{{ $t("members.label.messenger_room") }}</p>
      <UFormField :label="$t('members.label.choice')" name="choice">
        <ChoiceSelect
          v-model="picked"
          :items="listed"
          :loading="waitingForList"
          :find="findChoices"
          value-key="value"
          multiple
          class="w-full"
          :placeholder="$t('members.label.find')"
          :aria-label="$t('members.label.choice')"
        >
          <template #default="{ ui }">
            <span v-if="chosen.length === 0" data-slot="placeholder" :class="ui.placeholder()">{{ $t("members.label.find") }}</span>
            <span v-else class="flex min-w-0 flex-wrap gap-1 py-0.5" data-let-in-chosen>
              <UBadge v-for="one in chosen" :key="one.value" color="neutral" variant="outline" :icon="one.icon" class="max-w-full">
                <span class="truncate">{{ one.label }}</span>
              </UBadge>
            </span>
          </template>
        </ChoiceSelect>
      </UFormField>
      <!-- Why no supervisor whose own account is not in the room can be called in: the owner's account, which each
           of them would answer in, cannot answer this room. -->
      <p v-if="ownerVoiceText !== ''" class="text-sm text-toned" data-let-in-owner-voice>{{ ownerVoiceText }}</p>
      <p v-if="failure !== ''" role="alert" class="text-sm text-error">{{ failure }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" @click="close()" />
      <UButton type="submit" form="room-let-in-form" :label="$t('common.action.add')" :disabled="picked.length === 0 || busy" :loading="busy" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useOpenings } from "bmo-ui/app/domain/openings";
import { useNowSeconds } from "bmo-ui/app/domain/time";
import { matchFields } from "bmo-ui/shared/search";

import { useSignedUser } from "~/domain/access";
import { avatarFor } from "~/domain/avatars";
import { accountEntry, memberPresenceLook, useAccountsPresence } from "~/domain/presence";

import type { AvatarIndex } from "~/domain/avatars";
import type { AvatarProps } from "@nuxt/ui";
import type { PersonView, UnitChoice } from "#shared/people";
import type { RoomSupervisorsView } from "#shared/types";
import type { SearchField } from "bmo-ui/shared/search";

interface Props {
  chatId: number;
  title: string;
  // The accounts already members, left out of what the search offers.
  members: readonly string[];
  // Whether a messenger carries the room, whose people are the messenger's to add: the dialog then offers
  // supervisors alone, with the line that says so standing in place of the people.
  messenger?: boolean;
  // Whether the reader is the administrator in a room he may change, who alone sees supervisors offered.
  canCallIn?: boolean;
}

// One person, organisation or supervisor the select offers, its value telling the three apart.
interface Offered {
  label: string;
  description?: string;
  avatar?: AvatarProps;
  icon?: string;
  value: string;
  // A supervisor the room cannot answer for, which the select shows and lets nobody choose.
  disabled?: boolean;
}

// A group's heading among what a search found.
interface Heading {
  type: "label";
  label: string;
}

// A person's value is their user id, an organisation's its number and a supervisor's its name, each behind the word
// for its kind.
const PERSON = "person:";
const UNIT = "unit:";
const SUPERVISOR = "sup:";
const UNIT_ICON = "i-material-symbols-groups-outline";

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { required: true });
// That the room's people changed, and whether its supervisors were among them: the tab reads its people on either,
// and the supervisors section again where their names went.
const emit = defineEmits<{ added: [changedSupervisors: boolean] }>();

const { t } = useI18n();

const picked = ref<string[]>([]);
const busy = ref(false);
const failure = ref("");

// Mounted afresh at each opening, so it stands over the members sheet it is opened from, which a narrow screen draws as
// a drawer mounted after it (docs/web.md, 「Floating things」).
const openings = useOpenings(() => open.value);
// Closing asks first while the dialog holds a choice not yet let in.
const changes = useOpenedWith(() => picked.value, { open });

async function letIn(): Promise<void> {
  if (picked.value.length === 0) return;

  const asked = {
    accounts: picked.value.filter((value) => value.startsWith(PERSON)).map((value) => value.slice(PERSON.length)),
    units: picked.value.filter((value) => value.startsWith(UNIT)).map((value) => Number(value.slice(UNIT.length)))
  };
  const names = picked.value.filter((value) => value.startsWith(SUPERVISOR)).map((value) => value.slice(SUPERVISOR.length));

  busy.value = true;
  failure.value = "";

  let stage: "people" | "supervisors" = "people";

  try {
    // The people go first, whole or not at all: one refused refuses the whole letting in and no name is written.
    if (asked.accounts.length > 0 || asked.units.length > 0) {
      await $fetch(`/api/rooms/${props.chatId}/accounts`, { method: "POST", body: asked });
    }

    // The chosen supervisors go last, as the room's names written whole with them added; a room's names left as
    // they stand write nothing (docs/web.md, the supervisors entry of the room screen's members tab).
    stage = "supervisors";

    if (names.length > 0) {
      const standing = roomSupervisorsView.value?.supervisors ?? [];
      await $fetch(`/api/rooms/${props.chatId}/supervisors`, { method: "PUT", body: { supervisors: [...standing, ...names] } });
    }

    emit("added", names.length > 0);
    open.value = false;
  } catch (error) {
    failure.value = failureText(error, t(stage === "supervisors" ? "room.error.supervisors_save_failed" : "members.error.entry_failed"));
  } finally {
    busy.value = false;
  }
}

// Each person found as the menu offers them, with their presence as it stands now.
const accounts = useAccountsPresence();
const signedUser = useSignedUser();
const { now } = useNowSeconds(60_000);
// The directory carries no person number, so each person found wears their letter.
const noPictures: AvatarIndex = new Map();

// Where a row matched in what it does not show, told at the end of the line under it so the hit stands on the screen
// (docs/web.md, 「List search」); nothing where the row shows what matched.
function hiddenMatch(fields: SearchField[], words: string): string {
  const hidden = matchFields(fields, words)?.hidden ?? null;

  return hidden === null ? "" : `${hidden.label} ${hidden.snippet}`;
}

// A person as the select offers them. Their presence is read as the list draws, so it stays as it stands now while
// the list is open.
function offerPerson(person: PersonView, words: string): Offered {
  const presence = () => memberPresenceLook(t, accountEntry(accounts.value, Number(person.user), signedUser.value), now.value * 1000);
  const hidden = hiddenMatch(
    [
      { label: t("people.label.name"), text: person.name, shown: true },
      { label: t("people.label.organization"), text: person.organization, shown: true },
      { label: t("people.label.job_title"), text: person.jobTitle, shown: false },
      { label: t("people.label.rank"), text: person.rank, shown: false },
      { label: t("people.label.position"), text: person.role?.name, shown: false },
      { label: t("people.label.duty"), text: person.duty, shown: false },
      { label: t("people.label.landline"), text: person.landline, shown: false },
      { label: t("people.label.mobile"), text: person.mobile, shown: false },
      { label: t("people.label.email"), text: person.email, shown: false }
    ],
    words
  );

  return {
    label: person.name,
    value: `${PERSON}${person.user}`,
    get description() {
      const line = [person.organization, presence().line ?? "", hidden].filter((part) => part !== "").join(" · ");

      return line === "" ? undefined : line;
    },
    get avatar() {
      return { ...avatarFor(noPictures, "person", null, person.name), chip: presence().chip };
    }
  };
}

// An organisation as the select offers it, under the units above it with how many people it lets in.
function offerUnit(unit: UnitChoice, words: string): Offered {
  const hidden = hiddenMatch(
    [
      { label: t("people.label.organization"), text: unit.name, shown: true },
      { label: t("organization.label.short_name"), text: unit.shortName, shown: false }
    ],
    words
  );
  const count = t("members.label.unit_people", { count: unit.people.toLocaleString("ko-KR") });

  return {
    label: unit.name,
    description: [unit.path.join(" › "), count, hidden].filter((part) => part !== "").join(" · "),
    icon: UNIT_ICON,
    value: `${UNIT}${unit.id}`
  };
}

// Everything a search found since the dialog opened, so the field goes on naming what was chosen once the list closes,
// whichever search found it.
const seen = new Map<string, Offered>();
const chosen = computed<Offered[]>(() => picked.value.flatMap((value) => seen.get(value) ?? []));

// The people this reader may let into this room, the whole set as the account service's own rule for letting in
// answers it, read as the dialog opens (docs/web.md, the room screen's section on opening a room and letting people
// in). The room's members are left out of the rows; an empty list means the reader may let nobody in. Where a
// messenger carries the room there is no people road at all.
const opening = ref<PersonView[] | null>(null);
// The room's names and the supervisors it may still be told to call, read as the dialog opens for the reader who
// may write them, and nowhere else (docs/web.md, the supervisors entry of the room screen's members tab).
const roomSupervisorsView = ref<RoomSupervisorsView | null>(null);
// Why the owner's account cannot answer the room, by the chat service's name; empty where it can. Every candidate
// would answer there, so the reason is said once, under the field, and each candidate stands disabled.
const ownerVoiceText = computed<string>(() => {
  const blocked = roomSupervisorsView.value?.ownerVoice;

  if (blocked == null) return "";

  return t(blocked.why === "read-only" ? "room.message.owner_voice_read_only" : "room.message.owner_voice_down", { service: blocked.service });
});
const listed = computed<Offered[]>(() => {
  if (chosen.value.length > 0) return chosen.value;
  if (props.messenger) return offeredSupervisors("");

  return offeredPeople(opening.value ?? []);
});
const waitingForList = computed<boolean>(() =>
  props.messenger ? props.canCallIn === true && roomSupervisorsView.value === null : opening.value === null
);

// Each person the road answered, the room's members left out, as the select offers them.
function offeredPeople(people: readonly PersonView[]): Offered[] {
  const standing = new Set(props.members);

  return people.filter((person) => !standing.has(person.user)).map((person) => offerPerson(person, ""));
}

// A supervisor the room may still call in, offered by its label with its name under it, narrowed by the words
// where any were typed. None of the candidates has its own account in the room, so each would answer in the owner's
// account, and every one stands disabled where that account cannot answer. A supervisor whose bot is in the room and
// that the room does not name answers through the bot and is held there rather than by the room's names, so it shows
// with that mark and is never chosen.
function offeredSupervisors(words: string): Offered[] {
  const said = roomSupervisorsView.value;
  if (said === null) return [];

  const words_ = words.trim().toLowerCase();
  const blocked = said.ownerVoice != null;
  const held = t("room.label.bot_in_room");
  const found = (label: string, name: string, mark = "") =>
    words_ === "" || [label, name, mark].some((one) => one.toLowerCase().includes(words_));

  return [
    ...said.candidates
      .filter((one) => found(one.label, one.name))
      .map((one) => ({ label: one.label, description: one.name, value: `${SUPERVISOR}${one.name}`, ...(blocked ? { disabled: true } : {}) })),
    ...said.standing
      .filter((one) => one.byAccount && !one.named && found(one.label, one.name, held))
      .map((one) => ({ label: one.label, description: held, value: `${SUPERVISOR}${one.name}`, disabled: true }))
  ];
}

// The people this reader may let in, narrowed by the words typed, and the organisations of the reader's company,
// each group under its heading where it found anything, and beside them the supervisors the room may still call in
// where the reader may name them. Where a messenger carries the room the people and organisations stand nowhere.
async function findChoices(words: string): Promise<(Offered | Heading)[]> {
  const [people, units] = props.messenger
    ? [[], []]
    : await Promise.all([
        $fetch<PersonView[]>(`/api/rooms/${props.chatId}/let-in`, { query: { q: words } }),
        $fetch<UnitChoice[]>("/api/people/units", { query: { q: words } }).catch(() => [])
      ]);
  const standing = new Set(props.members);
  const groups = [
    { label: t("members.label.person"), items: people.filter((person) => !standing.has(person.user)).map((person) => offerPerson(person, words)) },
    { label: t("members.label.unit"), items: units.map((unit) => offerUnit(unit, words)) },
    ...(props.canCallIn ? [{ label: t("room.label.supervisors"), items: offeredSupervisors(words) }] : [])
  ].filter((group) => group.items.length > 0);

  for (const one of groups.flatMap((group) => group.items)) seen.set(one.value, one);

  return groups.flatMap((group) => [{ type: "label" as const, label: group.label }, ...group.items]);
}

// Each opening starts empty and stands the room's people: the whole set this reader may let in, read afresh
// each time, so an empty list says the reader may let nobody in — and, for the reader who may name them, the
// supervisors the room may still call in. The dialog mounted standing open, as the room's menu opens it over the
// members tab the screen mounts with it, reads them on that same mount. Where a messenger carries the room the
// people road stands nowhere and the supervisors may be all the list.
watch(open, (standing) => {
  if (!standing) return;

  picked.value = [];
  seen.clear();
  failure.value = "";
  // Null until the road answers, so the list waits under the select's own skeleton instead of saying nobody is there.
  opening.value = props.messenger ? [] : null;
  roomSupervisorsView.value = props.canCallIn && !props.messenger ? { supervisors: [], candidates: [], standing: [], ownerVoice: null } : null;

  const at = openings.value;

  void (async () => {
    const people = props.messenger ? Promise.resolve(null) : $fetch<PersonView[]>(`/api/rooms/${props.chatId}/let-in`, { query: { q: "" } }).catch(() => null);
    const supervisors = props.canCallIn ? $fetch<RoomSupervisorsView>(`/api/rooms/${props.chatId}/supervisors`).catch(() => null) : Promise.resolve(null);
    const [found, said] = await Promise.all([people, supervisors]);

    // What the roads answered stands only while this same opening still stands.
    if (at !== openings.value || !open.value) return;

    if (!props.messenger) {
      opening.value = found ?? [];

      for (const person of found ?? []) {
        const one = offerPerson(person, "");

        seen.set(one.value, one);
      }
    }

    if (props.canCallIn) {
      if (said === null) {
        failure.value = failure.value === "" ? t("room.error.supervisors_read_failed") : failure.value;
        roomSupervisorsView.value = { supervisors: [], candidates: [], standing: [], ownerVoice: null };
      } else {
        roomSupervisorsView.value = said;

        for (const one of offeredSupervisors("")) seen.set(one.value, one);
      }
    }
  })();
}, { immediate: true });
</script>
