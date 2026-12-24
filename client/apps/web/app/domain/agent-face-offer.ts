import { useAgentFaces } from "./agent-face";
import { pictureMark } from "./avatars";

import type { AvatarProps } from "@nuxt/ui";

// The supervisors' pictures the console offers a screen a unit brings (docs/web.md, 「Agent faces」), so a bundle
// draws a supervisor with the face the console draws it with.

/** The key a screen a unit brings reads the console's agent pictures by. */
export const CONSOLE_AGENT_FACES = "bmo-console-agent-faces";

/** What the console offers: a supervisor's picture by its registration name, with the label as the picture's
 * words; none where the console holds none for the reader. */
export interface ConsoleAgentFacesOffer {
  face: (name: string, label: string) => AvatarProps | null;
}

/** Offers the pictures to every screen under the layout. */
export function provideConsoleAgentFaces(): void {
  const faces = useAgentFaces();

  provide<ConsoleAgentFacesOffer>(CONSOLE_AGENT_FACES, {
    face: (name, label) => {
      const picture = faces.value.get(name) ?? null;

      return picture === null ? null : pictureMark(picture, label);
    }
  });
}
