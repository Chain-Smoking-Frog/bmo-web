import { archivedRows, groupDays } from "../../apps/web/app/domain/room";

import type { DayGroup, FeedItem, ImageUrlFor } from "../../apps/web/app/domain/room";
import type { AvatarIndex } from "../../apps/web/app/domain/avatars";
import type { ArchivedMessage, ExactMessageId, JudgementMark } from "../../apps/web/shared/types";
import type { Translate } from "../../apps/web/shared/wording";

// The room's feed as its screen puts it together: the archive's rows, then what is still on its way, by day.
export function feedDays(
  t: Translate,
  messages: ArchivedMessage[],
  judgements: Map<ExactMessageId, JudgementMark[]>,
  imageUrlFor: ImageUrlFor,
  avatars: AvatarIndex,
  pending: readonly FeedItem[] = [],
  mine: readonly number[] = []
): DayGroup[] {
  return groupDays(t, [...archivedRows(messages, judgements, imageUrlFor, avatars, mine), ...pending]);
}
