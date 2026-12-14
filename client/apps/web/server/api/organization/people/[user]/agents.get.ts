import { seatsHere } from "../../../../utils/agent-list";
import { filedAccount } from "../../../../utils/agent-ownership";
import { roadOf } from "../../../../utils/axes";
import { defaultAnswerer } from "../../../../utils/owner";
import { rosterPersonForAdministrator } from "../../../../utils/roster";

import type { RosterAgent } from "#shared/roster";

// The agents filed under a person's account, for the administrator alone (docs/web.md, 「System and organisation」, the people
// tab): their supervisors, then their role agents, each with its road, whether it is on and, for a supervisor, why it
// cannot be removed where it cannot.
export default defineEventHandler(async (event): Promise<RosterAgent[]> => {
  const person = await rosterPersonForAdministrator(event);
  const account = Number(person.user);
  const [supervisors, roles, answerer] = await Promise.all([
    agencyCall(agency().GET("/supervisors")).then((page) => page.items),
    agencyCall(agency().GET("/roles")).then((answer) => answer.roles),
    defaultAnswerer()
  ]);

  return [
    ...supervisors
      .filter((supervisor) => filedAccount(supervisor) === account)
      .map((supervisor): RosterAgent => ({ name: supervisor.name, label: supervisor.label ?? supervisor.name, kind: "supervisor", role: null, road: roadOf(supervisor), enabled: true, kept: supervisor.seeded ? "seeded" : supervisor.name === answerer ? "default-answerer" : null })),
    ...roles.flatMap((role) =>
      seatsHere(role.agents ?? [])
        .filter((agent) => filedAccount(agent) === account)
        .map((agent): RosterAgent => ({ name: agent.name, label: agent.name, kind: "role", role: role.name, road: roadOf(agent), enabled: agent.enabled, kept: null }))
    )
  ];
});
