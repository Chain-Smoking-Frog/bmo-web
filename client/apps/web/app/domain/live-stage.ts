import type { LiveState } from "./live-talk";
import type { LiveVoice } from "#shared/live-talk";
import type { HeardSound } from "#shared/room-shapes";
import type { Translate } from "#shared/wording";

// The bars of a live talk's stage (docs/web.md, 「Live talk」), each from nought to one, mirrored about the middle so
// the low pitches a voice lives in stand at the centre.

/** How many of the spectrum's lowest bins stand on each side. */
export const STAGE_BINS = 24;

export function stageBars(spectrum: Uint8Array | null, still: boolean): number[] {
  const side = Array.from({ length: STAGE_BINS }, (_, at) => {
    // Falls from the middle to the ends.
    const shape = 1 - at / STAGE_BINS;

    if (still) return 0.4 * shape;

    return (spectrum?.[at] ?? 0) / 255;
  });

  return [...side.toReversed(), ...side];
}

/** The icon, movement and word key a talk's state is shown with; a talk not yet on is opening its microphone. */
export function stateFace(state: LiveState): { icon: string; moves: string; words: string } {
  if (state === "listening") return { icon: "i-material-symbols-mic", moves: "motion-safe:animate-pulse", words: "room.status.live_listening" };
  if (state === "speaking") return { icon: "i-material-symbols-volume-up", moves: "motion-safe:animate-pulse", words: "room.status.live_speaking" };

  return { icon: "i-material-symbols-progress-activity", moves: "motion-safe:animate-spin", words: "room.status.live_opening" };
}

/** The name a line of a talk stands under, from what the talk tells of its voice and what its message holds; `sender`
 * where neither tells of a voice. */
export function lineName(t: Translate, sender: string, voice: LiveVoice | undefined, kept: { heardSpeaker?: string; heardUnknown?: number } = {}): string {
  const speaker = voice?.speaker ?? kept.heardSpeaker;

  if (speaker !== undefined) return speaker;
  if (voice === undefined && kept.heardUnknown === undefined) return sender;

  const unknown = voice?.unknown ?? kept.heardUnknown;

  // A voice may be settled before the part that numbers it is kept.
  if (voice?.settled === false || unknown === undefined) return t("room.label.live_analysing");

  return t("room.label.heard_unknown", { number: unknown });
}

/** The name the words last said stand under: words no message keeps yet, of no voice told, are still being told apart. */
export function spokenName(t: Translate, sender: string, voice: LiveVoice | undefined, messageId: string | undefined, kept?: { heardSpeaker?: string; heardUnknown?: number }): string {
  if (voice === undefined && messageId === undefined) return t("room.label.live_analysing");

  return lineName(t, sender, voice, kept);
}

// The voice engine's codes for what is heard, each with the pack's key.
const SOUND_WORDS: Readonly<Record<string, string>> = {
  shout: "room.label.sound_shout",
  laugh: "room.label.sound_laugh",
  cry: "room.label.sound_cry",
  sigh: "room.label.sound_sigh",
  sing: "room.label.sound_sing",
  hum: "room.label.sound_hum",
  whistle: "room.label.sound_whistle",
  snore: "room.label.sound_snore",
  cough: "room.label.sound_cough",
  sneeze: "room.label.sound_sneeze",
  breath: "room.label.sound_breath",
  footsteps: "room.label.sound_footsteps",
  eat: "room.label.sound_eat",
  clap: "room.label.sound_clap",
  crowd: "room.label.sound_crowd",
  dog: "room.label.sound_dog",
  cat: "room.label.sound_cat",
  bird: "room.label.sound_bird",
  insect: "room.label.sound_insect",
  animal: "room.label.sound_animal",
  music: "room.label.sound_music",
  wind: "room.label.sound_wind",
  thunder: "room.label.sound_thunder",
  rain: "room.label.sound_rain",
  water: "room.label.sound_water",
  fire: "room.label.sound_fire",
  vehicle: "room.label.sound_vehicle",
  motorcycle: "room.label.sound_motorcycle",
  train: "room.label.sound_train",
  aircraft: "room.label.sound_aircraft",
  engine: "room.label.sound_engine",
  door: "room.label.sound_door",
  knock: "room.label.sound_knock",
  dishes: "room.label.sound_dishes",
  appliance: "room.label.sound_appliance",
  typing: "room.label.sound_typing",
  writing: "room.label.sound_writing",
  alarm: "room.label.sound_alarm",
  ring: "room.label.sound_ring",
  bell: "room.label.sound_bell",
  siren: "room.label.sound_siren",
  clock: "room.label.sound_clock",
  tool: "room.label.sound_tool",
  gunshot: "room.label.sound_gunshot",
  glass: "room.label.sound_glass",
  wood: "room.label.sound_wood",
  impact: "room.label.sound_impact",
  noise: "room.label.sound_noise",
  media: "room.label.sound_media",
  other: "room.label.sound_other"
};

/** What a sound that is no speech stands as, by the codes of what was heard in it. */
export function soundName(t: Translate, sounds: readonly HeardSound[]): string {
  const names = [...new Set(sounds.map((sound) => sound.code))].map((code) => (Object.hasOwn(SOUND_WORDS, code) ? t(SOUND_WORDS[code]!) : code));

  return t("room.label.sound", { name: names.join(", ") });
}
