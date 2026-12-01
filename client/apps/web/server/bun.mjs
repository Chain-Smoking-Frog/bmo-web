import "#nitro-internal-pollyfills";
import { useNitroApp } from "nitropack/runtime";
import { startScheduleRunner } from "nitropack/runtime/internal";
import wsAdapter from "crossws/adapters/bun";

import { chmodSync, existsSync, mkdirSync, unlinkSync } from "node:fs";
import net from "node:net";

// The production server's entry: Nitro's own Bun entry with the idle limit off and a request's body handed on as it
// arrives (docs/web.md, 「Running as a service」). Bun cuts a connection that has sent nothing for its idle limit, and
// Nitro's entry reads that limit only as a number of seconds, which can neither be nought nor pass 255. The console
// keeps no clock on a connection, so a request waits until its unit answers and a relayed stream or socket stands
// until its unit or the browser ends it. Nitro's entry reads every body whole before a route sees it; this one hands
// Nitro the body as the stream it comes in as, so a relayed upload or a room's file is never held whole in memory.
// Everything else is Nitro's entry as it stands, written as Nitro's own is, in JavaScript, since the runtime modules
// it imports carry no declarations the console's typecheck can find.
//
// The console answers the machine's socket beside its port too, as the base's transport gives every unit
// (`docs/transport.md` of bmo-app-sdk): the folder the machine keeps its unit sockets in, the port's name, the
// owner's permission. Where a dead body's file stands under the name it is cleared and bound again; where a live
// body answers there it is left to that body; where the machine leaves no folder to enter the console answers its
// address alone. A socket that cannot stand is never a reason the console does not stand, and each such fact is
// said once.

const nitroApp = useNitroApp();
const ws = import.meta._websocket ? wsAdapter(nitroApp.h3App.websocket) : undefined;

const answering = async (request, served) => {
  if (import.meta._websocket && request.headers.get("upgrade") === "websocket") {
    return ws.handleUpgrade(request, served);
  }

  const url = new URL(request.url);
  const body = request.body ?? undefined;

  return nitroApp.localFetch(url.pathname + url.search, {
    host: url.hostname,
    protocol: url.protocol,
    headers: request.headers,
    method: request.method,
    redirect: request.redirect,
    body
  });
};

// A bundle files a video through the relay and a room takes a file of any size, so this server sets no ceiling of
// its own on a body.
const serving = {
  idleTimeout: 0,
  maxRequestBodySize: Number.MAX_SAFE_INTEGER,
  websocket: import.meta._websocket ? ws.websocket : undefined,
  fetch: answering
};

const port = Number(process.env.NITRO_PORT || process.env.PORT || 3000);

const server = Bun.serve({
  ...serving,
  port,
  host: process.env.NITRO_HOST || process.env.HOST
});

console.log(`Listening on ${server.url}...`);

/** The folder the machine's unit sockets stand in, as the transport's rule gives it. */
const socketFolder = () => {
  const named = process.env.BMO_SOCKET_DIR?.trim();

  if (named !== undefined && named !== "") return named.replace(/\/+$/, "");

  const runtime = process.env.XDG_RUNTIME_DIR?.trim();

  if (runtime !== undefined && runtime !== "") return `${runtime.replace(/\/+$/, "")}/bmo`;

  return "/tmp/bmo";
};

/** Whether something answers on the socket at `path` now. */
const answered = (path) =>
  new Promise((resolve) => {
    const probe = net.connect(path);
    const finish = (lives) => {
      probe.destroy();
      resolve(lives);
    };

    probe.once("connect", () => finish(true));
    probe.once("error", () => finish(false));
  });

/** The console's socket beside its port, stood as the transport's rule gives it, or `null`. */
const standRoad = async () => {
  if (!Number.isInteger(port) || port <= 0) return null;

  const folder = socketFolder();
  const path = `${folder}/${port}.sock`;

  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
  } catch (why) {
    console.log(`bmo-web: ${folder} holds no socket to stand (${why}); the console answers its address alone`);
    return null;
  }

  if (existsSync(path)) {
    if (await answered(path)) {
      console.log(`bmo-web: ${path} is answered by another body; the console answers its address alone`);
      return null;
    }

    try {
      unlinkSync(path);
    } catch (why) {
      console.log(`bmo-web: ${path} could not be cleared (${why}); the console answers its address alone`);
      return null;
    }
  }

  const road = Bun.serve({ ...serving, unix: path });

  try {
    chmodSync(path, 0o600);
  } catch (why) {
    console.log(`bmo-web: ${path} stands in its runtime permission (${why})`);
  }

  process.on("exit", () => {
    try {
      unlinkSync(path);
    } catch {
      // A file the process could not take away is cleared by the next body that stands here.
    }
  });

  console.log(`bmo-web: the socket of :${port} stands at ${path}`);
  return road;
};

await standRoad();

if (import.meta._tasks) {
  startScheduleRunner();
}
