# The agent verbs

The account service's rows are reached by an agent the way a person reaches them in the console: the people's
accounts, the organisation units, a company's roles and unit kinds, the invitations, the names in a secret space,
the secret kinds, the delegation chain's links and its groups. Each is a noun, worked through one grammar on two
roads: a hosted tool of the tool host, and a `bmo` command on the operations machine. Both roads call the
account service's own routes, so every check and refusal a route makes for the console stands for them unchanged.

## One grammar for every noun

- **A noun is worked through five steps of one shape,** so what an agent learns on one noun holds on every other:

  | Step | Does |
  |---|---|
  | `list` | the rows, as the noun's list route answers them |
  | `show <key>` | one row whole |
  | `add [<key>] --set field=value …` | a row made with the fields named |
  | `set <key> --set field=value … --add list=member … --remove list=member …` | the fields named changed, every other field left as it stands; a list field changed one member at a time |
  | `remove <key>` | the row removed, or closed where the noun keeps its record |

- **A change names only what it changes.** `--set` names one field and its value; `--add` and `--remove` name one
  member of a list field. A `set` naming nothing is refused before anything is asked. A value reads as JSON where it
  reads as JSON (`enabled=false` the boolean, `parent=12` the number, `acting={"user":"7","until":1800000000000}`
  the object, `acting=null` nothing) and as text otherwise.
- **Where a route writes a whole value, the verb reads it first.** A profile, an account's console sections, a kind's
  fields, a link's rules, a group's members and a company's catalogues are written whole by their routes, so the
  step reads what stands, lays the change over it and writes the result; what it did not name is written back as it
  was read. Two changes made at once are not merged: the later write stands.
- **A `set` naming several things makes one call for each,** in the order the noun's row lists its fields and
  then its lists; where one is refused, the calls before it stand and the refusal names the route it was.
- **A field that holds text is sent as text,** a login, a name, a title or a contact number written only of digits
  among them, whatever a command line read it as. A list member may be one value or a JSON array of several.
- **A step a noun does not take is refused with its reason and the step that does the work instead,** never by
  silence: an account is made by an invitation, a secret's value is never handed through an agent, an organisation
  unit and an account are deleted for good only in the console. A field a noun does not take is refused naming the
  fields it does.

## The nouns

| Noun (tool, command) | Key | Steps and fields |
|---|---|---|
| account (`bmo/account`, `bmo account`) | the user's id | `list`; `show`, the user, their profile, unit, posts and console sections; `set` `name` (the login), `fullName`, `jobTitle`, `rank`, `duty`, `landline`, `mobile`, `email`, `message` (the profile message), `unit` (the unit they stand in), `enabled`, `agentPermission` (`allow`, `deny`, `inherit`), and the lists `sections` (read) and `writes` (read and write) by section key, a section taken out of `sections` losing its write as well and a key that names no section refused; a `password` is refused, saying where it is set; `remove` marks the account left, its record kept. `add` is refused: an account is made by accepting an invitation (`invite add`) |
| organisation unit (`bmo/org_unit`, `bmo org-unit`) | the unit's id | `list`; `show`; `add` `name`, `parent?` (none makes a company), `kind?`, `shortName?`, `reportsTo?`; `set` the same fields, `agentPermission`, `acting` (`{user, until}`, or `null` to end the appointment), and the lists `heads`, `memoryWriters` (by user id) and `posts` (a user id, or `{user, role?, head?}`; a person holding a post there already is refused, so a post is changed by removing it and adding it again); `remove` is refused: a unit is deleted for good only in the console |
| company (`bmo/company`, `bmo company`) | the company's unit id | `list`, the companies the reader looks through; `show`, its roles and unit kinds; `set` the lists `roles` and `unitKinds`, a member added as `{key, name, place?}` (`place` counting from 1 for the lowest, last where absent) and removed by its key; `add` and `remove` are refused: a company is an organisation unit with no parent |
| invitation (`bmo/invite`, `bmo invite`) | the invitation's token | `list`, the open ones; `show`; `add` `unit`, `head?`, `hours?`, `fullName?`; `remove` drops it; `set` is refused: drop it and make another |
| secret space (`bmo/secret_space`, `bmo secret-space`) | `platform` or `unit:<id>`, and `<space>/<name>` for one secret | `list <space>`, the names, sizes, times and kinds, of `platform` where no space is named; `show <space>/<name>`, one of them; `remove <space>/<name>` empties it into its `.previous`; `add` and `set` are refused: a value is never handed through an agent, so the step points to `bmo/secret_request`, which gives the console's link where the person saves it |
| secret kind (`bmo/secret_kind`, `bmo secret-kind`) | the kind's key | `list`; `show`; `add <key>` `name`, `description?`, `fields?` (none where absent); `set` `name`, `description` and the list `fields`, a field added whole and removed by its key; `remove` |
| delegation chain link (`bmo/chain_link`, `bmo chain-link`) | `<kind>/<link>`, the link `platform`, `unit:<id>` or `person:<user>` | `list`, the kinds declared; `show`, the link's entry; `set` `value` (`null` to follow above), `delegation`, and the list `rules`, a rule added as `{who, value}` and removed by its `who`; `remove` takes the entry away, the link following above; `add` is refused: an entry is written with `set` |
| delegation chain group (`bmo/chain_group`, `bmo chain-group`) | the group's id; `list` takes the unit's id | `list <unit>`; `show`; `add` `unit`, `name`, `members?`; `set` `name` and the list `members` by user id; `remove` |

What no step takes stays the console's, each refusal naming where it is done: a password, a second factor, a
person's devices and sign-ins, a password reset mail, a person's own BMO profile and picture, and the permanent
delete of an account or a unit.

## Who may act

- **Only the platform's own supervisors reach the verbs on the agent road.** The tool's entries ask the capability
  `accounts.manage`, one of the capabilities that operate the platform, which agency writes into the record of the
  administrator's own supervisors alone (agency's `docs/person-nodes.md`, 「Who reaches a node」; its
  `docs/agent-ownership.md`, 「What the supervisor's row carries」). The tool refuses a record that does not hold it,
  saying that a person changes their own account and
  their units in the console's organisation and account screens, and that the owner's supervisor may be asked.
- **Every step acts as the account the session stands for,** the session record's owner account, named in
  `Owner-Key`; no fixed account stands behind the verbs, and a record that names no account is refused before the
  service is called. The account service judges that user as it judges the console's login, by what sumida stands
  them now (`docs/accounts.md`, 「The platform administrators」). The call claims `Owner-Role: administrator` only while `GET /users/{user}`
  answers that user a platform administrator, so a user whose standing was taken away claims none.
- **A refusal carries who may act and the next step.** Where the service refuses, the answer is the route's status,
  code and sentence, then the noun's own line of who may do the step and where: the console screen, the head of
  the unit, or the owner.
- **The command acts the same way,** as the account `--as <user>` or `BMO_WEB_ACCOUNT` names, through the same
  routes; it refuses to act without one.

## The two roads

- **The hosted tool** is `tools/accounts`, one executable, `bmo-web tool`, answering the tool host's call protocol
  (the tool host's `docs/api.md`, 「The call protocol」). Each noun is one entry under the namespace `bmo`, its
  input one object: `step`, `key?`, `set?` (an object of fields), `add?` and `remove?` (each an object of a list
  field to one member or a list of members). It answers the route's answer as JSON text, and a refusal as an error
  result carrying the sentence above. The entries, their schema and their manual stand beside the manifest.
- **The command** is `bmo-web`, linked into the folder holding `bmo`, whose `nouns` answers `account`, `org-unit`,
  `company`, `invite`, `secret-space`, `secret-kind`, `chain-link` and `chain-group`, each marked `home`. `bmo
  org-unit set 12 --set name=Sales --add heads=7` runs `bmo-web org-unit set 12 --set name=Sales --add heads=7`.
  It prints the answer as JSON and a refusal on its error stream, ending 1.
- **Where both find the service:** the data root's `env/web-verbs.env`, written at each deployment from the
  server's settings by `bmo-web-server verbs-env` into the same data root, holding `WEB_ADDRESS`, the address the service answers on, and
  `WEB_TOKEN`, its token, mode 600, and `WEB_CONSOLE_ADDRESS`, the console's public address, where the deployment's
  console environment names one as `NUXT_PUBLIC_CONSOLE_ADDRESS`. Each line's key is read before its first `=` and its value verbatim after it.
  Each call goes under the agency's key, `env/identity/agency.token` of the same data root, and once more under
  `WEB_TOKEN` where no key stands or the service refuses it.
  The data root is `BMO_DATA_DIR`, else `~/.local/share/bmo/data`; with neither variable set the verb refuses,
  naming both.

## The node install line

- **Any session that holds `room.tools` gives its owner the line that adds a Jake node to their account:** the
  entry `bmo/node_install_command` of `tools/node-install`, its input an empty object, answered by the same
  `bmo-web tool`. It asks for a node install as the session record's owner account itself (`Owner-Key` that
  account, no administrator role), so the node attaches as that account's (`docs/accounts.md`, 「A node added by an
  install code」), and answers the Linux and Windows lines with the words to relay them as they stand.
- **It refuses a session whose record names no account,** and a deployment whose `env/web-verbs.env` holds no
  `WEB_CONSOLE_ADDRESS`, since the lines fetch their script through the console.
