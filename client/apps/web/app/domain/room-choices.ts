import { useNowSeconds } from "bmo-ui/app/domain/time";
import { matchFields } from "bmo-ui/shared/search";

import { useSignedUser } from "./access";
import { UNIT_ICON, unitPicture } from "./organization";
import { avatarFor, identityMark, pictureMark, useAvatars } from "./avatars";
import { accountEntry, memberPresenceLook, useAccountsPresence } from "./presence";
import { agentAvatar } from "./room";
import { appUrl } from "./urls";

import type { AvatarIndex } from "./avatars";
import type { AvatarProps } from "@nuxt/ui";
import type { PersonMark, PersonView, UnitChoice } from "#shared/people";
import type { SearchField } from "bmo-ui/shared/search";

// The rows a picker of a room's people offers (docs/web.md, the room screen's section on opening a room and letting
// people in): a person, an organisation or an agent, each as one row of the same shape, so every list that picks
// people or agents draws them alike. A person wears their picture, or their letter where none is kept, with the dot
// of their presence, and their organisation beside their name; an agent wears its face and the pack's word for an
// agent beside its name, so two of the same name are told apart.

/** One person, organisation or agent a picker offers, its value telling the kinds apart. */
export interface RoomChoice {
  label: string;
  description?: string;
  avatar?: AvatarProps;
  icon?: string;
  value: string;
  // A row the picker shows and nobody may choose or take away.
  disabled?: boolean;
}

/** A group's heading among what a search found. */
export interface RoomChoiceHeading {
  type: "label";
  label: string;
}

// A person's value is their user id, an organisation's its number and an agent's its name, each behind the word for
// its kind.
export const PERSON_CHOICE = "person:";
export const UNIT_CHOICE = "unit:";
export const AGENT_CHOICE = "sup:";

// The directory carries no person number, so a person with no picture wears their letter.
const NO_PICTURES: AvatarIndex = new Map();

/** The values of one kind among those chosen, the word for the kind taken off. */
export function chosenOf(values: readonly string[], kind: string): string[] {
  return values.filter((value) => value.startsWith(kind)).map((value) => value.slice(kind.length));
}

/** What a search found, each group that holds anything standing under its heading. */
export function headedChoices(groups: { label: string; items: RoomChoice[] }[]): (RoomChoice | RoomChoiceHeading)[] {
  return groups.filter((group) => group.items.length > 0).flatMap((group) => [{ type: "label" as const, label: group.label }, ...group.items]);
}

/** Whether the words typed stand in an agent's label or name; no words match every one. */
export function choiceMatches(one: { label: string; name: string }, words: string): boolean {
  const asked = words.trim().toLowerCase();

  return asked === "" || [one.label, one.name].some((part) => part.toLowerCase().includes(asked));
}

// Where a row matched in what it does not show, told at the end of the line under it so the hit stands on the screen
// (docs/web.md, 「List search」); nothing where the row shows what matched.
function hiddenMatch(fields: SearchField[], words: string): string {
  const hidden = matchFields(fields, words)?.hidden ?? null;

  return hidden === null ? "" : `${hidden.label} ${hidden.snippet}`;
}

// The line beside an agent's label: the pack's word for an agent, then its name where its label differs and any mark of
// the list's own.
function agentLine(t: ReturnType<typeof useI18n>["t"], name: string, label: string, mark: string): string {
  return [t("members.label.agent"), label === name ? "" : name, mark].filter((part) => part !== "").join(" · ");
}

/** The row builders of a room picker, read in a component's setup. */
export function useRoomChoices() {
  const { t } = useI18n();
  const accounts = useAccountsPresence();
  const signedUser = useSignedUser();
  const avatars = useAvatars();
  const { now } = useNowSeconds(60_000);

  // A person as the picker offers them. Their presence is read as the list draws, so it stays as it stands now while
  // the list is open.
  function offerPerson(person: PersonView, words: string): RoomChoice {
    const presence = () => memberPresenceLook(t, accountEntry(accounts.value, Number(person.user), signedUser.value), now.value * 1000);
    const hidden = hiddenMatch(
      [
        { label: t("people.label.name"), text: person.name, shown: true },
        { label: t("people.label.organization"), text: person.organization, shown: true },
        { label: t("people.label.job_title"), text: person.jobTitle, shown: false },
        { label: t("people.label.rank"), text: person.rank, shown: false },
        { label: t("people.label.position"), text: person.role?.name, shown: false },
        { label: t("people.label.duty"), text: person.duty, shown: false },
        { label: t("people.label.landline"), text: person.landline, shown: false },
        { label: t("people.label.mobile"), text: person.mobile, shown: false },
        { label: t("people.label.email"), text: person.email, shown: false }
      ],
      words
    );
    const face = person.picture == null ? avatarFor(NO_PICTURES, "person", null, person.name) : pictureMark(appUrl(person.picture), person.name);

    return {
      label: person.name,
      value: `${PERSON_CHOICE}${person.user}`,
      get description() {
        const line = [person.organization, presence().line ?? "", hidden].filter((part) => part !== "").join(" · ");

        return line === "" ? undefined : line;
      },
      get avatar() {
        return { ...face, chip: presence().chip };
      }
    };
  }

  // An organisation as the picker offers it, under the units above it with how many people it lets in, leading with its
  // picture or its mark.
  function offerUnit(unit: UnitChoice, words: string): RoomChoice {
    const hidden = hiddenMatch(
      [
        { label: t("people.label.organization"), text: unit.name, shown: true },
        { label: t("organization.label.short_name"), text: unit.shortName, shown: false }
      ],
      words
    );
    const count = t("members.label.unit_people", { count: unit.people.toLocaleString("ko-KR") });

    const face = unitPicture(unit);

    return {
      label: unit.name,
      description: [unit.path.join(" › "), count, hidden].filter((part) => part !== "").join(" · "),
      // Its own picture where it keeps one, in the list and on its chip; its people's mark otherwise.
      ...(face === undefined ? { icon: UNIT_ICON } : { avatar: face }),
      value: `${UNIT_CHOICE}${unit.id}`
    };
  }

  // An agent as the picker offers it: its face, and the pack's word for an agent beside its label, with its name and
  // any mark of its own after it.
  function offerAgent(agent: { name: string; label: string }, mark = "", disabled = false): RoomChoice {
    return {
      label: agent.label,
      description: agentLine(t, agent.name, agent.label, mark),
      value: `${AGENT_CHOICE}${agent.name}`,
      get avatar() {
        return agentAvatar(avatars.value, agent.name, agent.label);
      },
      ...(disabled ? { disabled: true } : {})
    };
  }

  return { offerPerson, offerUnit, offerAgent };
}

/** What a row shows beside a name: its face and the line under it. */
export interface ChoiceLook {
  avatar: AvatarProps;
  description?: string;
}

/** A row of a select of its own that picks people or agents, wearing the look of the one it offers. */
export interface LookedChoice {
  label: string;
  value: string;
  avatar?: AvatarProps;
  description?: string;
}

/** The looks of a person or an agent on any list that picks one, read in a component's setup, so a select of its own
 * draws its rows as a room's picker does: a person by account wears their picture, or their letter, and their unit,
 * read for the reader's company once (`/api/people/marks`); an agent wears its face and the pack's word for an agent,
 * then its name where its label differs and any mark of the list's own. */
export function useChoiceLooks() {
  const { t } = useI18n();
  const avatars = useAvatars();
  const { data } = useFetch<PersonMark[]>("/api/people/marks", { key: "people-marks", lazy: true, server: false, default: () => [] });
  const marks = computed(() => new Map((data.value ?? []).map((mark) => [mark.user, mark])));

  function personLook(user: string, name: string): ChoiceLook {
    const mark = marks.value.get(user);
    const avatar = mark?.picture == null ? identityMark(`user:${user}`, name) : pictureMark(appUrl(mark.picture), name);

    return mark === undefined || mark.organization === "" ? { avatar } : { avatar, description: mark.organization };
  }

  function agentLook(name: string, label: string = name, mark = ""): ChoiceLook {
    return {
      avatar: agentAvatar(avatars.value, name, label),
      description: agentLine(t, name, label, mark)
    };
  }

  return { personLook, agentLook };
}
