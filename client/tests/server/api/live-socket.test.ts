import { afterAll, describe, expect, test } from "bun:test";

import "../../support/nitro";
import { globalsRestoredAfter } from "../../support/globals";
import { dirname } from "node:path";

import { createApp, createRouter, defineEventHandler, sealSession } from "h3";

import { signIn } from "../../../apps/web/server/utils/account-service";
import { forgetSectionAccess } from "../../../apps/web/server/utils/section-access";
import { wordingIn } from "../../../apps/web/shared/wording";
import { standInAccountService } from "../../support/account-service";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

import type { Server, WebSocketHandler } from "bun";

// A live talk's socket (docs/web.md, 「The live talk's socket」): who it opens for, and each part and other sound the
// hearing stream tells cut from the browser's sound and kept by the receiver, in the order told.

const ROOM = -32;
const SESSION = { name: "nuxt-session", password: "live-socket-test-password-0123456789" };

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["defineNitroPlugin", "useRuntimeConfig"]);
globals.defineNitroPlugin = (plugin: unknown) => plugin;
globals.useRuntimeConfig = () => ({ app: { baseURL: "/" }, session: SESSION });

await scratchWebDatabase();

const accounts = standInAccountService({ users: [{ id: 1, name: "tester", password: "a password", administrator: true }, { id: 7, name: "member", password: "a password" }] });

process.env.WEB_SERVER_ADDRESS = accounts.address;
process.env.WEB_SERVER_TOKEN = accounts.token;

// Whose private room the room is.
let privateOf: number | null = 1;
// Refusals still to be answered with `no-talk`.
let lost = 0;
const parts: FormData[] = [];
const sounds: FormData[] = [];
const talks: { method: string; body: unknown }[] = [];
let nextMessage = 40;
// What the receiver was told, in the order it arrived.
const told: string[][] = [];
let slow = false;

const receiver = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;

    if (path === `/rooms/${ROOM}`) return answer({ id: ROOM, title: null, privateOf, sealed: false, senders: [] });
    if (path === `/rooms/${ROOM}/own-room`) return answer({ supervisor: "agent-a" });
    if (path.startsWith("/accounts/")) return answer({ rooms: [ROOM] });

    if (path === `/rooms/${ROOM}/live-talks`) {
      talks.push({ method: request.method, body: await request.json() });

      return answer(request.method === "POST" ? { talk: `${ROOM}-1000`, voices: [{ key: "key-1", name: "tester" }], names: ["Agent A", "tester"] } : {});
    }

    const beside = /\/(live-hearing|live-rests|live-lines\/\d+\/sounded)$/.exec(path)?.[1];

    if (beside !== undefined) {
      told.push([request.method, beside, await request.text()]);

      return answer(beside.endsWith("sounded") ? { stages: { totalMs: 900 } } : {});
    }

    if (path === `/rooms/${ROOM}/live-sounds`) {
      sounds.push(await request.formData());

      return answer({ messageId: nextMessage++ });
    }

    if (path === `/rooms/${ROOM}/live-parts`) {
      const form = await request.formData();

      if (lost > 0) {
        lost -= 1;

        return answer({ code: "no-talk", error: "No such talk." }, 404);
      }

      told.push([request.method, "live-parts", ""]);
      parts.push(form);
      // The first is answered late, so the order kept is the socket's own.
      if (parts.length === 1 || slow) await Bun.sleep(30);

      return answer({ messageId: nextMessage++, speaker: parts.length === 1 ? "tester" : "guest", unknown: null });
    }

    return answer({ code: "not-found", error: "Not served here." }, 404);
  }
});

process.env.RECEIVER_ADDRESS = `http://127.0.0.1:${receiver.port}`;
process.env.RECEIVER_TOKEN = "stand-in";

standIn("AGENCY", () => answer({ items: [{ name: "agent-a", ownerAccount: 1, voice: "voice-a", liveOn: true, liveSilenceMs: 300, livePatienceMs: 1200 }], more: false }));

const hearing = { opened: [] as { url: string; owner: string | null }[], frames: [] as (string | number[])[], socket: null as null | { send(data: string): void } };

const voice = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request, server) {
    hearing.opened.push({ url: request.url, owner: request.headers.get("owner-key") });

    return server.upgrade(request, { data: undefined }) ? undefined : new Response("no upgrade", { status: 400 });
  },
  websocket: {
    open(socket) {
      hearing.socket = socket;
    },
    message(_socket, message) {
      hearing.frames.push(typeof message === "string" ? message : [...message]);
    }
  }
});

process.env.VOICE_ADDRESS = `http://127.0.0.1:${voice.port}`;
process.env.VOICE_TOKEN = "stand-in";

interface Adapter {
  handleUpgrade: (request: Request, server: Server<unknown>) => Promise<Response | undefined>;
  websocket: WebSocketHandler<unknown>;
}

const adapterOf = (await import(Bun.resolveSync("crossws/adapters/bun", dirname(Bun.resolveSync("h3", import.meta.dir))))).default as (options: unknown) => Adapter;
const route = (await import("../../../apps/web/server/api/rooms/[chatId]/live")).default;
const { talkHeld } = await import("../../../apps/web/server/utils/live-socket");
const { standSocketLookup } = await import("../../../apps/web/server/plugins/sockets");

const app = createApp();
const router = createRouter();

app.use("/", defineEventHandler(() => undefined));
router.use("/api/rooms/:chatId/live", route as never);
app.use("/", router.handler);
standSocketLookup({ h3App: app, router });

const adapter = adapterOf(app.websocket);
const console_ = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  websocket: adapter.websocket as WebSocketHandler<undefined>,
  async fetch(request, server) {
    return (await adapter.handleUpgrade(request, server)) ?? new Response(null);
  }
});

afterAll(() => {
  // The member's sections are held a moment by their id, which another file of this process reads.
  forgetSectionAccess("7");
  void console_.stop(true);
  void voice.stop(true);
  void receiver.stop(true);
  accounts.stop();

  for (const name of ["WEB_SERVER", "RECEIVER", "VOICE"]) {
    delete process.env[`${name}_ADDRESS`];
    delete process.env[`${name}_TOKEN`];
  }
});

async function cookieOf(id: number, name: string): Promise<string> {
  const data = { administrator: false, user: { id, name }, remember: false, loggedInAt: Date.now(), sid: await signIn(name, "a password", "127.0.0.1") };
  const sealed = await sealSession({ context: { sessions: { [SESSION.name]: { id: crypto.randomUUID(), createdAt: Date.now(), data } } } } as never, SESSION);

  return `${SESSION.name}=${encodeURIComponent(sealed)}`;
}

const tester = await cookieOf(1, "tester");

function opened(cookie: string | null) {
  const SocketWith = WebSocket as new (url: string, options: string | string[] | Bun.WebSocketOptions) => WebSocket;
  const socket = new SocketWith(`ws://127.0.0.1:${console_.port}/api/rooms/${ROOM}/live?since=1000`, { headers: cookie === null ? {} : { cookie } });
  const heard: Record<string, unknown>[] = [];
  const closed = new Promise<number>((resolve) => socket.addEventListener("close", (close) => resolve(close.code)));

  socket.addEventListener("message", (message) => heard.push(JSON.parse(String(message.data)) as Record<string, unknown>));

  return { socket, heard, closed };
}

async function until(holds: () => boolean): Promise<void> {
  for (let tries = 0; tries < 300 && !holds(); tries++) await Bun.sleep(10);

  expect(holds()).toBe(true);
}

const samples = (...values: number[]): Uint8Array<ArrayBuffer> => new Uint8Array(new Int16Array(values).buffer);
const part = (id: number, from: number, to: number) => JSON.stringify({ type: "part", id, text: `part ${id}`, from, to, more: false, quietMs: 700, timings: { settledMs: 9 }, speaker: { key: `key-${id}`, unknown: null, number: id, settled: true } });

async function soundOf(form: FormData): Promise<number[]> {
  return [...new Int16Array((await (form.get("file") as File).arrayBuffer()).slice(44))];
}

describe("a live talk's socket", () => {
  test("closes with nothing opened for nobody signed in, another account's room, and a member who may not write rooms", async () => {
    // Refused at the door, the socket is told nothing; one let past it would be told why no talk opens.
    const refused = async (cookie: string | null) => {
      const { closed, heard } = opened(cookie);

      expect(await closed).toBe(1008);
      expect(heard).toEqual([]);
    };

    await refused(null);

    try {
      privateOf = null;
      await refused(await cookieOf(7, "member"));
      privateOf = 7;
      await refused(tester);
    } finally {
      privateOf = 1;
    }

    expect(talks).toEqual([]);
    expect(hearing.opened).toEqual([]);
  });

  test("holds the talk for its own account while a socket stands, and a moment after the last one", async () => {
    expect(talkHeld(ROOM, "1")).toBe(false);

    const { socket, heard } = opened(tester);

    await until(() => heard.some((event) => event.type === "ready"));
    expect([talkHeld(ROOM, "1"), talkHeld(ROOM, "7")]).toEqual([true, false]);

    const before = talks.length;

    socket.close();
    await until(() => talks.length > before);
    expect([talkHeld(ROOM, "1"), talkHeld(ROOM, "1", Date.now() + 5_000)]).toEqual([true, false]);

    talks.length = 0;
    hearing.opened.length = 0;
  });

  test("keeps each part's and sound's own sound in the order told, what was said over the agent with its part", async () => {
    const { socket, heard } = opened(tester);
    const words = (type: string): number => heard.filter((event) => event.type === type).length;

    await until(() => words("ready") === 1);
    socket.send(samples(1, 2, 3, 4));
    await until(() => hearing.frames.length === 1);
    // The next part's speech begins over the agent while the first is still to come.
    socket.send(JSON.stringify({ type: "over" }));
    socket.send(JSON.stringify({ type: "cut", messageId: "9007199254740993", seconds: 1.5 }));
    socket.send(samples(5, 6, 7, 8));
    await until(() => hearing.frames.length === 2);

    lost = 1;
    hearing.socket!.send(part(1, 0, 3));
    hearing.socket!.send(part(2, 3, 6));
    // It began before the part told last ended.
    hearing.socket!.send(JSON.stringify({ type: "sound", id: 3, from: 4, to: 8, sounds: [{ name: "Dog", code: "dog", score: 0.9 }] }));
    hearing.socket!.send(JSON.stringify({ type: "speaking", on: false }));
    hearing.socket!.send(JSON.stringify({ type: "quiet", to: 7 }));
    await until(() => words("quiet") === 1);

    // What follows the parts is told after them, however long they took to keep.
    expect(heard.map((event) => event.type)).toEqual(["ready", "part", "part", "speaking", "quiet"]);
    expect(heard[1]).toMatchObject({ messageId: "40", text: "part 1", to: 3, withdrawn: [], voice: { number: 1, speaker: "tester", unknown: null, settled: true } });
    expect(Number(parts[0]!.get("lag"))).toBeGreaterThanOrEqual(0);
    expect(await Promise.all(parts.map(soundOf))).toEqual([[1, 2, 3], [4, 5, 6]]);
    expect(await Promise.all(sounds.map(soundOf))).toEqual([[5, 6, 7, 8]]);
    expect(parts.map((form) => [form.get("passing"), form.get("cut")])).toEqual([
      [null, null],
      [wordingIn("ko")("room.message.live_agreements"), '{"messageId":9007199254740993,"seconds":1.5}']
    ]);
    expect(parts[0]!.get("part")).toBe(part(1, 0, 3));

    // A name a part was kept under is known to the words that follow it.
    hearing.socket!.send(JSON.stringify({ type: "partial", text: "so", speaker: { key: "key-2", number: 2, settled: true } }));
    // What the quiet let go is not cut again.
    socket.send(samples(9, 10));
    await until(() => hearing.frames.length === 3 && words("partial") === 1);
    expect(heard.find((event) => event.type === "partial")).toMatchObject({ voice: { number: 2, speaker: "guest" } });
    hearing.socket!.send(part(3, 0, 10));
    await until(() => words("part") === 3);
    expect(await soundOf(parts[2]!)).toEqual([8, 9, 10]);

    expect(hearing.opened[0]!.owner).toBe("1");
    expect(new URL(hearing.opened[0]!.url).searchParams.get("patienceMs")).toBe("1200");
    expect(new URL(hearing.opened[0]!.url).searchParams.get("expected")).toBe("key-1");
    expect(new URL(hearing.opened[0]!.url).searchParams.get("names")).toBe("Agent A,tester");
    // Opened, then opened again for the talk the receiver held no longer.
    expect(talks.map((one) => one.method)).toEqual(["POST", "POST"]);

    socket.close();
    await until(() => talks.length === 3);
    expect(talks[2]).toEqual({ method: "DELETE", body: { account: 1, since: 1000 } });
  });

  test("tells the receiver of the hearing after the parts before its end, of a rested part and of a line heard", async () => {
    const { socket, heard } = opened(tester);
    const words = (type: string): number => heard.filter((event) => event.type === type).length;

    told.length = 0;
    talks.length = 0;
    await until(() => words("ready") === 1);

    const frames = hearing.frames.length;

    socket.send(samples(1, 2, 3, 4));
    await until(() => hearing.frames.length > frames);
    hearing.socket!.send(JSON.stringify({ type: "speaking", on: true }));
    slow = true;
    hearing.socket!.send(JSON.stringify({ type: "part", id: 5, text: "and", from: 0, to: 3, more: true, speaksOn: false }));
    hearing.socket!.send(JSON.stringify({ type: "speaking", on: false }));
    hearing.socket!.send(JSON.stringify({ type: "quiet", to: 3 }));
    hearing.socket!.send(JSON.stringify({ type: "rested", part: 5 }));
    await until(() => told.length === 4);

    const message = nextMessage - 1;
    const talk = `${ROOM}-1000`;

    expect(told).toEqual([
      ["PUT", "live-hearing", `{"account":1,"talk":"${talk}","on":true}`],
      ["POST", "live-parts", ""],
      ["PUT", "live-hearing", `{"account":1,"talk":"${talk}","on":false}`],
      ["POST", "live-rests", `{"account":1,"talk":"${talk}","messageId":${message}}`]
    ]);
    expect(talks[0]).toMatchObject({ body: { tellsSounded: true } });

    // A part whose speaker goes on, still being kept as the next one and the end of speech are told.
    told.length = 0;
    hearing.socket!.send(JSON.stringify({ type: "speaking", on: true }));
    hearing.socket!.send(JSON.stringify({ type: "part", id: 6, text: "and", from: 0, to: 3, speaksOn: true, quietMs: 400 }));
    hearing.socket!.send(JSON.stringify({ type: "part", id: 7, text: "so", from: 3, to: 4 }));
    hearing.socket!.send(JSON.stringify({ type: "speaking", on: false }));
    await until(() => told.filter(([, path]) => path === "live-hearing").length === 3);

    const hearings = told.filter(([, path]) => path === "live-hearing").map(([, , body]) => JSON.parse(body!) as { on: boolean; agoMs?: number });

    expect(hearings.map((said) => said.on)).toEqual([true, true, false]);
    expect(hearings[1]!.agoMs).toBeGreaterThanOrEqual(400);

    told.length = 0;
    socket.send(JSON.stringify({ type: "sounded", messageId: "9007199254740993", agoMs: 4.6, playMs: 120 }));
    await until(() => words("stages") === 1);
    expect(told[0]).toEqual(["PUT", "live-lines/9007199254740993/sounded", `{"account":1,"talk":"${talk}","agoMs":5,"playMs":120}`]);
    expect(heard.at(-1)).toEqual({ type: "stages", messageId: "9007199254740993", stages: { totalMs: 900 } });

    socket.close();
  });
});
