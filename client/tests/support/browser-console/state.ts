// What the harness and its stand-ins share: its token and base path, and what the harness tells the stand-ins, which
// run as a process of their own.

export const TOKEN = "browser-console-token-0123456789";

// The base path the console is served under; the tests read theirs off the address they are given.
export const BASE = "/console/";

// An event stream that stays open, says what stands of the present where it is given, and nothing more.
export function silentStream(present = ""): Response {
  return new Response(new ReadableStream({ start: (controller) => controller.enqueue(new TextEncoder().encode(`: open\n\n${present}`)) }), {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" }
  });
}

export const notFound = () => Response.json({ code: "not-found", error: "not served by this stand-in" }, { status: 404 });

export const state = {
  // The account that leads the pictures room, so the room menus offer it what a room's leader may do (tests/browser/session-acts.test.ts).
  sessionAccount: null as number | null,
  // The account that reads the room of shared places, by its membership.
  placesAccount: null as number | null,
  // The account service's address and the platform administrator, kept once the harness stands, so the agency's
  // stand-in can read a unit's subtree as the agency does when a scoped list is asked below a unit; and the person
  // whose own BMO one of the agent lists' scoped reads answers at their node.
  accountService: "",
  adminUser: null as number | null,
  // The fixture accounts that administer, by their users.
  adminUsers: [] as string[],
  // The person the person-agents file reads, who never signs in and holds supervisors: one the deployment seeded, and
  // one the administrator removes (tests/browser/person-agents.test.ts).
  agentsSubject: null as number | null,
  peakIds: 0,
  // The platform's windows of peak hours, written anew by the route that changes them.
  platformPeaks: [] as Record<string, unknown>[],
  // The account service's port, which the agency's stand-in asks the chain at as the agency does.
  accountServicePort: 0,
};

/** The part of `state` the harness sets, as far as it knows it. */
export type HarnessState = Partial<Omit<typeof state, "peakIds" | "platformPeaks">>;

/** How a unit's stand-in answers one request, null for a path it does not serve. */
export type UnitAnswer = (path: string, request: Request) => Response | null | Promise<Response | null>;
