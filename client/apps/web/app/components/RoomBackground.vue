<template>
  <!-- What is under way for this room, for the administrator and whoever governs the room (docs/web.md, the room
       screen's list of what is under way): a watch, a reminder or a call an agent left running, a supervisor's
       background subagent or shell command, and a job the room launched, read as the screen opens, every minute, at
       each opening and as the agency says background work or a job of the room began, changed or ended. It stands
       nowhere while nothing is under way. On a wide screen it is a button with how many, opening the list over it,
       however short the bar stands; on a narrow screen the room's menu opens the list, as a drawer from the screen's
       foot, so the bar keeps room for the room's name. Where the last of it ends while the list stands open, the
       list closes and keeps what it showed until it is off the screen. Each line's stop asks first and is said once it lands, and what a line wrote opens in a dialog of its
       own, which stays while the list closes. -->
  <template v-if="shown !== null">
    <UPopover v-if="!narrow" v-model:open="open" :content="{ align: 'end' }">
      <UTooltip :text="$t('room.label.background')">
        <UButton
          icon="i-material-symbols-pending-actions"
          color="neutral"
          variant="ghost"
          :aria-label="$t('room.aria.background_open', { n: countText(shown.length) })"
          data-room-background
        >
          <RollingNumber :value="shown.length" :text="countText(shown.length)" class="text-sm tabular-nums" />
        </UButton>
      </UTooltip>

      <template #content>
        <RoomBackgroundList :calls="shown" :stopping="stopping" @stop="(call) => void stop(call)" @output="showOutput" @leave="open = false" />
      </template>
    </UPopover>
    <UDrawer v-else v-model:open="open" :title="$t('room.label.background')">
      <template #body>
        <RoomBackgroundList :calls="shown" :stopping="stopping" @stop="(call) => void stop(call)" @output="showOutput" @leave="open = false" />
      </template>
    </UDrawer>
  </template>
  <RoomBackgroundOutput v-model:open="outputOpen" :chat-id="props.chatId" :call="outputOf" />
</template>

<script setup lang="ts">
import { useHeldWhileClosing } from "bmo-ui/app/domain/closing";
import { useIsland } from "bmo-ui/app/domain/island";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { useNowSeconds } from "bmo-ui/app/domain/time";

import { useConfirm } from "~/domain/confirm";
import { useLiveRefresh } from "~/domain/events";
import { countText } from "~/domain/numbers";
import { lineRoute, provideBackgroundClock, stopQuestion, stoppedNotice } from "~/domain/room-background";

import type { BackgroundCall, BackgroundStopped, BackgroundView } from "#shared/types";

interface Props {
  chatId: number;
}

const props = defineProps<Props>();

const calls = ref<BackgroundCall[]>([]);
// Whether the list stands open; the room's menu opens it on a narrow screen.
const open = defineModel<boolean>("open", { default: false });
// How many are under way, for the room's menu that stands the entry on a narrow screen.
const count = defineModel<number>("count", { default: 0 });
const narrow = useNarrow();
const { t } = useI18n();
const island = useIsland(t);
const confirm = useConfirm();
// What the list draws: what is under way now, and, once the last of it ended, what it last showed for as long as the
// list can still be seen closing.
const shown = useHeldWhileClosing(() => (calls.value.length > 0 ? calls.value : null));

// The second the lines' times are read against, moved on each second while the screen stands, since a time under a
// minute is said to the second.
const { now } = useNowSeconds(1_000);

provideBackgroundClock(now);

// Nothing left under way closes the list, rather than taking it off the screen under the reader.
watch(calls, (now) => {
  if (now.length === 0) open.value = false;
});

// How often the list is read again while the screen stands.
const EVERY_MS = 60_000;

async function read(): Promise<void> {
  try {
    calls.value = (await $fetch<BackgroundView>(`/api/rooms/${props.chatId}/background`)).calls;
  } catch {
    calls.value = [];
  }

  count.value = calls.value.length;
}

// The line whose stop is under way.
const stopping = ref<string | null>(null);

// A stop asks first, naming the line and, where it ends the supervisor's program, that every background task of that
// supervisor ends with it; once it lands it says what ended and the list is read again.
async function stop(call: BackgroundCall): Promise<void> {
  if (stopping.value !== null || !(await confirm(stopQuestion(call, t)))) return;

  stopping.value = call.id;

  try {
    const stopped = await $fetch<BackgroundStopped>(lineRoute(props.chatId, call, "stop"), { method: "POST" });
    const notice = stoppedNotice(call, stopped, t);

    island.say({ tone: "success", title: notice.title, description: notice.description });
  } catch (error) {
    island.fail(error, t("room.error.background_stop_failed"));
  } finally {
    stopping.value = null;
    await read();
  }
}

// The line whose output stands, kept once its dialog closes so what it shows stays while it goes.
const outputOf = ref<BackgroundCall | null>(null);
const outputOpen = ref(false);

// On a narrow screen the output's drawer takes the list's drawer's place, since one drawer stands at a time.
function showOutput(call: BackgroundCall): void {
  if (narrow.value) open.value = false;

  outputOf.value = call;
  outputOpen.value = true;
}

let timer: ReturnType<typeof setInterval> | null = null;

onMounted(() => {
  void read();
  timer = setInterval(() => void read(), EVERY_MS);
});

onBeforeUnmount(() => {
  if (timer !== null) clearInterval(timer);
});

// Background work of this room beginning or ending is told by the agency, so the list stands it from the round's end
// and lets it go as it ends; a job of the room starting, changing or ending is told the same way, so the wait it
// begins or ends stands on its line with no reload. The tool host tells nothing, so its calls wait on the minute's
// read.
useLiveRefresh(() => void read(), { on: ["agency-background", "worker-run"], where: (event) => event.chatId === props.chatId });

// A room changed under the same screen reads its own list; an opened list is read afresh.
watch(() => props.chatId, () => void read());
watch(open, (now) => {
  if (now) void read();
});
</script>
