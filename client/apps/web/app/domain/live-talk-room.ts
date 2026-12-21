import { useIsland } from "bmo-ui/app/domain/island";

import { liveTalkingState } from "./briefing";
import { LiveTalk } from "./live-talk";
import { openTalkDevice, talkRoad } from "./live-talk-device";
import { appUrl } from "./urls";

import type { Captions, LiveState, LiveTimes, SaidMessage, TalkFailure } from "./live-talk";
import type { TalkTaps } from "./live-talk-device";
import type { Translate } from "#shared/wording";

// The live talk of one room's screen, closed as the screen goes (docs/web.md, 「Live talk」).
export function useLiveTalk(chatId: number, t: Translate) {
  const state = ref<LiveState>("off");
  const opening = ref(false);
  const times = ref<LiveTimes | null>(null);
  const captions = ref<Captions>({ person: "", agent: "" });
  const taps = shallowRef<TalkTaps | null>(null);
  const island = useIsland(t);
  const talking = liveTalkingState();

  const said: Record<TalkFailure, () => string> = {
    open: () => t("room.error.live_mic_failed"),
    mic: () => t("room.error.live_mic_failed"),
    turn: () => t("room.error.live_turn_failed"),
    answer: () => t("room.error.live_answer_failed"),
    voice: () => t("room.error.live_voice_failed")
  };

  let microphone = "";
  const road = talkRoad(chatId, () => microphone);
  const talk = new LiveTalk({
    async open(handlers) {
      const opened = await openTalkDevice(handlers, appUrl("/live-talk/"), road.turnEnd);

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
    failed: (what, error) => {
      console.warn("live talk:", error);
      void island.fail(new Error(said[what]()), said[what]());
    }
  });

  async function start(): Promise<void> {
    opening.value = true;

    try {
      await talk.start();
    } finally {
      opening.value = false;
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

  onScopeDispose(() => talk.stop());

  return { state, opening, times, captions, taps, toggle, stop: () => talk.stop(), heard: (messages: SaidMessage[]) => talk.heard(messages) };
}
