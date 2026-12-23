// What a service asked of another's, as the platform administrator's screen lists it (docs/web.md, 「System and
// organisation」, the apps tab).

/** Where a request stands: opened by nobody, waiting for an administrator, held, or taken back. */
export type ServiceRequestState = "closed" | "waiting" | "given" | "refused";

export interface ServiceRequest {
  service: string;
  relation: string;
  object: string;
  why: string;
  state: ServiceRequestState;
  // Came after the service's first requests.
  added: boolean;
  firstAt: number;
  actsForPeople: boolean;
  // The object's owner holds the service by name as well, so taking the request back takes nothing.
  named: boolean;
}

export type ServiceRequestDecision = Pick<ServiceRequest, "service" | "relation" | "object"> & { allowed: boolean };
