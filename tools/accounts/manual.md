# The account service's nouns

Eight entries, one to a noun, each worked through the same five steps. Every call acts as the administrator's
account on the account service's own routes, so a route that refuses the console refuses you too, and its refusal
says who may do it and where.

## The input

- `step`: `list`, `show`, `add`, `set` or `remove`.
- `key`: the row, as the noun names it (below). `list` takes none, but for `bmo/chain_group` (the unit) and
  `bmo/secret_space` (the space, `platform` where none is given).
- `set`: the fields set, `{"field": value}`. A field you do not name stays as it stands.
- `add` and `remove`: a list field to one member or several, `{"heads": "7"}` or `{"heads": ["7", "9"]}`. A list
  is never written whole: name what goes in and what comes out.

## The nouns

| Entry | Key | Fields (`set`) | Lists (`add`, `remove`) |
|---|---|---|---|
| `bmo/account` | user id | `name` (login), `fullName`, `jobTitle`, `rank`, `duty`, `landline`, `mobile`, `email`, `message` (the profile message), `unit`, `enabled`, `agentPermission` | `sections` (read), `writes` (read and write), by section key |
| `bmo/org_unit` | unit id | `name`, `parent`, `kind`, `shortName`, `reportsTo`, `agentPermission`, `acting` (`{"user": "7", "until": <epoch ms>}`, or `null`) | `heads`, `memoryWriters` (user ids), `posts` (a user id, or `{"user", "role", "head"}`) |
| `bmo/company` | company's unit id | none | `roles`, `unitKinds`: add `{"key", "name", "place"?}`, remove by key |
| `bmo/invite` | token | `add`: `unit`, `head`, `hours`, `fullName` | none |
| `bmo/secret_space` | `platform`, `unit:<id>`; one secret `<space>/<name>` | none | none |
| `bmo/secret_kind` | kind key | `name`, `description`; `add` also `fields` | `fields`: add a whole field, remove by its key |
| `bmo/chain_link` | `<kind>/<link>`, link `platform`, `unit:<id>`, `person:<user>` | `value` (`null` follows above), `delegation` | `rules`: add `{"who", "value"}`, remove by `who` |
| `bmo/chain_group` | group id; `list` takes the unit id | `name`; `add` also `unit`, `members` | `members` (user ids) |

## What is refused, and where it is done instead

- `bmo/account` `add`: an account is made by an invitation, `bmo/invite` `add`. `remove` marks the account left
  and keeps its record; deleting it for good is the console's.
- A password, a second factor, devices, a reset mail and a person's own BMO profile: the console's account and
  organisation screens.
- `bmo/org_unit` `add` of `posts` for a person holding a post there already: remove the post, then add it with its
  role and head.
- `bmo/org_unit` and `bmo/company` `remove`: the console's permanent delete, which the owner confirms.
- `bmo/secret_space` `add` and `set`: a value never passes through an agent. Call `bmo/secret_request`, which gives
  the console's link where the person saves it.
- `bmo/invite` `set`: drop it and make another.
- `bmo/chain_link` `add`: write the entry with `set`.

## Examples

```
bmo use bmo/org_unit --json '{"step": "set", "key": 12, "set": {"name": "Sales"}, "add": {"heads": "7"}}'
bmo use bmo/account --json '{"step": "set", "key": 7, "remove": {"writes": "rooms"}}'
bmo use bmo/chain_link --json '{"step": "show", "key": "kind-a/unit:12"}'
```

The same steps on the operations machine: `bmo org-unit set 12 --set name=Sales --add heads=7`.
