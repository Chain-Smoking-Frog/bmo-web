<template>
  <!-- People let into a room and supervisors called in, several at once (docs/web.md, the room screen's section on
       opening a room and letting people in): one search finds the people of the reader's directory, each wearing
       their letter with the dot of their presence and its words after their organisation (docs/web.md, 「Presence and typing」), the
       organisations of the reader's company, each standing for the people it lets in, and, for the administrator who
       may change the room, the supervisors it may still call in, every row drawn as the room picker draws it
       (`~/domain/room-choices`). Each one pressed joins the choice, which the field
       shows as a chip each, an organisation's wearing its mark. Each person let in may call their own BMO into the
       room from then on, membership being the call right; a supervisor named here answers the room from then on. The
       account service says who may let people in and the receiver who may name supervisors; a refusal is said here
       and nothing changes. Where a messenger carries the room the dialog holds no people and no organisations, and
       the choice is supervisors alone. Where the owner's account cannot answer the room, every supervisor candidate
       stands disabled and one line under the field says why. -->
  <SettingsDialog :key="openings" v-model:open="open" :title="$t('members.title.let_in')" :description="props.title" :dirty="changes">
    <form id="room-let-in-form" class="flex min-w-0 flex-col gap-3" @submit.prevent="void letIn()">
      <UFormField required :label="$t('members.label.choice')" name="choice">
        <RoomChoicePicker
          v-model="picked"
          :items="listed"
          :chosen="chosen"
          :loading="waitingForList"
          :find="findChoices"
          :label="$t('members.label.choice')"
          :placeholder="$t('members.label.find')"
        />
      </UFormField>
      <!-- Why no supervisor whose own account is not in the room can be called in: the owner's account, which each
           of them would answer in, cannot answer this room. -->
      <p v-if="ownerVoiceText !== ''" class="text-sm text-toned">{{ ownerVoiceText }}</p>
      <RoomAvatarModeSwitch v-if="roomSupervisorsView?.ownerVoice?.why === 'avatar-off'" :chat-id="props.chatId" @turned="void onAvatarTurned()" />
      <p v-if="unanswered" role="status" class="whitespace-pre-line text-sm text-warning">{{ $t("members.label.avatar_mode_unanswered") }}</p>
      <div v-if="called.length > 0" class="flex min-w-0 flex-col gap-2">
        <RoomSupervisorOwnSession
          v-for="(name, place) in called"
          :key="name"
          named
          :name="seen.get(`${AGENT_CHOICE}${name}`)?.label ?? name"
          :on="ownSessions.of(name)"
          :explained="place === called.length - 1"
          @turn="(on: boolean) => ownSessions.set(name, on)"
        />
      </div>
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

import { useOwnSessionChoices } from "~/domain/own-session-choices";
import { AGENT_CHOICE, PERSON_CHOICE, UNIT_CHOICE, choiceMatches, chosenOf, headedChoices, useRoomChoices } from "~/domain/room-choices";

import type { RoomChoice, RoomChoiceHeading } from "~/domain/room-choices";
import type { PersonView, UnitChoice } from "#shared/people";
import type { RoomSupervisorsView } from "#shared/types";

interface Props {
  chatId: number;
  title: string;
  // The accounts already members, left out of what the search offers.
  members: readonly string[];
  // Whether a messenger carries the room, whose people are the messenger's to add: the dialog then offers
  // supervisors alone.
  messenger?: boolean;
  // Whether the reader is the administrator in a room he may change, who alone sees supervisors offered.
  canCallIn?: boolean;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { required: true });
// That the room's people or supervisors changed, which the tab reads again whole.
const emit = defineEmits<{ added: [] }>();

const { t } = useI18n();

const picked = ref<string[]>([]);
const busy = ref(false);
const failure = ref("");
// Whether avatar mode was turned on here and still nobody stands to answer.
const unanswered = ref(false);

// Mounted afresh at each opening, so it stands over the members sheet it is opened from, which a narrow screen draws as
// a drawer mounted after it (docs/web.md, 「Floating things」).
const openings = useOpenings(() => open.value);
// The room's names and the supervisors it may still be told to call, read as the dialog opens for the reader who
// may write them, and nowhere else (docs/web.md, the supervisors entry of the room screen's members tab).
const roomSupervisorsView = ref<RoomSupervisorsView | null>(null);
// The supervisors chosen, each starting with the room's own setting of a session of its own.
const called = computed<string[]>(() => chosenOf(picked.value, AGENT_CHOICE));
const ownSessions = useOwnSessionChoices(() => called.value, () => roomSupervisorsView.value?.ownSession ?? false);
// Closing asks first while the dialog holds a choice not yet let in.
const changes = useOpenedWith(() => [picked.value, ownSessions.changed.value], { open });

async function letIn(): Promise<void> {
  if (picked.value.length === 0) return;

  const asked = { accounts: chosenOf(picked.value, PERSON_CHOICE), units: chosenOf(picked.value, UNIT_CHOICE).map(Number) };
  const names = called.value;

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
      await $fetch(`/api/rooms/${props.chatId}/supervisors`, { method: "PUT", body: { supervisors: [...standing, ...names], ownSessions: Object.fromEntries(names.map((name) => [name, ownSessions.of(name)])) } });
    }

    emit("added");
    open.value = false;
  } catch (error) {
    failure.value = failureText(error, t(stage === "supervisors" ? "room.error.supervisors_save_failed" : "members.error.entry_failed"));
  } finally {
    busy.value = false;
  }
}

// Each row as every room picker draws it.
const { offerPerson, offerUnit, offerAgent } = useRoomChoices();

// Everything a search found since the dialog opened, so the field goes on naming what was chosen once the list closes,
// whichever search found it.
const seen = new Map<string, RoomChoice>();
const chosen = computed<RoomChoice[]>(() => picked.value.flatMap((value) => seen.get(value) ?? []));

// The people this reader may let into this room, the whole set as the account service's own rule for letting in
// answers it, read as the dialog opens (docs/web.md, the room screen's section on opening a room and letting people
// in). The room's members are left out of the rows; an empty list means the reader may let nobody in. Where a
// messenger carries the room there is no people road at all.
const opening = ref<PersonView[] | null>(null);
// Why the owner's account cannot answer the room, by the chat service's name; empty where it can. Every candidate
// would answer there, so the reason is said once, under the field, and each candidate stands disabled.
const ownerVoiceText = computed<string>(() => {
  const blocked = roomSupervisorsView.value?.ownerVoice;

  if (blocked == null) return "";

  const key = { "read-only": "room.message.owner_voice_read_only", "avatar-off": "room.message.owner_voice_avatar_off", "service-down": "room.message.owner_voice_down" }[blocked.why];

  return t(key, { service: blocked.service });
});
const listed = computed<RoomChoice[]>(() => {
  if (chosen.value.length > 0) return chosen.value;
  if (props.messenger) return offeredSupervisors("");

  return offeredPeople(opening.value ?? []);
});
const waitingForList = computed<boolean>(() =>
  props.messenger ? props.canCallIn === true && roomSupervisorsView.value === null : opening.value === null
);

// Each person the road answered, the room's members left out, as the select offers them.
function offeredPeople(people: readonly PersonView[]): RoomChoice[] {
  const standing = new Set(props.members);

  return people.filter((person) => !standing.has(person.user)).map((person) => offerPerson(person, ""));
}

// A supervisor the room may still call in, offered by its label with its name under it, narrowed by the words
// where any were typed. None of the candidates has its own account in the room, so each would answer in the owner's
// account, and every one stands disabled where that account cannot answer. A supervisor already standing in the room,
// its bot among them, is none of the candidates: it stands in the members list.
function offeredSupervisors(words: string): RoomChoice[] {
  const said = roomSupervisorsView.value;
  if (said === null) return [];

  const blocked = said.ownerVoice != null;

  return said.candidates.filter((one) => choiceMatches(one, words)).map((one) => offerAgent(one, "", blocked));
}

// The people this reader may let in, narrowed by the words typed, and the organisations of the reader's company,
// each group under its heading where it found anything, and beside them the supervisors the room may still call in
// where the reader may name them. Where a messenger carries the room the people and organisations stand nowhere.
async function findChoices(words: string): Promise<(RoomChoice | RoomChoiceHeading)[]> {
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
  ];

  for (const one of groups.flatMap((group) => group.items)) seen.set(one.value, one);

  return headedChoices(groups);
}

// The room's supervisors as the reader who may name them reads them, kept only while the opening that asked stands.
async function readSupervisors(at: number): Promise<RoomSupervisorsView | null> {
  const said = await $fetch<RoomSupervisorsView>(`/api/rooms/${props.chatId}/supervisors`).catch(() => null);

  if (at !== openings.value || !open.value) return null;

  if (said === null) {
    failure.value = failure.value === "" ? t("room.error.supervisors_read_failed") : failure.value;
    roomSupervisorsView.value = { supervisors: [], candidates: [], standing: [], ownSession: false, ownerVoice: null };
  } else {
    roomSupervisorsView.value = said;

    for (const one of offeredSupervisors("")) seen.set(one.value, one);
  }

  return said;
}

// Avatar mode turned on from here may have brought a supervisor in: the dialog closes on one that can answer, and
// otherwise stays for one to be chosen.
async function onAvatarTurned(): Promise<void> {
  emit("added");

  const said = await readSupervisors(openings.value);

  if (said === null) return;
  if (said.standing.some((one) => one.on && one.voice !== "none")) open.value = false;
  else unanswered.value = true;
}

// Each opening starts empty and stands the room's people: the whole set this reader may let in, read afresh
// each time, so an empty list says the reader may let nobody in — and, for the reader who may name them, the
// supervisors the room may still call in. The dialog mounted standing open, as the room's menu opens it over the
// members tab the screen mounts with it, reads them on that same mount. Where a messenger carries the room the
// people road stands nowhere and the supervisors may be all the list.
watch(open, (standing) => {
  if (!standing) return;

  picked.value = [];
  ownSessions.clear();
  seen.clear();
  failure.value = "";
  unanswered.value = false;
  // Null until the road answers, so the list waits under the select's own skeleton instead of saying nobody is there.
  opening.value = props.messenger ? [] : null;
  roomSupervisorsView.value = props.canCallIn && !props.messenger ? { supervisors: [], candidates: [], standing: [], ownSession: false, ownerVoice: null } : null;

  const at = openings.value;

  void (async () => {
    const people = props.messenger ? Promise.resolve(null) : $fetch<PersonView[]>(`/api/rooms/${props.chatId}/let-in`, { query: { q: "" } }).catch(() => null);
    if (props.canCallIn) void readSupervisors(at);

    const found = await people;

    // What the roads answered stands only while this same opening still stands.
    if (at !== openings.value || !open.value) return;

    if (!props.messenger) {
      opening.value = found ?? [];

      for (const person of found ?? []) {
        const one = offerPerson(person, "");

        seen.set(one.value, one);
      }
    }
  })();
}, { immediate: true });
</script>
