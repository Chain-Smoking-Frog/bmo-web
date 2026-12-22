// The hearing and speech services of a live talk as the console's routes answer them (docs/web.md, 「Live talk」), in
// the voice engine's own shape.

export type SpeechKind = "hearing" | "speech";

/** A form a service is registered by. */
export interface SpeechProvider {
  key: string;
  name: string;
  offers: { kind: SpeechKind; model: string | null }[];
  address: string | null;
  keyNeeded: boolean;
}

/** A registered service. A platform one answered to a person carries no address, voice, everyone or people. */
export interface SpeechService {
  id: number;
  kind: SpeechKind;
  provider: string;
  label: string;
  model: string;
  address?: string;
  voice?: string;
  everyone?: boolean;
  people?: string[];
  mine: boolean;
  keyName: string;
  keyHeld: boolean;
}

/** What a trial gave: the milliseconds, and the words heard or the line said as a WAV in base64. */
export interface SpeechServiceTested {
  ms: number;
  text?: string;
  sound?: string;
}
