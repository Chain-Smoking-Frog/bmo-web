// One person of the reader's organisation, as the console's directory and a person's page read them
// (docs/accounts.md, 「The people directory」). The contact details stand only for the platform administrator
// and for the person themselves; a member reads the name, the organisation, the title, the rank, the role, the duty
// and the posts.

export interface PersonView {
  // The user's id, as the account service names it: a string.
  user: string;
  name: string;
  organization: string;
  // The address of the picture the person's account wears, for a picker's row and a person's page; null where it
  // wears none, and absent where the road does not read it.
  picture?: string | null;
  // The title as one line: the rank and the role where either is set, the job title kept otherwise.
  jobTitle: string;
  rank?: string;
  role?: { key: string; name: string; place: number } | null;
  duty?: string;
  // The units the person holds a post in, each with the post's role; read on a person's page.
  posts?: { unit: { id: number; name: string }; role?: { key: string; name: string; place: number } | null }[];
  landline?: string;
  mobile?: string;
  email?: string;
  // The line the person says of themselves, empty where none is kept, and whether the reader may talk with them
  // alone; both read on a person's page.
  message?: string;
  talk?: boolean;
}

/** What a picker shows beside a person it knows by account: the name of their unit and the address of the picture
 * their account wears, null where it wears none. */
export interface PersonMark {
  user: string;
  organization: string;
  picture: string | null;
}

/** An organisation offered to let into a room: its number, its name and short name, the names of the units above it
 * from its company down, and how many people it lets in. */
export interface UnitChoice {
  id: number;
  name: string;
  shortName: string | null;
  path: string[];
  // Its picture's address, as a unit reference carries it (docs/accounts.md, 「A unit's picture」).
  picture: string | null;
  people: number;
}
