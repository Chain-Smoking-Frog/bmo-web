import type { H3Event } from "h3";

// Whether the question routes answer the request for its own account's questions alone (docs/web.md, 「Access」): a
// member who does not hold the live section reaches the questions put to their own account and no other. The route
// scope writes it; unset is the reach of the administrator and of the live section's readers.
export function questionsOwnOnly(event: H3Event): boolean {
  return (event.context as { questionsOwnOnly?: unknown }).questionsOwnOnly === true;
}
