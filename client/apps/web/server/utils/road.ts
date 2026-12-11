import net from "node:net";

import { withOldToken } from "./old-token";

// The road under a call to another unit (docs/boundary.md, 「Calls the console makes」): within one machine a
// unit answers the socket standing beside its port as well as the address it was given, and a call to a loopback
// address travels that socket where one answers there (`docs/transport.md` of bmo-app-sdk). The URL, its host,
// its headers and its body travel as they stand, so the unit called is told nothing of the road; every other
// address, of another machine included, travels the address itself. Where the machine leaves the console no
// socket folder to enter, the address is all there is, exactly as before.

/** The folder the machine's unit sockets stand in, as the transport's rule gives it. */
export function socketFolder(environment: Record<string, string | undefined> = process.env): string {
  const named = environment.BMO_SOCKET_DIR?.trim();

  if (named !== undefined && named !== "") return named.replace(/\/+$/, "");

  const runtime = environment.XDG_RUNTIME_DIR?.trim();

  if (runtime !== undefined && runtime !== "") return `${runtime.replace(/\/+$/, "")}/bmo`;

  return "/tmp/bmo";
}

/** Where the socket beside a loopback address's port stands, or null where the address names no port of this machine. */
export function socketBeside(address: string, environment: Record<string, string | undefined> = process.env): string | null {
  let url: URL;

  try {
    url = new URL(address);
  } catch {
    return null;
  }

  if (url.protocol !== "http:") return null;

  const host = url.hostname.replace(/^\[|\]$/g, "");

  if (!(host === "localhost" || host === "::1" || host.startsWith("127."))) return null;

  const port = url.port !== "" ? url.port : "80";

  return `${socketFolder(environment)}/${port}.sock`;
}

/** Whether something answers on the socket at `path` now. A path with no live body behind it is no road. */
function answered(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.connect(path);
    const finish = (lives: boolean): void => {
      probe.destroy();
      resolve(lives);
    };

    probe.once("connect", () => finish(true));
    probe.once("error", () => finish(false));
  });
}

/** One try on the road: where the address names this machine's own loopback port and a socket answers beside it, the
 * call travels that socket; every other address travels as plain `fetch`. */
async function travel(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const address = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const path = socketBeside(address);

  if (path === null || !(await answered(path))) return fetch(input as RequestInfo, init);

  return fetch(input as RequestInfo, { ...init, unix: path });
}

/**
 * The console's `fetch` with the road taken: where the address names this machine's own loopback port and
 * a socket answers beside it, the call travels that socket; every other address travels as plain `fetch`.
 * The call is otherwise the same in shape, so every caller hands what it handed `fetch` and reads what came
 * back as it read it. A call under the console's key that a unit refuses 401 or 403 is made once more under
 * that unit's old token (`old-token.ts`); every call to a unit goes through here, so the one retry stands for
 * them all.
 */
export async function roadFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  return await withOldToken(input, init, travel);
}
