import { useIsland } from "bmo-ui/app/domain/island";

import { liveTalkingState } from "./briefing";
import { speakerChoosable, useAudioChoice } from "./audio-devices";
import { faultOf } from "./live-microphone";
import { LiveTalk, serviceFailureText } from "./live-talk";
import { openTalkDevice, talkRoad } from "./live-talk-device";
import { appUrl } from "./urls";

import type { MicrophoneFault } from "./live-microphone";
import type { Captions, LiveState, LiveTimes, SaidMessage, TalkFailure } from "./live-talk";
import type { TalkTaps } from "./live-talk-device";
import type { TurnWaits } from "./live-turn-end";
import type { Translate } from "#shared/wording";

// The live talk of one room's screen, closed as the screen goes (docs/web.md, 「Live talk」).
export function useLiveTalk(chatId: number, t: Translate, waits: () => TurnWaits | undefined) {
  const state = ref<LiveState>("off");
  const opening = ref(false);
  const times = ref<LiveTimes | null>(null);
  const captions = ref<Captions>({ person: "", agent: "" });
  const taps = shallowRef<TalkTaps | null>(null);
  const island = useIsland(t);
  const talking = liveTalkingState();
  const { choice, keep } = useAudioChoice();
  const choosable = ref(false);

  const unheard: Record<MicrophoneFault, () => string> = {
    denied: () => t("room.error.voice_denied"),
    absent: () => t("room.error.live_mic_absent"),
    busy: () => t("room.error.live_mic_busy"),
    shut: () => t("room.error.live_sound_shut"),
    silent: () => t("room.error.live_mic_silent"),
    failed: () => t("room.error.live_mic_failed")
  };
  const said: Record<Exclude<TalkFailure, "open" | "mic">, () => string> = {
    turn: () => t("room.error.live_turn_failed"),
    answer: () => t("room.error.live_answer_failed"),
    voice: () => t("room.error.live_voice_failed")
  };

  const notice = `live-talk:${chatId}`;
  let microphone = "";
  const road = talkRoad(chatId, () => microphone);
  const talk = new LiveTalk({
    async open(handlers) {
      const opened = await openTalkDevice(handlers, appUrl("/live-talk/"), road.turnEnd, road.report, waits());

      taps.value = opened.taps;
      microphone = opened.microphone;

      return opened;
    },
    road,
    now: Date.now,
    changed: (next) => {
      state.value = next;
      talking.value = next !== "off";

      if (next === "off") {
        times.value = null;
        taps.value = null;
      }
    },
    timed: (next) => (times.value = next),
    caption: (next) => (captions.value = next),
    failed: (what, error, reason) => {
      console.warn("live talk:", error, reason ?? "");

      if (what === "open" || what === "mic") cannotListen(faultOf(error));
      else {
        const sentence = serviceFailureText(t, what, reason) ?? said[what]();

        void island.fail(new Error(sentence), sentence);
      }
    }
  });

  function cannotListen(fault: MicrophoneFault): void {
    // The speaker switch stands only while talking, so a mode that could not listen would have no way off.
    if (fault !== "denied" && choice.value.speaker) keep({ speaker: false });

    island.say({
      key: notice,
      tone: "error",
      title: unheard[fault](),
      duration: null,
      actions: [{ label: t("room.action.live_reopen"), press: () => (state.value === "off" && !opening.value ? start() : undefined) }]
    });
  }

  // Only the newest start says when the opening is over: one it replaced settles later or earlier.
  let starts = 0;

  async function start(): Promise<void> {
    const mine = ++starts;

    island.settle(notice);
    opening.value = true;

    try {
      await talk.start();
    } finally {
      if (mine === starts) opening.value = false;
    }
  }

  function toggle(): void {
    if (state.value === "off" && !opening.value) {
      void start();
    } else {
      talk.stop();
      opening.value = false;
    }
  }

  // Opening the microphone fixes its echo cancellation, so a change while talking opens the talk again.
  function toggleSpeaker(): void {
    keep({ speaker: !choice.value.speaker });

    if (state.value === "off" && !opening.value) return;

    talk.stop();
    opening.value = false;
    void start();
  }

  onMounted(() => (choosable.value = speakerChoosable()));
  onScopeDispose(() => {
    talk.stop();
    island.settle(notice);
  });

  const speaker = computed(() => (choosable.value ? choice.value.speaker : null));

  return { state, opening, speaker, toggleSpeaker, times, captions, taps, toggle, stop: () => talk.stop(), heard: (messages: SaidMessage[]) => talk.heard(messages) };
}
