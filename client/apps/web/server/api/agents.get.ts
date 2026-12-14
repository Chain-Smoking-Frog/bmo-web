import { gateOrderView } from "../utils/gate";
import { receiver, receiverCall } from "../utils/receiver";
import { onConsoleSeat, repositorySummary, roleSummary, roleViewsOf, slotRunsOf, supervisorRooms, supervisorSummary } from "../utils/agent-list";
import { agentOwners, listedRole, listedRows, listedRuns, listedSupervisors } from "../utils/agent-ownership";
import { readableRooms } from "../utils/room-reach";
import { withRunRooms } from "../utils/run-rooms";

import type { AgentList } from "#shared/types";

// The status a call that reached no agency, or one the agency answered as not open, is refused with.
const UNREACHABLE = 503;

// The console's agent list as the agency answers it (docs/web.md, 「Sidebar」): its supervisors with the rooms they
// answer as the receiver names them, its roles with the runs their slots hold now and the room each works for as the
// run ledger names it, and its repositories with their checkouts, and the
// roles with the bundles each gives. Of the supervisors only the reader's own stand, and of the role agents, their
// runs and the repositories the reader's own and those filed under a unit, one filed under no account and no unit
// being nobody's; of a supervisor's rooms only those the reader's room list holds (「Access」). An agency that does not answer leaves the list empty and says so. Beside it
// stand the gate order as the gate unit serves it, none where that unit is not reached, and the supervisor the receiver's
// default answerer setting names, by which a turn is told the default answerer's (docs/web.md, 「The name is the one answering on that row」).
export default defineEventHandler(async (event): Promise<AgentList> => {
  const reader = (await signedInUser(event)).id;

  // Which supervisor answers the rooms naming none is the receiver's word, read beside the agency's lists.
  const answerer = defaultAnswerer();
  const order = gateOrderView();

  // The agency is asked as the reader, so it holds the list to the parts of agent management they may read.
  const asked = agency(event);

  try {
    const [every, roles, repositories, slots, newest, rooms] = await Promise.all([
      agencyCall(asked.GET("/supervisors")),
      agencyCall(asked.GET("/roles")),
      agencyCall(asked.GET("/repositories")),
      // What the slots hold only adds to the lists; an answer that does not come leaves its part empty.
      agencyCall(asked.GET("/slots")).catch(() => null),
      agencyCall(asked.GET("/jobs", { params: { query: { limit: 1 } } })).then((page) => page.items[0] ?? null).catch(() => null),
      // Rooms that cannot be read leave every supervisor with none under it.
      readableRooms(event).catch((): ReadonlySet<number> => new Set())
    ]);
    const supervisors = { items: listedSupervisors(every.items, reader) };
    const slotRuns = slotRunsOf(slots);
    const runs = await withRunRooms(listedRuns(slotRuns.filter(onConsoleSeat), agentOwners(every.items, roles.roles), reader));
    // The agency counts a role's runs over every place, so those the lists leave out come off its count.
    const elsewhere = slotRuns.filter((run) => !onConsoleSeat(run));
    // The rooms each supervisor answers, as the receiver names them, and the rooms its turns went into, as the agency's
    // run ledger names them, read for each one; a list that does not answer leaves its part empty.
    const [answered, spoken] = await Promise.all([
      Promise.all(
        supervisors.items.map(async (supervisor) => [
          supervisor.name,
          await receiverCall(receiver().GET("/supervisors/{supervisorName}/rooms", { params: { path: { supervisorName: supervisor.name } } }))
            .then((page) => page.items.filter((room) => rooms.has(room.id)))
            .catch(() => [])
        ] as const)
      ),
      Promise.all(
        supervisors.items.map(async (supervisor) => [
          supervisor.name,
          await agencyCall(asked.GET("/supervisors/{supervisorName}/rooms", { params: { path: { supervisorName: supervisor.name } } }))
            .then((page) => page.items)
            .catch(() => [])
        ] as const)
      )
    ]);
    const held = supervisorRooms(new Map(answered), new Map(spoken));
    const jobRole = newest?.roleName ?? null;
    const named = await answerer;

    return {
      reachable: true,
      agents: [
        ...supervisors.items.map((supervisor) => supervisorSummary(supervisor, held.get(supervisor.name) ?? [], named)),
        ...roles.roles.map((role) => {
          const running = Math.max(0, role.running - elsewhere.filter((run) => run.role === role.name).length);

          return roleSummary({ ...listedRole(role, reader), running }, runs);
        }),
        ...listedRows(repositories.items, reader).map(repositorySummary)
      ],
      roles: roleViewsOf(roles.roles),
      jobLine: roles.roles.find((role) => role.name === jobRole)?.line ?? null,
      gateOrder: await order,
      defaultAnswerer: named
    };
  } catch (error) {
    // Which supervisors, roles and repositories there are is the agency's word, so none are offered while it is not
    // answering. Any other failure is the read's own and goes out as it is.
    if ((error as { statusCode?: number }).statusCode !== UNREACHABLE) throw error;

    return { reachable: false, agents: [], roles: [], jobLine: null, gateOrder: await order, defaultAnswerer: await answerer };
  }
});
