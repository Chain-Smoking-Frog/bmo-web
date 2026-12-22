import type { LiveSocketEvent, LiveSocketWord } from "#shared/live-talk";

// The socket of one live talk as the browser holds it (docs/web.md, 「The live talk's socket」): it is opened again
// where it breaks, and sound no part has answered yet is sent again first.

export interface TalkSocket {
  send: (data: string | ArrayBuffer) => void;
  close: () => void;
  onopen: (() => void) | null;
  onmessage: ((message: { data: unknown }) => void) | null;
  onclose: ((closed: { code: number }) => void) | null;
}

/** A browser's socket to `url`, as a talk holds it. */
export function talkSocket(url: string): TalkSocket {
  const socket = new WebSocket(url);
  const held: TalkSocket = { send: (data) => socket.send(data), close: () => socket.close(), onopen: null, onmessage: null, onclose: null };

  socket.onopen = () => held.onopen?.();
  socket.onmessage = (message) => held.onmessage?.(message);
  socket.onclose = (closed) => held.onclose?.(closed);

  return held;
}

export interface LinkDeps {
  socket: () => TalkSocket;
  after: (ms: number, run: () => void) => () => void;
  event: (event: LiveSocketEvent) => void;
  // The talk cannot be carried on; `code` where the console's server said why.
  lost: (code: string | undefined) => void;
}

const bytesOf = (samples: Int16Array): ArrayBuffer => new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength).slice().buffer;

const REFUSED = 1008;
const RETRIES = 4;
const RETRY_MS = 1_000;
// A socket that stood this long starts the count of retries again: `ready` alone does not say the hearing goes on.
export const LIVE_STOOD_MS = 10_000;

export class LiveLink {
  private socket: TalkSocket | null = null;
  private standing = false;
  private closed = false;
  // The sound not yet answered by a part, `from` the sample of this socket its first one is.
  private held: Int16Array[] = [];
  private from = 0;
  private unsent: LiveSocketWord[] = [];
  private paused = false;
  private tries = 0;
  private refusal: string | undefined;
  private calledOff: (() => void) | null = null;
  private stood: (() => void) | null = null;

  constructor(private readonly deps: LinkDeps) {
    this.connect();
  }

  /** The samples sent on this socket. */
  get sent(): number {
    return this.held.reduce((sum, one) => sum + one.length, this.from);
  }

  sound(samples: Int16Array): void {
    this.held.push(samples);

    if (this.standing) this.socket!.send(bytesOf(samples));
  }

  word(word: LiveSocketWord): void {
    if (word.type === "pause" || word.type === "resume") this.paused = word.type === "pause";

    if (this.standing) this.socket!.send(JSON.stringify(word));
    else if (word.type !== "pause" && word.type !== "resume") this.unsent.push(word);
  }

  /** Nothing of what was sent is waited for any more. */
  forget(): void {
    this.drop(this.sent);
  }

  close(): void {
    this.closed = true;
    this.calledOff?.();
    this.stood?.();
    this.socket?.close();
    this.socket = null;
    this.standing = false;
  }

  private drop(to: number): void {
    while (this.held.length > 0 && this.from < to) {
      const first = this.held[0]!;
      const taken = Math.min(first.length, to - this.from);

      if (taken === first.length) this.held.shift();
      else this.held[0] = first.slice(taken);

      this.from += taken;
    }
  }

  private connect(): void {
    const socket = this.deps.socket();

    this.socket = socket;
    this.refusal = undefined;

    socket.onopen = () => {
      if (this.socket !== socket) return;

      this.standing = true;
      // What was said of the agent's voice goes first, so that the part cut from the sound takes it.
      for (const word of this.unsent.splice(0)) socket.send(JSON.stringify(word));
      for (const samples of this.held) socket.send(bytesOf(samples));
      if (this.paused) socket.send(JSON.stringify({ type: "pause" }));
    };
    socket.onmessage = (message) => {
      if (this.socket !== socket) return;

      const event = JSON.parse(String(message.data)) as LiveSocketEvent;

      if (event.type === "ready") this.stood = this.deps.after(LIVE_STOOD_MS, () => (this.tries = 0));
      if (event.type === "failed") this.refusal = event.code;
      if ((event.type === "part" || event.type === "failed") && event.to !== undefined) this.drop(event.to);

      this.deps.event(event);
    };
    socket.onclose = ({ code }) => {
      if (this.socket !== socket || this.closed) return;

      this.standing = false;
      this.stood?.();
      // A new socket counts its samples from the first one it is sent.
      this.from = 0;

      if (code === REFUSED || this.refusal === "unavailable" || this.tries >= RETRIES) {
        this.closed = true;
        this.deps.lost(this.refusal);

        return;
      }

      this.calledOff = this.deps.after(RETRY_MS * ++this.tries, () => this.connect());
    };
  }
}
