import type { LiveState } from "./live-talk";

// The bars of a live talk's stage (docs/web.md, 「Live talk」), each from nought to one, mirrored about the middle so
// the low pitches a voice lives in stand at the centre.

/** How many of the spectrum's lowest bins stand on each side. */
export const STAGE_BINS = 24;

const BREATH_MS = 1_800;

export function stageBars(state: LiveState, spectrum: Uint8Array | null, now: number, still: boolean): number[] {
  const side = Array.from({ length: STAGE_BINS }, (_, at) => {
    // Falls from the middle to the ends.
    const shape = 1 - at / STAGE_BINS;

    if (still) return 0.4 * shape;

    const heard = (spectrum?.[at] ?? 0) / 255;

    if (state === "thinking") return Math.max(heard, (0.08 + 0.07 * Math.sin((now / BREATH_MS) * 2 * Math.PI)) * shape);

    return heard;
  });

  return [...side.toReversed(), ...side];
}
