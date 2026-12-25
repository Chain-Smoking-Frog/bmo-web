import { CORE_UNITS, consoleKey } from "./console-key";

// The one retry of a call to one of the platform's own units. The console sends such a unit its key as the bearer
// (`console-key.ts`); a unit still on a release that knows only its old token refuses the key with 401 or 403, and
// the call is then made once more, the same request, with the token that unit's `<NAME>_TOKEN` setting names. The
// old token is the answer's last word: a refusal under it stands, and there is no third try. A call that carries no
// key, a unit whose setting names no old token and a request whose body cannot be sent twice are made once, as they
// stand. Neither credential is ever written to a log. The transition goes away with the old tokens.

type Environment = Record<string, string | undefined>;

/** The statuses a unit answers a bearer it does not know with. */
const REFUSED = [401, 403];

/** The unit's old token, by its setting prefix, or null where its setting names none. */
export function oldTokenOf(name: string, environment: Environment = process.env): string | null {
  const token = environment[`${name}_TOKEN`]?.trim() ?? "";

  return token === "" ? null : token;
}

/** The platform unit whose address stands at the front of `url`, longest address first, or null where none does. */
function keyedUnitAt(url: string, environment: Environment): string | null {
  let found: { name: string; length: number } | null = null;

  for (const name of CORE_UNITS) {
    const address = (environment[`${name}_ADDRESS`]?.trim() ?? "").replace(/\/+$/, "");

    const stands = url === address || (url.startsWith(address) && /^[/?#]/.test(url.slice(address.length)));

    if (address === "" || !stands) continue;
    if (found === null || address.length > found.length) found = { name, length: address.length };
  }

  return found?.name ?? null;
}

/** What a call to `url` carrying `headers` is retried under: the unit and its old token, or null where the call is no
 * call under the console's key to a platform unit, or the unit has no old token to try. */
export function retryUnder(url: string, headers: Headers, environment: Environment = process.env): { name: string; token: string } | null {
  const key = consoleKey(environment);

  if (key === null || headers.get("authorization") !== `Bearer ${key}`) return null;

  const name = keyedUnitAt(url, environment);
  const token = name === null ? null : oldTokenOf(name, environment);

  return name === null || token === null || token === key ? null : { name, token };
}

// The units already said to have refused the key, so a process says it once per unit.
const said = new Set<string>();

/** Says, once per unit and process, that the key was refused and the old token tried. No credential is named. */
export function noteRetry(name: string): void {
  if (said.has(name)) return;

  said.add(name);
  console.warn(`${name} refused the console's key and was called again under its old token`);
}

/** Forgets the units said so far. For a test. */
export function forgetRetryNotes(): void {
  said.clear();
}

/** Whether a body can be sent a second time: none, or one held whole. A stream, once read, is gone. */
function replayable(body: RequestInit["body"]): boolean {
  if (body === undefined || body === null || typeof body === "string") return true;

  return !(body instanceof ReadableStream || Symbol.asyncIterator in body);
}

/** The most a body is held whole in this process to be sent again; a larger one, or one of no declared length, streams
 * on and is sent once. */
export const REPLAY_LIMIT_BYTES = 32 * 1024 * 1024;

/**
 * The body of a call handed on as the bytes it came as, held whole where the call may be made again under an old
 * token and the body is declared no larger than `REPLAY_LIMIT_BYTES`; the stream itself where it may not, so a large
 * upload is never held.
 */
export async function bodyToReplay(
  url: string,
  headers: Headers,
  stream: ReadableStream<Uint8Array> | undefined,
  declared: string | undefined
): Promise<ReadableStream<Uint8Array> | Uint8Array | undefined> {
  const length = declared === undefined || !/^\d+$/.test(declared.trim()) ? null : Number(declared);

  if (stream === undefined || length === null || length > REPLAY_LIMIT_BYTES || retryUnder(url, headers) === null) return stream;

  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Makes a call under the console's key and, where the unit refuses it 401 or 403 and has an old token, once more
 * under that token. `send` is the one place a request leaves; the request is handed to it as it stands for the first
 * try and with the bearer changed for the second.
 */
export async function withOldToken(
  input: string | URL | Request,
  init: RequestInit | undefined,
  send: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  const again = retryUnder(url, headers);

  if (again === null || !replayable(init?.body) || (input instanceof Request && input.bodyUsed)) return await send(input, init);

  const spare = input instanceof Request ? input.clone() : input;
  const first = await send(input, init);

  if (!REFUSED.includes(first.status)) return first;

  await first.body?.cancel().catch(() => undefined);
  noteRetry(again.name);
  headers.set("authorization", `Bearer ${again.token}`);

  return await send(spare, { ...init, headers });
}

/** What a socket opened to a unit tells its caller: each socket made, its opening, its frames and its end. */
export interface UpstreamListeners {
  socket(socket: WebSocket): void;
  open(socket: WebSocket): void;
  message(message: MessageEvent): void;
  close(close: CloseEvent): void;
}

/**
 * A socket to `target` with `headers`. Where the call goes under the console's key to a unit with an old token
 * (`base` is the address the call is made at) and the socket closes before it opened, it is opened once more under that
 * token: the refusal of an upgrade is not told apart from any other failure to open, so the one retry stands for
 * them all. The first socket's end is then no end the caller is told of.
 */
export function openUpstream(target: URL, headers: Headers, base: string, on: UpstreamListeners): void {
  // bun's WebSocket takes a `headers` option, but the checker reads the web platform's constructor, which takes protocols.
  const Socket = WebSocket as new (url: URL, options: string | string[] | Bun.WebSocketOptions) => WebSocket;
  const connect = (sent: Headers, left: { name: string; token: string } | null): void => {
    const socket = new Socket(target, { headers: Object.fromEntries(sent.entries()) });
    let opened = false;

    on.socket(socket);
    socket.addEventListener("open", () => {
      opened = true;
      on.open(socket);
    });
    socket.addEventListener("message", (message) => on.message(message));
    socket.addEventListener("close", (close) => {
      if (opened || left === null) {
        on.close(close);

        return;
      }

      noteRetry(left.name);

      const again = new Headers(sent);

      again.set("authorization", `Bearer ${left.token}`);
      connect(again, null);
    });
  };

  connect(headers, retryUnder(base, headers));
}
