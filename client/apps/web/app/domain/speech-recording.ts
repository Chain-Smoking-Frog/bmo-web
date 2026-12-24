import { keptAudioChoice } from "./audio-devices";
import { microphoneAsked } from "./live-talk-device";

// A few seconds of the chosen microphone as the 16 kHz mono WAV a hearing service is tried with.

const RATE = 16_000;

export interface SpeechRecording {
  /** Ends it and answers the WAV in base64. */
  stop: () => Promise<string>;
  /** Lets the microphone go with nothing kept. */
  cancel: () => void;
}

export async function startSpeechRecording(): Promise<SpeechRecording> {
  const stream = await navigator.mediaDevices.getUserMedia(microphoneAsked(keptAudioChoice().input));
  const release = (): void => {
    for (const track of stream.getTracks()) track.stop();
  };
  let recorder: MediaRecorder;
  const parts: Blob[] = [];

  try {
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (event) => parts.push(event.data);
    recorder.start();
  } catch (error) {
    release();
    throw error;
  }

  return {
    async stop(): Promise<string> {
      try {
        await new Promise<void>((done) => {
          recorder.onstop = () => done();
          recorder.stop();
        });
      } finally {
        release();
      }

      return await wavOf(new Blob(parts, { type: recorder.mimeType }));
    },
    cancel(): void {
      if (recorder.state !== "inactive") recorder.stop();

      release();
    }
  };
}

async function wavOf(recorded: Blob): Promise<string> {
  const context = new AudioContext();

  try {
    const sound = await context.decodeAudioData(await recorded.arrayBuffer());
    const resampled = new OfflineAudioContext(1, Math.ceil(sound.duration * RATE), RATE);
    const source = resampled.createBufferSource();

    source.buffer = sound;
    source.connect(resampled.destination);
    source.start();

    const rendered = await resampled.startRendering();
    const { utils } = await import("@ricky0123/vad-web");

    // Format 1 is integer samples, sixteen bits of them.
    return utils.arrayBufferToBase64(utils.encodeWAV(rendered.getChannelData(0), 1, RATE, 1, 16));
  } finally {
    void context.close();
  }
}
