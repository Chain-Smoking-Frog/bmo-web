import type { ExactMessageId } from "#shared/types";

// Everything of this app lives under one base path. $fetch already knows it; an <img> and
// an EventSource are given the whole path themselves.
export function appUrl(path: string): string {
  const base = useRuntimeConfig().app.baseURL;

  return `${base.replace(/\/$/, "")}${path}`;
}

// A message of several pictures serves each by its place in the message; the first stands at the bare address.
export function imageUrl(chatId: number, messageId: ExactMessageId, place = 0): string {
  return appUrl(`/api/images/${chatId}/${messageId}${place > 0 ? `?place=${place}` : ""}`);
}
