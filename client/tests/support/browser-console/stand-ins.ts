// Every unit's stand-in and the tool host's control socket, run as a process of their own by the harness
// (`../browser-console.ts`), which tells it where to listen and, through a file read on each request, what it knows.

import { readFileSync, rmSync } from "node:fs";

import { removalAnswer } from "../removal-units";
import { LINK_PICTURE, LINK_PREVIEWS } from "./rooms";
import { notFound, state, TOKEN } from "./state";
import { UNITS } from "./units";

/** What the harness starts this process with, as its one argument. */
export interface StandIns {
  stateFile: string;
  toolSocket: string;
  ports: Record<string, number>;
}

function serve({ stateFile, toolSocket, ports }: StandIns): void {
  for (const [unit, answer] of Object.entries(UNITS)) {
    Bun.serve({
      port: ports[unit]!,
      hostname: "127.0.0.1",
      idleTimeout: 0,
      fetch: async (request) => {
        Object.assign(state, JSON.parse(readFileSync(stateFile, "utf8")));

        const path = new URL(request.url).pathname;
        const answered = removalAnswer(unit, path, request) ?? (await answer(path, request));

        // A route the agency does not serve is named on the harness's own output, so a run shows every call the
        // console made past the agency's documented routes.
        if (answered === null && unit === "AGENCY") console.error(`agency stand-in: not served: ${request.method} ${path}`);

        return answered ?? notFound();
      }
    });
  }

  // The tool host's control socket, answering bmo-explorer's link preview and card picture for the console's tool
  // session (docs/boundary.md, 「The web beyond the units」). A process read again finds its own earlier socket file.
  rmSync(toolSocket, { force: true });
  Bun.serve({
    unix: toolSocket,
    fetch: async (request) => {
      if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) return Response.json({ code: "unauthorized", error: "no session" }, { status: 401 });

      const call = (await request.json()) as { namespace: string; name: string; input: { address: string } };
      const address = new URL(call.input.address);
      const answer = (result: Record<string, unknown>) => Response.json({ namespace: call.namespace, name: call.name, result, spentMs: 1 });
      const failed = answer({ content: [{ type: "text", text: "upstream-failed" }], isError: true });

      if (call.name === "link_preview") {
        const preview = LINK_PREVIEWS[address.pathname];

        return preview === undefined ? failed : answer({ content: [], structuredContent: { url: address.href, ...preview(address.origin) } });
      }

      if (call.name === "fetch_raster" && address.pathname === "/link-page/picture.png") {
        return answer({ content: [{ type: "image", data: LINK_PICTURE.toString("base64"), mimeType: "image/jpeg" }] });
      }

      return failed;
    }
  });
}

serve(JSON.parse(process.argv[2]!) as StandIns);
