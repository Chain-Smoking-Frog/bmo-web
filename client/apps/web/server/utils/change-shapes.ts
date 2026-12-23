import { wording } from "#shared/wording";

import { fail } from "./fail";

// What a request's body may carry of a change: each field named with the shape its value holds.

export type Shape = (value: unknown) => boolean;

export const textShape: Shape = (value) => typeof value === "string";
export const namesShape: Shape = (value) => Array.isArray(value) && value.every(textShape);
export const flagShape: Shape = (value) => typeof value === "boolean";
export const numberShape: Shape = (value) => typeof value === "number" && Number.isFinite(value);
export const orNullShape =
  (shape: Shape): Shape =>
  (value) =>
    value === null || shape(value);

/** The fields of `shapes` a body gives, each of its shape and nothing else carried; a field of another shape is
 * refused. */
export function changeIn<T extends object>(body: unknown, shapes: Readonly<Record<keyof T, Shape>>): T {
  const held = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const change: Record<string, unknown> = {};

  for (const [field, shape] of Object.entries<Shape>(shapes)) {
    if (held[field] === undefined) continue;
    if (!shape(held[field])) throw fail(400, wording("organization.error.bad_request"));

    change[field] = held[field];
  }

  return change as T;
}
