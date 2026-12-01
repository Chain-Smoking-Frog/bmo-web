import { afterAll, afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { roadFetch, socketBeside, socketFolder } from "../apps/web/server/utils/road";

// The road under the console's calls to other units (docs/boundary.md, 「Calls the console makes」): a
// loopback address whose port has a live socket beside it is reached over that socket, every other address
// over itself, and the socket folder is the machine's, as the base's transport rule gives it.

const scratch = mkdtempSync(join(tmpdir(), "unit-road-"));
const folder = join(scratch, "sockets");

mkdirSync(folder, { recursive: true });

const open = [process.env.BMO_SOCKET_DIR, process.env.XDG_RUNTIME_DIR];

process.env.BMO_SOCKET_DIR = folder;
delete process.env.XDG_RUNTIME_DIR;

afterEach(() => {
  process.env.BMO_SOCKET_DIR = folder;
  delete process.env.XDG_RUNTIME_DIR;
});

afterAll(() => {
  [process.env.BMO_SOCKET_DIR, process.env.XDG_RUNTIME_DIR] = open;
  rmSync(scratch, { recursive: true, force: true });
});

/** Where the socket beside a loopback port stands, and nowhere beside the rest. */
test("the socket beside the port is named by the port, under the machine's folder", () => {
  expect(socketBeside("http://127.0.0.1:13105", { BMO_SOCKET_DIR: folder })).toBe(`${folder}/13105.sock`);
  expect(socketBeside("http://localhost:7841/api/", { BMO_SOCKET_DIR: folder })).toBe(`${folder}/7841.sock`);
  expect(socketBeside("http://127.0.0.1", { BMO_SOCKET_DIR: folder })).toBe(`${folder}/80.sock`);
  expect(socketBeside("http://elsewhere-host:8080", {})).toBeNull();
  expect(socketBeside("https://127.0.0.1:8443", {})).toBeNull();
  expect(socketBeside("not an address", {})).toBeNull();
  expect(socketFolder({ BMO_SOCKET_DIR: "/srv/sockets/" })).toBe("/srv/sockets");
  expect(socketFolder({ XDG_RUNTIME_DIR: "/run/user/1" })).toBe("/run/user/1/bmo");
  expect(socketFolder({})).toBe("/tmp/bmo");
});

/** A call travels the socket where one answers beside the port, and the address where none does. */
test("a call to a unit with a live socket beside its port travels that socket", async () => {
  const tcp = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("address") });
  const path = join(folder, `${tcp.port}.sock`);

  const unix = Bun.serve({ unix: path, fetch: () => new Response("socket") });

  try {
    expect(await (await roadFetch(`http://127.0.0.1:${tcp.port}/`)).text()).toBe("socket");

    // The method, headers and path travel the socket as they travelled the address.
    const answered = await roadFetch(`http://127.0.0.1:${tcp.port}/kept?x=1`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "words"
    });

    expect(await answered.text()).toBe("socket");

    // Once the socket goes, the very same address is answered over itself.
    unix.stop();
    expect(await (await roadFetch(`http://127.0.0.1:${tcp.port}/`)).text()).toBe("address");
  } finally {
    tcp.stop();
  }
});

/** A path left by a body that died is no road: the address carries the call. */
test("a stale socket path sends the call over the address", async () => {
  const tcp = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("address") });

  try {
    Bun.serve({ unix: join(folder, `${tcp.port}.sock`), fetch: () => new Response("socket") }).stop();
    expect(await (await roadFetch(`http://127.0.0.1:${tcp.port}/`)).text()).toBe("address");
  } finally {
    try {
      unlinkSync(join(folder, `${tcp.port}.sock`));
    } catch {
      // The body that stood here took its own path away.
    }

    tcp.stop();
  }
});
