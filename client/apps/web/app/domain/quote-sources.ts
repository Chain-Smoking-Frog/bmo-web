import { sourceShape } from "#shared/quote-source";
import { sourceReader } from "~/domain/passage-quotes";

import type { ComputedRef } from "vue";
import type { SourceReader } from "~/domain/passage-quotes";

// What reads a source line in any of the console's languages (docs/web.md, the room screen's section on quoting
// passages). The screen holds only its own language's pack, so it reads by that one at once and by every pack's once
// the console has answered with their shapes, asked once for the whole page.
let asked = false;

export function useQuoteSources(): ComputedRef<SourceReader> {
  const { t } = useI18n();
  const shapes = useState<string[]>("quote-source-shapes", () => []);

  if (import.meta.client && !asked) {
    asked = true;
    $fetch<string[]>("/api/rooms/quote-sources")
      .then((answered) => {
        shapes.value = answered;
      })
      .catch(() => {
        asked = false;
      });
  }

  return computed(() => sourceReader([sourceShape(t), ...shapes.value]));
}
