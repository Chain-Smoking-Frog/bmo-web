<template>
  <!-- A group room opened in the console (docs/web.md, the room screen's section on opening a room and letting people
       in): its name, and in one picker the people, organisations and agents it opens with, the rows drawn as every
       room picker draws them (`~/domain/room-choices`). The reader's own BMO stands chosen, and only the reader who
       may change a room's supervisors may take it away or choose others. One press opens the room with all of them;
       a refusal of the whole, a reader with no BMO of their own among them, is said under the fields and nothing is
       made, and the people the room could not let in are named with why in a notice that stands until it is read. -->
  <SettingsDialog :key="openings" v-model:open="open" :title="$t('room.title.room_open')" :dirty="changes">
    <form id="room-open-form" class="flex min-w-0 flex-col gap-3" @submit.prevent="void make()">
      <UFormField :label="$t('room.label.room_open_title')" name="title">
        <UInput v-model="title" class="w-full" :maxlength="ROOM_TITLE_LIMIT" autofocus />
      </UFormField>
      <UFormField :label="$t('members.label.choice')" name="choice">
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
      <p v-if="failure !== ''" role="alert" class="text-sm text-error" data-room-open-failure>{{ failure }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" @click="close()" />
      <UButton type="submit" form="room-open-form" :label="$t('room.action.room_open')" :disabled="title.trim() === '' || busy" :loading="busy" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useIsland } from "bmo-ui/app/domain/island";
import { useOpenings } from "bmo-ui/app/domain/openings";

import { AGENT_CHOICE, PERSON_CHOICE, UNIT_CHOICE, choiceMatches, chosenOf, headedChoices, useRoomChoices } from "~/domain/room-choices";
import { sameValue } from "~/domain/form-values";
import { ROOM_TITLE_LIMIT } from "#shared/config";

import type { RoomChoice, RoomChoiceHeading } from "~/domain/room-choices";
import type { PersonView, UnitChoice } from "#shared/people";
import type { RoomAdded, RoomOpenMiss, RoomOpenSupervisor } from "#shared/types";

const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ added: [room: RoomAdded] }>();

const { t } = useI18n();
const island = useIsland(t);
const { offerPerson, offerUnit, offerAgent } = useRoomChoices();

const title = ref("");
const picked = ref<string[]>([]);
const busy = ref(false);
const failure = ref("");

// The people the reader may open the room with, the whole of their company read as the dialog opens; null until the
// road answers, so the list waits under the select's skeleton instead of saying nobody is there.
const opening = ref<PersonView[] | null>(null);
// The agents the reader may name, each saying whether it stands chosen and whether the reader may take it away.
const agents = ref<RoomOpenSupervisor[] | null>(null);
// The agents that stand chosen as the roads answer, none until they have.
const chosenByDefault = computed<string[]>(() => (agents.value ?? []).filter((agent) => agent.chosen).map((agent) => `${AGENT_CHOICE}${agent.name}`));

// Mounted afresh at each opening, and closing asks first while the dialog holds a name or a choice not yet made; the
// agents chosen by default are no change of the reader's until the choice moves off them.
const openings = useOpenings(() => open.value);
const changes = useOpenedWith(() => [title.value, pickedChange()], { open });

// What the choice stands for in the snapshot: nothing while it is the agents chosen by default, and a word of its own
// where the reader took every one of them away, which an empty list would read as nothing.
function pickedChange(): string[] | string {
  if (sameValue(picked.value, chosenByDefault.value)) return [];

  return picked.value.length === 0 ? "none" : picked.value;
}

// Everything a search found since the dialog opened, so the field goes on naming what was chosen once the list closes.
const seen = new Map<string, RoomChoice>();
const chosen = computed<RoomChoice[]>(() => picked.value.flatMap((value) => seen.get(value) ?? []));
const waitingForList = computed<boolean>(() => opening.value === null || agents.value === null);

// An agent as the picker offers it, one the reader may not take away standing disabled where it is chosen.
function offeredAgent(agent: RoomOpenSupervisor): RoomChoice {
  return offerAgent(agent, "", agent.fixed);
}

function offeredAgents(words: string): RoomChoice[] {
  return (agents.value ?? []).filter((agent) => choiceMatches(agent, words)).map(offeredAgent);
}

// The rows grouped under their headings.
function grouped(people: RoomChoice[], units: RoomChoice[], found: RoomChoice[]): (RoomChoice | RoomChoiceHeading)[] {
  const groups = [
    { label: t("members.label.person"), items: people },
    { label: t("members.label.unit"), items: units },
    { label: t("room.label.supervisors"), items: found }
  ];

  for (const one of groups.flatMap((group) => group.items)) seen.set(one.value, one);

  return headedChoices(groups);
}

const listed = computed<(RoomChoice | RoomChoiceHeading)[]>(() =>
  grouped((opening.value ?? []).map((person) => offerPerson(person, "")), [], offeredAgents(""))
);

async function findChoices(words: string): Promise<(RoomChoice | RoomChoiceHeading)[]> {
  const [people, units] = await Promise.all([
    $fetch<PersonView[]>("/api/rooms/open-people", { query: { q: words } }),
    $fetch<UnitChoice[]>("/api/people/units", { query: { q: words } }).catch(() => [])
  ]);

  return grouped(
    people.map((person) => offerPerson(person, words)),
    units.map((unit) => offerUnit(unit, words)),
    offeredAgents(words)
  );
}

// The people a room could not let in, one line for each reason with everyone it kept out, so the few lines the notice
// shows name them all.
function missedLines(missed: readonly RoomOpenMiss[]): string {
  const byReason = Map.groupBy(missed, (one) => one.reason);

  return [...byReason].map(([reason, people]) => t("room.message.room_open_missed_one", { names: people.map((one) => one.name).join(", "), reason })).join("\n");
}

async function make(): Promise<void> {
  busy.value = true;
  failure.value = "";

  try {
    const room = await $fetch<RoomAdded>("/api/rooms", {
      method: "POST",
      body: {
        title: title.value.trim(),
        accounts: chosenOf(picked.value, PERSON_CHOICE),
        units: chosenOf(picked.value, UNIT_CHOICE).map(Number),
        supervisors: chosenOf(picked.value, AGENT_CHOICE)
      }
    });

    // The room stands; anyone it could not let in is named with why, and the notice stays until it is read.
    if (room.missed !== undefined && room.missed.length > 0) {
      island.say({
        key: `room-open-missed:${room.chatId}`,
        tone: "warning",
        title: t("room.message.room_open_missed", { count: room.missed.length }),
        description: missedLines(room.missed),
        duration: null
      });
    }

    open.value = false;
    emit("added", room);
  } catch (error) {
    failure.value = failureText(error, t("room.error.open_failed"));
  } finally {
    busy.value = false;
  }
}

// Each opening starts empty but for the agents that stand chosen, and reads the people and agents afresh.
watch(
  open,
  (standing) => {
    if (!standing) return;

    title.value = "";
    picked.value = [];
    seen.clear();
    failure.value = "";
    opening.value = null;
    agents.value = null;

    const at = openings.value;

    void (async () => {
      const [people, offered] = await Promise.all([
        $fetch<PersonView[]>("/api/rooms/open-people", { query: { q: "" } }).catch(() => []),
        $fetch<RoomOpenSupervisor[]>("/api/rooms/open-supervisors").catch(() => [])
      ]);

      // What the roads answered stands only while this same opening still stands.
      if (at !== openings.value || !open.value) return;

      opening.value = people;
      agents.value = offered;
      for (const one of listed.value) if ("value" in one) seen.set(one.value, one);
      picked.value = chosenByDefault.value;
    })();
  },
  { immediate: true }
);
</script>
