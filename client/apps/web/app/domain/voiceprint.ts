import { microphoneAsked } from "./live-talk-device";

// Recording the sentences a voice print is made from (docs/web.md, 「Settings」, the voice section): the live talk's
// own microphone and voice detector, and only the stretches of speech kept, joined into one 16 kHz mono 16-bit WAV.

const SAMPLE_RATE = 16_000;
// Recording stops by itself at this many seconds of speech, under the voice engine's own longest sound.
export const ENROL_STOP_SECONDS = 50;
// The speech from which the recording may be saved. The voice engine judges the length and refuses a short one.
export const ENROL_ENOUGH_SECONDS = 12;

/** The pieces of speech joined end to end into one run of samples. */
export function joinSamples(parts: readonly Float32Array[]): Float32Array {
  const joined = new Float32Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;

  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }

  return joined;
}

/** How many seconds a run of 16 kHz samples lasts. */
export function secondsOf(samples: number): number {
  return samples / SAMPLE_RATE;
}

export interface VoiceRecording {
  // Ends the recording and answers what was spoken as a WAV.
  finish: () => Promise<Blob>;
  // Ends it and keeps nothing.
  cancel: () => void;
}

/** Opens the microphone and keeps what is spoken, telling the seconds of speech so far at each piece. */
export async function recordVoice(assets: string, progress: (seconds: number) => void, full: () => void): Promise<VoiceRecording> {
  const asked = navigator.mediaDevices.getUserMedia(microphoneAsked());
  const context = new AudioContext();
  let stream: MediaStream | null = null;
  const release = (): void => {
    for (const track of stream?.getTracks() ?? []) track.stop();

    void context.close();
  };

  try {
    stream = await asked;

    const { MicVAD, utils } = await import("@ricky0123/vad-web");
    const given = stream;
    const parts: Float32Array[] = [];
    let total = 0;
    const vad = await MicVAD.new({
      model: "v5",
      baseAssetPath: assets,
      onnxWASMBasePath: assets,
      ortConfig: (ort) => {
        ort.env.wasm.numThreads = 1;
        ort.env.logLevel = "error";
      },
      audioContext: context,
      getStream: async () => given,
      pauseStream: async () => {},
      resumeStream: async () => given,
      onSpeechEnd: (audio) => {
        parts.push(audio);
        total += audio.length;
        progress(secondsOf(total));

        if (secondsOf(total) >= ENROL_STOP_SECONDS) full();
      }
    });

    await vad.start();

    const stop = async (): Promise<void> => {
      await vad.destroy();
      release();
    };

    return {
      finish: async () => {
        await stop();

        return new Blob([utils.encodeWAV(joinSamples(parts), 1, SAMPLE_RATE, 1, 16)], { type: "audio/wav" });
      },
      cancel: () => void stop()
    };
  } catch (error) {
    release();

    throw error;
  }
}
