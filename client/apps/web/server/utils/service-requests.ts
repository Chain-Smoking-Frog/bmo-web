import { decideRequest, designedRelations } from "./account-service";
import { callerOf, organizationFailure } from "./organization";

import type { SignedIn } from "./accounts";
import type { ServiceRequest, ServiceRequestDecision, ServiceRequestState } from "#shared/service-requests";

// The order the screen lists them in: what an administrator is asked for first.
const ORDER: readonly ServiceRequestState[] = ["waiting", "closed", "refused", "given"];

/** Every request of every service, those waiting first, the newest first among those of one state. */
export async function serviceRequests(): Promise<ServiceRequest[]> {
  try {
    const { services } = await designedRelations();
    const requests = services.flatMap(({ service, relations }) =>
      relations.flatMap(({ relation, object, why, actsForPeople, request }) =>
        request == null ? [] : [{ service, relation, object, why, actsForPeople, state: request.state, added: request.added, firstAt: request.firstAt, named: request.named }]
      )
    );

    return requests.toSorted((one, other) => ORDER.indexOf(one.state) - ORDER.indexOf(other.state) || other.firstAt - one.firstAt || one.service.localeCompare(other.service));
  } catch (error) {
    throw organizationFailure(error);
  }
}

export async function putDecision(signed: SignedIn, decision: ServiceRequestDecision): Promise<void> {
  try {
    await decideRequest(decision, callerOf(signed));
  } catch (error) {
    throw organizationFailure(error);
  }
}
