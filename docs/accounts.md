# The account service

## What it is

- **The server, in `server/`:** one Rust process linking sumida's users, sessions, API keys and permission
  layers, with the deployment's own rules file registered beside sumida's.
- **It holds the decisions, never the policy of a screen or a room.** Who a session is, who a phone key
  belongs to, whether a user may let a person into a room: the service answers. What a screen shows and what
  a unit does with a refusal are the console's and that unit's.
- **It keeps no permission on what a room's members may have the chat agent do, nor on what a BMO may do.** What an
  agent may do stands in its prompts and its brain; this service neither holds nor reads either. Its grants are
  people's console permissions: sections, org memory writes, units and the platform.
- **It stands on its own PostgreSQL database** and on a Valkey for sumida's sessions. Its tables are its own:
  sumida's and the service's, all made by the service's migrations (「The tables」 below). No other unit's table is
  read or written.
- **Beside its database it writes no folder.** The files every unit reads its secrets from stand in the data root's
  `env/` and belong to bmo-secret, the store service; this service is their front, judging whose space is whose and
  what a kind is, and reaching the store over HTTP (「The secret store」 below).
- **It answers on a runtime of its own, two threads named `account-service`.** sumida reads the operating
  system and the device out of the user agent of every request that reads a session, through about a thousand
  patterns built ASCII-only, and keeps what it read for the last 256 user agents. Each thread that runs the
  patterns keeps a scratch table per pattern, about 9 MB a thread, so on every core of a machine the parser
  alone would hold over 200 MB.

```mermaid
flowchart TD
  Console[console server] --> Server[the server]
  Units[other units: the receiver, bmo-job] --> Server
  Server --> Sumida[sumida: users, sessions, keys, grants]
  Server --> Own[the deployment's routes: model, checks, phones, fixed lines]
  Server --> Store[bmo-secret: the secret store]
  Sumida --> PG[(the server's database)]
  Own --> PG
  Store --> Env[(the data root's env/: the administrator's space)]
  Env --> Spaces[(env/users/user/: each other person's space)]
  Sumida --> Valkey[(Valkey)]
```

## Where it answers

- **On the listen address its settings name,** over HTTP, every route but the health under the server's bearer token
  or a unit's key (`docs/boundary.md`, 「Wire conventions」). The console's server and the other units are its
  callers, each with the server's base address in its own settings.
- **The service's own calls on the receiver, the agency, the node service, the secret store and bmo-mail go under
  its key,**
  `env/identity/web.token`, and once more under the token its settings name where the key is refused.
- **A unit may also call under a key of its own, `Caller-Key`.** The key is a file in the data root,
  `env/identity/<namespace>.token`, made by each unit's `identity` deploy step (a script that makes the same key as the testbed's `identity` verb) before the unit's release goes live, and
  the unit it names stands as `service:<namespace>`. The service reads the folder as it starts and again whenever a key
  it does not know arrives, so a key made later is taken at its first use. A key is held as a hash.
- **Two roads admit a call, and a key is judged by a relation.** The server's bearer token admits a call as every call
  was admitted before keys, while the units move to keys. A key, sent as `Caller-Key` or as the bearer itself, admits it
  where `service:<caller>` holds `member` on `web/account-service:root`, or the relation the route's class asks: the
  move `member` on `web/account-move:root`, the supply hook `editor` on `web/supply-hook:root`, the
  watching `viewer` or `editor` on `web/watching:root`, a room's moved marks `editor` on `web/room-reads:root`, and the
  machine, install and pairing routes `viewer` or `editor` on `web/node-installs:root`, and an administrator's decision
  on a service's request `editor` on `web/right-decisions:root`. A key the service does not know
  is refused 401, one it knows that holds no such relation 403, and a call carrying neither token nor key 401.
- **A door held by request alone is narrow.** A service that holds `member` on `web/account-service:root` by its own
  request, no line of this service naming it, reaches the relation and caller checks, its own declaration, attachment
  and owner records, the fixed lines, and the reads of users, senders and units. Every other road of the door, which
  changes accounts, gives rights or reaches what is another's, is refused 403.
- **A key acts for a person only where it was given the right.** A call by a key that names a person in `Owner-Key`
  is refused 403 unless `service:<caller>` holds `act_for` on `web/user:*` or on that person.
- **A call naming no person is a unit's own, and reads the account model,** the users, the units and the profiles to
  apply, only where its key holds `viewer` on `web/account-model:root`, or a platform administrator is named. A call
  on the bearer token alone, naming neither key nor person, stands as before, until the old token is taken away.
- **No browser and no phone reaches it.** The console's server is the only caller on the web side, and sumida's
  session routes are reached through it alone.
- **Its user unit** is the server's own, `deploy/bmo-web-server.service`, linked and restarted by the deployment
  (`testbed.toml`), running `serve` in the release's `server/`, where the deployment's settings stand as
  `settings.local.toml`.
- **Whether it can stand** is `bmo-web-server settings`: it reads the settings and refuses, saying why, where they
  name no `server.token` or no `names.chat_agent`, as `serve` would.
- **Whether it answers** is `bmo-web-server health`: it asks `GET /health` at the address the settings name, an
  unspecified host asked at the loopback one, waiting at most five seconds, and ends 0 where the service answers
  and 1 otherwise, saying why. The deployment waits on it.

## When it is in force

- **The server stands only on its database,** with sumida's tables standing and the deployment's rules
  registered; a database out of reach, or one the rules do not fit, stops it at its start, and its unit starts
  it again.
- **`GET /accounts/model`** answers whether the model is in force — whether the data move has been written —
  and why not where it is not. Once seen in force it stays so for the life of the process.
- **A reader asks this first.** Not in force, it reads as it does without the model: no sender is linked to a
  user and no grant stands.
- **Every route but `GET /health`, `GET /accounts/model` and `POST /accounts/move` answers 503 `not-in-force`
  while the model is not in force,** naming why, so no caller can mistake an absent model for a refusal.

## The platform mode

- **One start setting says whether the platform's units judge permissions:** the install input `platform.mode`,
  kept as a bare word in the data root's `env/platform-mode`. `console` is BMO used with this console, where every
  unit allows only what an explicit relation in this service says; `standalone` is the units run without the
  console, in a harness on personal settings, where nothing is judged.
- **Every deployment of a unit that reads it writes the value before the flip** where the file holds no word: the
  input's declared default, `console`, by the `platform-mode` step each of those repositories declares. A word
  standing there, kept by the install's `--set` or by hand, is left as it stands, so a deployed machine holds an
  explicit value before any unit starts.
- **The console and this service stand in console mode alone.** Each reads the file once as it starts: `standalone`
  refuses the start, saying the console does not run in standalone mode; a missing, unreadable or empty file, or any
  other word, is console mode, and the start says so in one line naming the file.
- **In console mode nothing allows by default.** A configured token that is empty matches no call; the console
  denies a check it cannot ask, one answered other than 2xx or unreadably, and a call made for a person that names
  no user. The one allow standing on no relation tuple is a user row's `is_admin` flag, which sumida counts as the
  platform administrator's standing (「The platform administrators」).

## sumida's own routes

The service mounts sumida's router as sumida builds it, under `/sumida`, so sumida's own paths (its users
among them) never take one other units name; these are the ones the console calls.

- **Every request carries the browser's address in `X-Real-IP`,** which sumida's bans and its login lockout
  read, so the address must be one the browser cannot choose.
  - **The console hands on the address its reverse proxy names.** The proxy in front of the console sets its own
    `X-Real-IP` to the address it took the connection from, after undoing the hops it trusts, and the console
    hands that header on as it came. A request carrying none is handed on as the loopback address.
  - **`X-Forwarded-For` is never read.** Its entries are whatever the browser wrote, with the proxies' own
    appended behind them, so taking any of them would let a browser name a fresh address at every attempt.
  - **The console's port is reached through the proxy alone.** A request reaching the port directly writes its
    own `X-Real-IP`, so the deployment keeps the port off every network but the proxy's.
- **Sign-in is the service's own `POST /sign-ins`** (「Signing in」), which makes sumida's session as sumida's
  sign-in does; sumida's `POST /sumida/auth/session` answers 404. The session is the ordinary window, an idle one
  of seven days which the service extends at every request a session is read on, so staying signed in stays the
  console's own seal (`docs/web.md`, 「Access」). The answer carries the session cookie, `bmo.sid`.
- **Sign-out:** `DELETE /sumida/auth/session` with that cookie.
- **Who a session is:** `GET /sumida/me` with the cookie; 401 where it is no live session, a device its person
  ended among them (「Sessions and devices」).
- **sumida's settings** are written at the service's start into the user's runtime folder, `XDG_RUNTIME_DIR`,
  without which the service does not start, and named for sumida, with the database's address and Valkey's handed
  in their own variables; no token is issued here, so no secret is kept.

## The deployment's own routes

All JSON, all under the server's token or a unit's key (「Where it answers」). `docs/boundary.md` states each
route's request and answer; this section states what each does.

### Checks

- **`POST /checks/entry`** — a room, the user acting, the user to let in or take out, and the act asked about:
  letting in or taking out, taking out where none is named. Answers whether the one acting may do it to that person
  in the room (「A room's callers」), the decision asked for named as `bmo_room:<chat id>#entry`, and the person it
  was asked for. The name is a label alone: the deployment's rules declare no kind for a room, and the
  decision is computed from the room's leaders and members and, beside that baseline, the receiver's grant
  of the member's right for the act, never read from a delegation-chain kind.
- **What a check builds:** the user's own subjects, their role and their company among them. Every platform
  administrator passes the section checks, which the deployment's rules end in his standing; the unit check, the
  org memory check and the entry check are not among them: he heads a unit only where its company made him a head,
  writes a unit's org memory only as a head of it does or, in his own company, as the organisation's reads count him
  (「The platform administrators」), and acts on a room's people only where he leads it or heads a leader's unit or a
  unit leading it, bounded by the room's company or, for a room standing in none, his own, as anyone is. A room no
  account and no unit leads is nobody's to act in.

### Relations

- **The account service is the one sumida authority of the platform.** Every unit writes here who stands in what
  relation to an object it keeps, and asks here whether a person or a unit holds one; no unit keeps permission
  rules of its own.
- **A relation is `{subject, relation, object}`.** The subject is `user:<id>`, `unit:<id>`, an organisation unit, or
  `system:root`, the platform's own subject, which holds `owner` alone on an object the platform keeps for no person
  or unit (a system-owned node, for example). It may also be `service:<namespace>`, a unit that calls under its own
  key; an object by its own name `<service>/<kind>:<id>`, or every object of a kind by `<service>/<kind>:*`;
  `service:*`, every unit that calls under its own key;
  `link:<hash>`, a bearer link whose SHA-256 in 64 lowercase hex digits the unit that made it keeps, the service
  looking at the shape alone; `user:*`, every person; and `public:anyone`, everyone. `user:*` is no sumida
  wildcard, since that would also hold for units and services: a person is checked as `bmo_signed_in:any` besides
  their own subjects, and every subject, of any kind, as `bmo_public:anyone`. `service:*` takes `viewer` and
  `editor` alone, and a service is checked as `bmo_any_service:any` besides its own name.
  The object is `<service>/<kind>:<id>`, the service and kind lowercase letters, digits, `-` and `_` (for example
  `agency/supervisor:<name>`, `agency/agent:<name>`, `agency/claude-login:<name>`, `agency/key:<id>`,
  `agency/model:<name>`, `agency/repository:<name>`, `agency/node:<name>`, and `<service>/stream:events`, the event
  stream of a unit the platform reads for the console's notices, on which the unit writes `system:root` as owner when
  it starts), or `platform:root`. It may be `<service>/<kind>:*`, standing for every object of the kind, which takes
  `viewer`, `editor`, `member` and `act_for` alone, so nobody owns or administers a whole kind. The relation is
  `owner`, `editor`, `viewer`, `member`, `admin` or `act_for`: `act_for` is the right of a service, or an object, to
  act for the people of a kind, `service:<namespace>` on `<namespace>/user:*`, and it implies nothing.
- **Each is a sumida tuple on the rules' `bmo_object` kind,** the object's full name its id, the unit subject
  written as `organization:<unit>#member`, a service as `bmo_service:<namespace>`, an object as
  `bmo_object:<name>`, a link as `bmo_link:<hash>`. Owning and administering are also editing and viewing, and
  editing is also viewing; `member` stands alone. What the rules do not take, a subject on a relation that never
  declared it, is refused as 400 where it is written. A tuple may end at `expiresAt`, in epoch milliseconds,
  which a link's tuple uses, and one past its time holds nothing. A relation holds on an object if it holds on the
  object itself or on the object standing for its kind.
- **`admin` on an object is also held by whoever governs its owner:** every platform administrator, and a head of
  the unit an owning user stands in, or of the owning unit, or of any unit above either. So one `admin` check
  answers who may govern a room or an agent. Nobody but a written owner holds `owner`, a platform administrator
  neither. The rules name the platform administrator; the heads above an owner are counted by this service, since
  sumida walks an arrow only through a relation read off the object's own table row, a `bmo_object` has no table,
  and a written relation, such as an owner, cannot be walked through.
- **A unit's relation reaches the people of the units below it.** A person is checked as themselves, their role
  and every unit from their own up to their company, a unit as itself and every unit above it.
- **The platform administrator's standing is `admin` on `platform:root`,** asked here as sumida's `superuser` on the
  platform (「The platform administrators」). It is never written or removed through these routes.
- **`POST /relations/check`** answers whether one relation holds, **`POST /relations/checks`** each of several in
  the order asked; a subject that does not stand holds nothing. **`PUT /relations`** writes one, again changing
  nothing, and **`DELETE /relations`** removes one, a relation that does not stand changing nothing. A write names
  a user or unit that stands; `system:root` always stands and takes `owner` alone.
- **A call writes only what a service's own people give.** An object standing for a kind, `user:*`, `service:*` and
  `public:anyone` are refused 400 on both writes: only a service's declaration (below) gives them. Where the call
  names a key, it writes on the objects named `<namespace>/…` of that key's service alone and is refused 403 on
  any other; a call with no key is taken as before.
- **`POST /relations/subjects`** lists exactly who `POST /relations/check` answers yes for, as each is written: users,
  then units, services, `service:*`, objects, links, `user:*`, `public:anyone`, and `system:root` where it owns the object, a unit
  standing for its people and the people of the units below it, `user:*` and `public:anyone` for everyone they hold
  for, owning and administering counted as editing
  and viewing and editing as viewing, and for `admin`, `editor` and `viewer` the platform administrators and the
  heads above the owner too. What is given for the object's whole kind is listed with the object's own. A unit that wants only the written owners asks for `owner`. On `platform:root` it
  lists every platform administrator, so a unit finds whom to tell of something the whole deployment must hear.
- **`POST /relations/objects`** lists the objects of one kind (`<service>/<kind>`) a subject holds a relation on,
  exactly those `POST /relations/check` answers yes for, so a unit lists what a person may see without asking one
  object at a time. Where the subject is a platform administrator and the relation is `admin`, `editor` or
  `viewer`, or holds the relation on the object standing for the whole kind, it answers `every` instead of a list.
- **`POST /callers/check`** is how a unit asks what the unit that called it may do, by the key that call carried:
  `{key, relation, object, for?}` answers `{caller, holds}`. A key the service does not know answers no caller and
  no hold. Without `for` it is whether `service:<caller>` holds the relation on the object. With `for`, a person
  `user:<id>`, both must hold: the caller holds `act_for` on `<service>/user:<id>`, `<service>` being the object's
  service, which `<service>/user:*` gives for every person, and the person holds the relation. A caller that acts
  for a person is no more than that person.
- **`PUT /relations/designed` is a service's declaration** of the relations its own design needs and why, as
  `{relations: [{subject, relation, object, why}]}`; the whole list replaces what the service declared before.
  It is made under the service's key and refused 401 without one. A line with no why or one the rules do not take
  is 400. No key is made under the name `common`.
- **A line on the service's own objects**, in `<namespace>/`, names its holder, `service:<namespace>`, `service:*`,
  `public:anyone`, `user:*`, `system:root` or an object, never a person or a unit by number or a link, or it opens
  the line to request. An opening's relation is `viewer`, `editor`, `member` or `act_for`, and its subject is
  `service:?`, any service that asks for the same object; a slot's facet `<slot>:<facet>`, any service that asks
  for that facet; or `approved:<slot>:<facet>`, the same once an administrator allows it. A slot is
  `common/<name>`, which services share, or one the platform names: `agency/machines`, `agency/cards`,
  `receiver/speech`, `web/raster` and `web/link-preview`. An opening's object may end `:?`, where the asking
  service's name stands. Nothing over `web/account-move`, `web/supply-hook`, `web/node-installs`, `web/room-reads`,
  `web/watching`, `web/right-decisions` or `secret/space` opens to request.
- **A line on another service's object is a request,** its subject `service:<namespace>` of the caller and its
  relation one an opening gives; any other is 400. A request is kept whether or not anything opens it, and gives its
  right only while an opening with the same relation answers it.
- **What stands is read off every declaration at once.** A right holds on a line naming the holder or on an open
  request, either alone, and its tuple, given by `designed`, is taken away when the last ground goes, never one a
  call wrote at run time.
- **An administrator decides on a request** (`PUT /relations/designed/decisions`
  `{service, relation, object, allowed}`), put by the console for the person it names. A right taken back stays off
  however often the service states it, and one under `approved:` waits for the allowing. A right already held when
  its request first meets an `approved:` opening is recorded as allowed. A line naming the holder gives its right
  whatever was decided.
- **`GET /relations/designed`** lists every service's declaration, services in name order. Each line says whether it
  is the right to act in a person's name; a request also says whether it is open, where it stands (`closed`,
  `waiting`, `given`, `refused`), whether it takes leave, when it first came, whether that was after the service's
  first requests, and whether a naming line gives it anyway.
- **This service declares its own relations as it starts,** from `relations.toml` at the repository's root, compiled
  in: each `[[relation]]` has a `subject`, `relation`, `object` and `why`, every object in `web/`. It writes them into
  its own store by the code `PUT /relations/designed` runs, with no call, and the whole list replaces what it declared
  before. What the design allows that is no relation between two principals, is written at run time, or is another
  unit's to declare stays in the file as a `# no relation:` comment. A unit that calls another acting for its
  people is named by the callee, which declares `act_for` for it on its own people; this file names the callers of
  this service the same way.
- **A bearer link holds a tuple as `link:<sha256 of its token>`.** An invitation's link holds `viewer` on
  `web/invite:<id>`, the id the first sixteen hex digits of that hash, and a password reset or email verification link
  `viewer` on `web/reset:<id>` or `web/verify:<id>`, the id its row's number. The tuple ends when the link does, and is
  taken away when the link is used, renewed, replaced or dropped. Whether the link opens is judged by the row it is kept
  as; the service writes the tuples of the links that stand as it starts.

### What attaches

The contract's text is bmo-app-sdk's `docs/attach.md`; this service keeps what it states and judges who states it.

- **An attachment is filed under the namespace of the key** that states it (`PUT /attachments`), and a key changes
  no other's. It may also say the slots it fills, the console section that opens its screen, the path a deletion
  calls and the sentences it shows; this service checks their shape alone. `DELETE /attachments/{namespace}` on the
  server's token is a removal's and takes that service's requests with it.
- **An owner record is stated under its label's namespace** (`PUT` and `DELETE /owners/{owner}`). Its revision is
  taken under a lock held to the commit, so a follower of `GET /owners?after=` passes no revision still to appear;
  an ask with nothing new is held a minute, and a stop of the service answers every one held.

### A room's callers

- **Membership is the call right.** Every member of a room calls their own supervisor into it by name: a console
  member, an account the receiver holds among the room's members, or a chat service's member whose sender is linked
  to a user, whose words reach the receiver over the chat service carrying the room. The receiver reads membership
  itself (its `docs/wake.md`, 「Who reaches the session」); no grant stands under it, and this service is not asked.
  Nobody manages a list of callers: no screen shows or changes who may call.
- **Letting a person into a room is the one act.** A console room's members are accounts, kept by the receiver; the
  console asks `POST /checks/entry` before it lets a person in or takes one out, and the receiver's membership is
  then the person's call right, with nothing written here.
- **Who may let a person in:** every member of the room, the one who opened it among them, a head of the opener's
  unit, a head of the organisation unit that leads the room, or a member the receiver grants the let-in right. A member is an account the receiver holds among the room's console members, read from
  the receiver as the check is made (`docs/boundary.md`, 「Calls the server makes」); whether the member may write in
  the room at all, by their rooms section and the room's privacy, is the console's to judge before it asks.
- **Who may take a member out:** the room's opener, a head of the opener's unit, a head of the unit that leads the
  room, or a member the receiver grants the take-out right,
  and no other member. A room opened in the console names its opener's own BMO as its leader, so its opener is its
  leader and the room belongs to the opener's unit; the check reads them through the room's leaders, the users who
  own a supervisor the room names, as the receiver answers them (`docs/boundary.md`, 「Calls the server makes」).
  **A room is led by the units the receiver's answer of its leaders names.** An organisation holds no supervisor
  (「Whose BMO a supervisor is」), so no unit is read off the agency's filing. A platform administrator acts in such a
  room only where he heads that unit, as any head does.
- **Only within the room's company.** The room stands in its leader's company, or the company of the unit that leads
  it, and a person of another company is never let in, by the administrator neither; a room standing in no company
  is bounded by the company of the one letting in. A room no account and no unit leads is let into by its members
  alone and nobody takes one out of it. Leaving is every member's own and asks no check.
- **The whole set is readable as a list.** The people a reader may let into a room answer the people directory's
  search and members list when either names the room, this rule and no other (「The people directory」); the console's
  대화상대 추가 opens on that list, so an empty one says the reader may let nobody in.

### The data move

- **`POST /accounts/move`** — the caller hands nothing of its own; any field it sends is passed over. The console's
  one account becomes the
  platform administrator's user, its password carried as it stands; a console holding more than one account is
  refused with 409. The service writes the whole move in one transaction with sumida's own machinery and marks it
  done in its own `settings` table; a second call answers that it is done and writes nothing.
- **It makes the deployment's first company and its default role,** `member`, which every user holds. The
  company is named `bmo` at first and may be renamed like any unit; nothing reads it by its name after the
  move. A user made outside an invitation, by the account command or for a sender, goes into the first
  company, the unit with no parent made before every other one.
- **What the move writes is the service's own:** the administrator's user and its standing, and that user's id on
  the console's own tables that are keyed by user. It links no sender: the owner links his own as every person does
  (「The owner's account」). A table of another unit is
  that unit's to key.

### The platform administrators

- **A platform administrator is a user holding sumida's `admin` on the platform's root.** The data move writes
  it for the console's one account, and the account command for every user it names `--administrator`
  (「The account command」), so a deployment may hold several. A user whose row carries sumida's `is_admin` flag
  is one too: an explicit flag an administrator sets on the row by hand, which no road of this service writes. That one relation is the whole of the standing:
  each of them passes every section, keeps the deployment's secret kinds, reads every contact detail and holds the
  platform's secret space, and the organisation's reads count them a head of every unit of their own company, the
  company their home unit stands in, and they write every link of the delegation chain, a unit's secret space with
  it (「Who changes a link」). The unit check, a unit's groups and a room's entry check are not among them (below,
  「A room's callers」). Every route that answers
  `administrator` of a user reads it,
  `GET /users` and `GET /users/{user}` among them. The relation taken away, the user is an administrator no more
  at the next call that asks.
- **The standing reaches every unit's settings and secrets.** A platform administrator writes every unit's and
  every person's link on the delegation chain, and so holds every unit's secret space, whether or not they head the
  unit (「Who changes a link」, 「The secret store」); a lock above a link withholds it from them as from anyone.
- **The standing gives no right to another company.** The organisation's reads — a company's
  catalogues, a person's posts, a unit's org memory and its writers, the units whose org memory a reader writes, a
  unit's line, everything under a unit and an acting appointment — reach a company other than a platform
  administrator's own only where that company made him a head, by sumida's `manage` on the unit the route names, as
  they reach it for anyone of another company; elsewhere they answer him as if nothing stood there. So it is of the
  reads whose reach is a whole company — the people directory's search and person read and a person's messenger
  accounts — where the unit that must have made him a head is the company's own. The people roster is the one
  whole-company read his standing does open (「The people roster」). The
  organisation's own routes, which his standing in `Owner-Key` opens (「Companies and organisation units」), stay
  his in every company, its head grants judged by that standing too (「Who names a unit's heads」). Naming himself
  head of a unit of another company is open to him as naming anyone is, and from then on he reaches that unit as
  its head.
- **No account is the deployment's own.** The user the data move made holds the platform administrator's
  relation as any other administrator does, and nothing else: no data without an owner falls to him, and no
  background work runs as him. Work the console does for nobody signed in is the console's own call, naming no
  account.
- **Only the user `Owner-Key` names is an administrator.** No header the caller sets, a role among them, grants
  the standing. A call naming no user is a unit's own, which the bearer token alone or a key holding the account model
  stands for (「Where it answers」): it reads the account
  model — the users, the units and a BMO profile to apply — and writes nothing.

### Users and senders

- **Every account has an identity on the record road,** the console's own, beside whatever chat services' identities
  it has. The receiver keeps it, one for each account, made the first time it is asked for and the same ever after
  (the receiver's `PUT /accounts/{account}/identity`), since a message the account says in the console is filed
  under a sender as every message is. For the account linked to the owner's sender the same call answers that
  sender, under which his console words are filed. It is linked to the account in `user_senders` exactly as any identity is, so
  everything keyed by an account's senders — its own words, what it has read, its acts on a message — reads it as
  one of them. The console names it by the name the account is shown by, the person's name or the login where none
  stands, handed as the identity's `name` as an account is made ready, once each time the console starts and as a
  person's name is changed, so every reading of the person on the receiver names them by it with no words sent.
- **`PUT /users/{user}/senders/{sender}`** — a sender linked to the user where it is linked to none, by the user
  themselves or a platform administrator, the user `Owner-Key` names as sumida stands them, whatever role the call
  claims; answers 204, and the
  same again where the link already stands. A sender linked to another user is refused 409 `sender-linked`, since a
  link is the person and moving it would move their grants. The console's server calls it as the account itself,
  with the account's record identity as it makes an account ready
  (「Invitations and a person's machine」), and once each time it starts for every user the service holds, so an
  account that stood before the record road gained its identity then; both calls are idempotent, so the start
  repeats nothing that stands.
- **`GET /senders/{sender}/user`** — the user a sender is linked to, or nothing found.
- **`POST /senders/users`** — of the senders asked, those linked to a user, each with that user and whether they
  may sign in. A user made for a sender alone, an invitation not yet accepted and an account that has left
  cannot; the console marks a room's member as a console user only where they can (`docs/web.md`, the room
  screen's 대화상대).
- **`POST /users/senders`** — of the users asked, each with the sender ids linked to them, in the order asked and
  each once; a user holding no sender answers with an empty list, and a user no table holds is absent. It is the
  one call that answers an account's every identity at once, so the console can dress each of them in the same face
  (`docs/web.md`, 「Profile photos」).
- **A user has a login and a person's name.** The login, sumida's user name, is what the person signs in with
  and what the routes below call `name`; the person's name, sumida's full name, is what people read them by, and
  every answer carries it as `fullName`, an empty string where none stands. A screen shows the person's name
  and the login only where none stands; the console's sign-in form and its 로그인 정보 show the login itself.
- **A login is one line of 1 to 254 characters with no control character,** the spaces around it trimmed; an
  email address is a login like any other. The console reads every login it is handed by this one rule — an
  invitation's acceptance, the sign-in, a rename on 로그인 정보 and the console's `scripts/user.ts` — so every login
  an invitation makes is one the sign-in takes.
- **`GET /users`** — every user, with their login, their person's name and whether they are a platform
  administrator, for an administrator alone.
- **`GET /users/{user}`** — a user's login, their person's name, whether they are a platform administrator
  (「The platform administrators」), and the sender ids linked to them; the console asks it for the signed-in user's
  standing. **`GET /users/{user}/senders`** answers the sender ids alone.
- **`POST /users/{user}/password`** — the current password and the next; refused with 401 where the current one
  does not match, and hashed as sumida hashes every password.
- **`POST /users/{user}/name`** — another name; refused with 409 where another user holds it.
- **`GET /users/{user}/profile`** — a user's person's name, job title, rank, duty, landline, mobile, email and
  profile message, each an empty string where the account keeps none; **`POST /users/{user}/profile`** writes
  the name, the job title and the three contact details whole, an empty value clearing it, the name trimmed, writes the rank, the
  duty and the message (`message`, trimmed) where the body names them and leaves them as they stand where it does
  not, and answers the profile as
  it now stands. Both are the account's holder's or an administrator's: the console hands on the login it acts
  for in `Owner-Key`, and any other login is refused 403 before a row is read or written. The
  person's name is sumida's own full name on `users`, so the directory and every answer above read the same one;
  the rest is kept in the service's own table, so sumida's `users` keeps the columns sumida made, and an account
  that keeps no profile has no row there and reads empty values.
- **A person's title is three things kept apart** (「Roles and unit kinds」):
  - **the rank,** one line of free text the profile keeps, such as a grade in the company's pay scale;
  - **the role,** one of the company's catalogue the person carries in their unit, set by the organisation and
    never by the profile;
  - **the duty,** free text of what the person is in charge of, one line or a few.
  The job title the profile keeps stands beside them as free text. **The one line a reader is shown as the
  person's title,** the `jobTitle` the directory and the roster answer, is composed from the rank and the role
  where either is set, the rank and then the role, joined as the server's language pack writes them; where
  neither is set it is the job title kept. The profile's own `jobTitle` is the text kept, so a form writes back
  what it read.
- **`GET /users/{user}/sections`** — one user's console sections, each with whether they may read and write
  it: the account's holder's or an administrator's. **`PUT /users/{user}/sections`** writes one user's set
  whole, by an administrator alone (「Console sections」).
- **`GET /users/search?q=&limit=`** — the people of the reader's own company and, for the platform
  administrator, of every further company that made him its head, whose name, unit, title, rank, role, duty or
  permitted contact details hold the words; at most 20 without a `limit`, and never more than 50.
- **`GET /users/{user}/person`** — one person of the reader's directory: their own company, and for the platform
  administrator those further companies too; 404 where the user does not stand or stands beyond the reader's
  reach (「The people directory」).
- **`GET /users/members`** — every person of the reader's own company who has not left, by user id, name and the
  name of their unit alone, with no limit (「The people directory」).

### Showing one's presence

- **Each account has one switch, to show its presence,** on unless the account turns it off. Off, nobody sees the
  account's presence or its last moment seen, every reader included, and typing stays shown (bmo-chat's
  `docs/presence.md`, 「Who sees what」).
- **The console keeps it,** in its own table `web_presence_hidden`, one row for each account that turned it off; it
  reads and writes the table and holds every reader's stream to it (`docs/web.md`, 「Presence and typing」). No route
  of the service carries it.

### Showing one's own photo

- **Each account has one switch, to show its own photo beside its own messages,** off unless the account turns it
  on (`docs/web.md`, 「대화방」).
- **The console keeps it,** in its own table `web_own_photo_shown`, one row for each account that turned it on,
  by its login, with the user where the sign-in has one. No route of the service carries it.

### Showing the thinking line

- **Each account has one switch, to show the thinking line on a room's screen,** on unless the account turns it off
  (`docs/web.md`, 「대화방」).
- **The console keeps it,** in its own table `web_room_thinking_hidden`, one row for each account that turned it
  off, by its login, with the user where the sign-in has one. No route of the service carries it.

### A person's own pinned rooms

- **Each account pins rooms for itself, in its own order,** beside the pinned order the receiver keeps for everyone
  (`docs/web.md`, 「고정」). No other account reads or changes it.
- **The console keeps it,** in its own table `web_pinned_rooms`, one row for each account that pinned a room, by its
  login, with the user where the sign-in has one: the room numbers as a list, first to last, at most 200.
- **The console reads it whole and changes it one room at a time,** through its own `GET` and `PATCH
  /api/pinned-rooms`, as the signed-in account's alone. A change names a `room` and whether it is `pinned`, and may
  name the pinned room it goes `before`, null for the end; it answers the list it leaves. Changes made at once, from
  two tabs or two devices, are made one after another on the row, so each stands. No route of the service carries it.
- **A new pin past 200 is refused,** 413, and never cut to fit. A pinned room the account's room list does not hold
  counts and stays where it is, whatever is changed around it.
- **A room given another number is read and changed under the number it has now,** which the console's server asks of
  the receiver, so the new number is answered even before the rows are moved (`docs/boundary.md`, 「A room given another
  number」).
  - **It is stored under the old one until the service is told of the move,** a room pinned meanwhile among them, so a
    move undone before that leaves the pin where it was and the next read answers the old number. An account that had
    pinned both numbers keeps both till then, answered once.
  - **`POST /room-moves` puts the new number in every list that held the old,** whether or not its account reads the
    room. An old number stored past it, as a change made beside the move may leave one, takes the new one with the next
    change.
  - **A room whose new number the account does not read** is answered under the old one until the rows are moved, and
    under the new one from there on.
  - **Each ask of the receiver is waited on for five seconds.** Where it cannot say in that time which rooms moved, the
    read or the change is refused and the list stands as it was; a change already written stands, and is answered under
    the numbers known before it.

### Whose BMO a supervisor is

- **A supervisor is the BMO of the account the agency files it under** (its `ownerAccount`). An organisation holds
  none: it declares agents for its people instead. Nothing else decides whose a supervisor is: its name, a person's
  BMO's `u<user>` among them, decides nothing, and the agency's settling files every row standing under no account
  under the administrator's account (its `docs/agent-ownership.md`, 「What the supervisor's row carries」).
- **A supervisor the agency files under no account is nobody's, and no act is taken up for it.** It
  stands in no list of the console's, and every route naming it answers as if it did not stand — to a platform
  administrator as to anyone else; the agency likewise refuses such a row its sends rather than run it as anyone's.
- **Everything that asks whose a supervisor is reads it so:** a person's own agents and the log and run figures they read,
  the BMO beside a group room, the supervisor a group room may name, whose profile picture a reader sees, and whether
  an account made ready already holds a supervisor of its own, so an account standing with one is given none again.

### The owner's account

- **The owner is a person like any other:** he links his senders to his account as every person does
  (「Users and senders」), and the console neither picks his account from the sender the receiver names as the
  owner's nor links any sender for him. His words in the console go on the one road every account speaks on and
  stand under his account's record identity.
- **What a talk or a job's question opens is a console section's permission,** never who the owner is: a job's
  questions and an item's talk under `live`, a document's talk under `documents` (「Console sections」).

### Console sections

- **A console section is one entry of the console's navigation,** a screen of the sidebar's sections, the
  rooms and the account beside them, or one part of agent management's screen, whose five tabs are
  its five parts, or `live`, what runs now, which no one screen holds and every screen that shows a run reads. Each screen is named by the first part of its path; each part of agent management is named
  by its tab:

  | Section | The screen |
  |---|---|
  | `live` | what runs now, read across the console: the bot's live picture, the queue and its items, the questions and the deployment |
  | `mail` | bmo-mail's screen |
  | `siren` | the cache siren |
  | `db` | the console's database |
  | `files` | bmo-drive's screen |
  | `artifact` | bmo-artifact's screen |
  | `documents` | the document viewer |
  | `code` | bmo-review's screen |
  | `supervisors` | agent management's 에이전트 tab, the supervisors and the roles' agents with what each is doing now |
  | `roles` | agent management's roles tab |
  | `repositories` | agent management's repositories tab |
  | `models` | agent management's registered models tab |
  | `model-files` | agent management's model files tab |
  | `research` | the research screen |
  | `monitor` | the machines and the card board |
  | `remote` | bmo-remote's screen |
  | `brain` | the brain's screen |
  | `rooms` | the reader's rooms and their messages |
  | `account` | the reader's own account, its settings and its secrets |
  | `supply` | the account screen's settings section supply |

- **Agent management's screen opens on any one of its parts the reader may read,** and each tab on its own
  part alone. Its shared reads — the agent list, a provider's models, the provider switches and the fallback,
  an agent's face and tool marks — open on any part read; the provider switches are changed on the 공급자 tab of the 플랫폼 screen with the platform
  chosen, and the fallback on its 공급 tab with the platform chosen, which only the administrator opens. An agent's own page stands under the three parts
  whose rows open it: the supervisors, the roles and the repositories.

- **A section's permission is two relations of the deployment's rules,** `read` and `write`, on a
  `bmo_section` object named by the section. They are checked through sumida's point check as every other
  relation is (`server/src/bmo.sz`); a write is also a read, so nobody changes what they may not see.
- **Every platform administrator passes every section.**
- **A user's grants are sumida's relation tuples,** so the service keeps no table of them. One user's set is
  written whole, and a section named no more is taken away.
- **The administrator writes anyone's set, and a head the set of a person standing in a unit they head,** the
  person's home unit or a unit where they hold a post, at it or below it. A head passes on only what the platform
  gave them: a write that would change a section's read or write the head does not hold themselves is refused 403
  `forbidden` whole, so a head gives no section and takes none away beyond their own. The person, the administrator
  and such a head read the set; nobody else does.
- **The defaults in force let a person use the console as a messenger of its own:** `rooms` read and written,
  so a person reads their rooms, speaks in them and in their own BMO's private room, and opens a room, with no
  grant asked of anyone; `account` read and
  written, `supply` read and written so every person with an account reaches their own supply settings
  (「Supply」 below), and the sections of the screens units bring that a member could open — `mail`, `files`, `artifact`,
  `code`, `remote` and `brain` — read. A screen whose manifest names the administrator alone stays closed to a
  member by that manifest, whatever its section says. A user made by the account command or linked to a sender
  is given the defaults, and the users who stood before this surface did are given them once, as the service
  starts against a database where that seeding has not run. A user whose administrator has since taken every
  section away keeps none.
- **A user given the defaults before they held the rooms' write is given it once,** as the service starts
  against a database where that has not run: every user whose rooms read was written as a default, by whichever
  road made the user, and who holds no rooms write. A user an administrator set by hand keeps what was set.
- **The console reads them for its navigation and its route guard.** A reader sees only the sections they may
  read, and a route of a section they may not read or write answers them as if nothing stood there. A screen a
  unit brings is held to its manifest's role as well, so a section alone never opens a screen the unit keeps
  for the administrator.

### Companies and organisation units

- **An organisation unit is one of sumida's organisations,** and the units of a deployment form sumida's tree of
  them. A unit standing at the top of the tree, with no parent, is a **company**; every other unit belongs to the
  company at the top of its branch, and a company holds units under units to any depth. The words a company calls its units by — division, centre, team, part — are
  their names alone, and nothing here reads a meaning into them (`STRUCTURE.md`, 「Terms」).
- **A user has one home unit,** the organisation sumida keeps on the user, at any depth of the tree. It alone
  decides their company, their path and which heads read the works assigned to them, and `GET /users/{user}/unit`
  answers it. Beside it a person may hold posts in other units of the same company (「Concurrent posts」).
- **A person's place in their unit is its head or a member,** the two places a move and an invitation name, and
  it is the one authority a unit gives. Beside it a person may carry one role of their company's catalogue in
  their home unit, and one in each post (「Roles and unit kinds」); a role is a fact others read, such as an
  approval rule naming the holder of a role, and it opens nothing by itself. What a person may open in the console
  is neither's: it is their own sections, set one person at a time (「Console sections」).
- **A unit may carry three attributes beside its name and parent:** a kind of its company's list, a short name, and
  the unit it reports to.
  - **The kind** is a label in the company's own words, such as site, branch or task force. It is shown and may
    narrow a list, and no permission, check or behaviour of any unit reads it (`STRUCTURE.md`, 「Terms」).
  - **The short name** is what the company numbers a unit's letters by: one line of 1 to 20 characters, no two
    units of one company holding the same, case set aside.
  - **The unit it reports to** is the unit of the same company its matters go up through, where that is not its
    parent: a site standing under its division whose matters a head-office team reviews. Where none is set the
    parent stands in its place. It changes nothing of the tree: who heads the unit, what stands under it and every
    check read the tree as they did.
- **A unit's head is a `manager` of it in sumida's rules,** granted as a relation tuple on the unit. sumida's
  `manage` permission reads the tuple on the unit and on every unit above it, so a head heads their own unit and
  everything below it. The organisation's own reads count every platform administrator a head of every unit of
  his own company as well, and of another company's only where he holds its `manage`; the delegation chain and
  a unit's secret space read sumida's `manage` alone (「The platform administrators」).
- **`GET /users/{user}/unit`** answers the user's unit, its company and the path between them, from the company
  down to the unit, so a caller tells whether one unit stands under another without a call of its own.
- **`GET /units/{unit}`** answers a unit: its name, its parent, its company, its path, the units directly under
  it, the users granted head of it directly, and the users standing in it; and beside them its kind, its short
  name and the unit it reports to, the roles its people carry, the people holding a post in it, and the person
  acting for its head while an appointment runs. The fields it answered before keep their shape: `heads` and
  `members` stay lists of user ids, so a reader that reads them reads what it read.
- **`POST /checks/unit`** answers whether a user heads a unit: sumida's point check of `manage` on the unit, so a
  head of a unit above it is a head of it too, and so is a person whose acting appointment runs (「Acting」).
- **Making, naming and moving units, setting their kind, short name and the unit they report to, and placing
  users in them** are the platform administrator's, on the routes `docs/boundary.md` lists under 「Organisation
  units」, opened by sumida's word on the user `Owner-Key` names; making, naming, moving and deleting units are also a head's where
  tree editing lets them (below). Granting and taking away a unit's heads is judged otherwise
  (「Who names a unit's heads」). A unit stays in its company: a move under a parent of
  another company, or under the unit itself or one below it, is refused, and a unit with no parent is a new
  company. A unit reports to a unit of its own company alone, and never so that its line passes one unit twice
  (「The line of a unit」): a unit to report to of another company is refused as a parent of another company is,
  and one that would make the line come round, or a parent move that would, as a move under itself is. sumida
  rebuilds its tree as the units change, so every check reads the tree as it now stands.
- **Several people are moved into one unit in one act,** each with their place in it, its head or a member, and
  where the act names one, their role there. The act names, for each person, the unit they stood in when it was
  shown, and is written in one transaction, so a person moved by someone else since, an account that has left, a
  role their new unit's company does not keep, or a person or unit that does not stand refuses it whole and
  nobody is moved. A person coming from another unit is no longer granted head of the unit they leave, since
  heading a unit one has left would keep its permissions; a grant on a unit above it is the higher unit's and
  stays, and so does the grant a post carries. They carry no role there until the act names one. A person
  already standing in the unit keeps standing there and takes the place named, and keeps their role where the
  act names none, so one act also changes a place or a role without a move. A person moved into a unit where
  they hold a post loses the post, the unit being their home now; a person moved into another company loses
  every post, since a post stands in the home unit's company alone. Placing one person in a unit
  (`PUT /users/{user}/unit`) moves them as a move does, but for heads, which it leaves as they stand: the role
  they carried stood in the unit they left and goes with it, and their posts end as above.
- **Tree editing by heads:** a unit is open to tree editing where the platform administrator or a head of its parent
  opened it (`PUT /units/{unit}/tree-edit`, kept in `unit_tree_edits`); no head opens their own unit, and a company
  is opened by the administrator alone. An open unit the caller heads is an editing root for them:
  - a unit is made under a parent with an editing root on its path, the parent itself included;
  - a unit is renamed, given its attributes or deleted where an editing root stands strictly above it;
  - a unit is moved where one and the same editing root stands strictly above it and at or above its new parent;
  - anything else is 403 `forbidden`, a unit that does not stand 404 first. A head never makes a company.
  `GET /units/tree?company=` answers the units of a company the caller heads, in tree order, each with whether it is
  open and whether the caller may open it, edit under it and edit it; the administrator reads every unit.
- **Who names a unit's heads:** `PUT` and `DELETE /units/{unit}/heads/{user}` are judged by the caller
  `Owner-Key` names, so a company names its own heads:
  - a head of a unit above the unit, by sumida's `manage` on its parent, grants and takes its heads, so a head
    names the heads of every unit below their own; the platform administrator counts a head of every unit of his
    own company, as the organisation's reads count him;
  - the platform administrator, by sumida's `admin` on the platform's root, grants and takes the heads of every
    unit of every company, himself among those he names, so a new company gets its first head from him; a company's
    own unit, which has none above it, gets its heads from him alone;
  - anyone else is refused 403 `forbidden`, and a call whose `Owner-Key` names no user of the deployment alike.
- **The console's 플랫폼 screen,** its 조직도 tab, draws the units as a tree and does each of these for
  the administrator (`docs/web.md`, 「조직도」).

### A unit's picture

- **Every unit may carry a picture of its own,** a company and every unit under it alike: the face it stands with
  wherever it is listed, drawn or chosen. A unit with none stands as the mark its reader draws for a unit.
- **Whoever changes a unit's name sets, changes and takes away its picture,** on the same judgement as
  `PATCH /units/{unit}`: the platform administrator, by sumida's word on the user `Owner-Key` names. No other caller has a road of
  its own to it.
- **A picture is taken as every picture this service keeps is** (「A person's BMO profile」): the bytes as they are,
  a PNG, JPEG, WebP or GIF of at most 10 MB, anything else refused 400 `not-a-picture` and more 413
  `picture-too-large`. A unit keeps one, with its type, who set it and when; setting another replaces it.
- **Its address travels with the unit.** Every unit reference the organisation's own routes answer —
  `GET /units/{unit}` (the unit, its company, its path and its children), each row of `GET /units`, and
  `GET /users/{user}/unit` (the unit, its company and its path), each unit of `GET /units/{unit}/subtree`, the
  read the other units take a tree from, and each unit of the lists a reader chooses a unit from —
  `GET /invites/units`, `GET /org-memory/units` and `GET /units/{unit}/agent-permissions` — carries `picture?`: the path of this service's
  `GET /units/{unit}/picture` with `v`, the moment the picture was set, so the address changes as the picture does
  and a caller keeps what it read under one address for good. It is absent where no picture stands. A caller reads
  the bytes on its own road to this service and serves them to its own screens; no caller asks a browser to reach
  this service. A path another answer carries — a person's in the roster, a post's, an invitation's — carries it the
  same way; a reference that stands alone elsewhere, such as a line's step or a history entry, may carry none, and
  its reader takes the unit's own answer for it.
- **The picture goes with its unit:** the permanent delete removes it (「Deleting a unit or a company」).

### A person's picture

- **A person may register one picture of their own,** the face the console shows them with under every number they
  speak from (`docs/web.md`, 「Profile photos」). It is kept here, never in the receiver's slot a chat service's newer
  picture would displace, so what a chat service hands in never changes it.
- **The person themselves and a platform administrator set and take it away** (`PUT` and `DELETE
  /users/{user}/picture`); a unit's own call, an administrator and the person read it (`GET`). A picture is taken as
  every picture this service keeps is (「A unit's picture」); setting another replaces it.
- **`GET /user-pictures` lists who registered one and when,** for a unit's own call and an administrator, so a caller
  draws every face from one read and names each address by the moment its picture was set.
- **The picture goes with its account:** the permanent delete removes it (「Deleting an account for good」).

### Roles and unit kinds

- **Each company keeps two lists in its own words:** its roles, ordered lowest first, and its unit kinds. An
  entry is a key, which stays as long as the entry does and is what other units name it by, and a name, which a
  person reads and the company may change. A role also has its place in the order, counted from 1 for the lowest.
  The company's words are its data: no code here or in any unit names a role or a kind, and an approval rule that
  names a role names it by its key.
- **A key** is 1 to 40 characters of lowercase letters, digits and hyphens, beginning with a letter; **a name** one
  line of 1 to 40 characters. A list holds at most 100 entries, no two of one key and no two of one name, case set
  aside. A list out of that shape is refused 400 `bad-catalogue`.
- **A list is written whole,** in its order, so a reorder, a rename, an addition and a removal are one act. An
  entry still in use is never removed: a role a person carries in their home unit or in a post is refused 409
  `role-held`, and a kind a unit carries 409 `kind-held`, so whoever edits the list moves those people or units
  first.
- **Who keeps them:** a head of the company's own unit, the unit with no parent, writes them, and so does the
  platform administrator in his own company. Anyone standing in the company reads them, and so does a head of the
  company's own unit, and a unit acting for one of them, which calls with that person in `Owner-Key`, as a
  company's own services do; anyone else, a platform administrator of another company among them, is answered
  as if no such company stood.
- **A role is carried in a unit:** at most one in a person's home unit, set by the move that places them
  (「Companies and organisation units」), and at most one in each post (「Concurrent posts」). It is always one of
  the catalogue of the unit's company; a key the catalogue does not hold is refused 400 `no-such-role`.
- **A kind is carried by a unit,** at most one, of its company's list, set on the unit's form; a key the list does
  not hold is refused 400 `no-such-kind`. Two answers change with it and no other: the units listed by kind and the
  roster narrowed by kind (「The people roster」). A test holds every other answer the same with a unit's kind set,
  changed and taken away.

### Concurrent posts

- **A post is a person's standing in a unit other than their home unit,** of the same company, with a role of the
  catalogue or none, and with the unit's head granted or not. A person holds at most one post in a unit and none in
  their home unit.
- **What a post does:**
  - it lists the person in that unit, marked concurrent, apart from the unit's members, so `members` stays the
    people whose home unit it is;
  - it puts them in that unit's line, holding their post's role there (「The line of a unit」);
  - it counts, marked, where the roster is narrowed by unit or by kind (「The people roster」);
  - it may carry a head grant on the unit, which a move of the person's home unit leaves standing and taking the
    post takes away.
- **What a post does not do:** it decides nothing of the person's company, path or the heads who read the works
  assigned to them, which are their home unit's, and gives no authority but the head grant it carries. Reading
  what is shared to a unit through a post, the documents another unit shares with it among them, is not
  provided: such a unit reads a person's home unit (`GET /users/{user}/unit`), so a post opens nothing shared to
  its unit.
- **Who gives and takes a post:** a head of the unit or of a unit above it, by sumida's `manage` on the unit, and
  the platform administrator in his own company. Giving a post that stands again changes its role and its head grant.
- **A post ends** when it is taken away, when the person is moved into its unit as their home, when they are moved
  into another company, and when they leave (「A person who leaves」): a person who leaves loses every post.
- **`GET /users/{user}/posts`** answers a person's posts, each with its unit and path, its role, whether it carries
  the unit's head, and when and by whom it was given; for anyone of the person's company and a head of their home
  unit, and as if nothing stood there for anyone else, a platform administrator of another company among them.

### Acting

- **A person may be named to act for a unit's head for a period.** While the appointment runs they pass the unit
  check as a head does (`manage` on the unit and every unit below it) and are marked acting wherever heads are
  listed: the unit's own answer, the administrator's list of units, the line of a unit and the roster. When its end
  passes the standing ends with no further act.
- **An appointment is a head grant with an end and a mark.** The grant is sumida's `manager` tuple on the unit
  with its `expires_at` at the appointment's end, which sumida's check reads, so the check needs nothing of its own;
  the mark is the service's own record of the appointment, which says the grant is an acting one, who named it and
  when.
- **It starts as it is made** and runs to the end it names, a moment still to come. A unit has at most one
  appointment running: naming another person ends the one that runs, and naming the same person again moves its
  end. It may be ended before its end by the same callers who make it.
- **Who appoints:** a head of a unit above the unit, by sumida's `manage` on its parent, and the platform
  administrator in his own company; a company's own unit, having none above it, is a platform administrator's
  alone, in his own company or where he heads the company's own unit. The person named stands in the
  unit's company and has not left.
- **A person already granted the unit's head lastingly is not appointed** (409 `already-head`), and a lasting head
  grant on the unit ends a running appointment of the same person, the lasting grant taking its place. A move out
  of their home unit that takes its head grant away ends an appointment on that unit as well, and so does leaving.

### The line of a unit

- **A unit's line is the chain its matters go up:** from the unit, to the unit it reports to where one is set and
  to its parent otherwise, and so on up to its company. No line passes one unit twice; setting a unit to report to,
  or moving a unit, so that one would is refused 409 `cycle`.
- **`GET /units/{unit}/line`** answers the chain, the unit first, each step with its unit, its kind and short
  name, how it was reached (the unit it reports to or its parent), its heads with the acting one marked, and the
  people holding each role there: those whose home unit it is with that role, and those whose post there carries
  it, marked concurrent.
- **`GET /units/{unit}/line/{role}`** answers who stands for one role for the unit:
  1. the holders of that role at the nearest step of the line holding any, all of them where several do;
  2. where no step holds it, the holders of the next lower role of the catalogue, read the same way along the
     line, then of the role below that, down to the lowest; the answer is then marked acting, with its reason,
     `no-holder`, that nobody on the line holds the role asked, and the role the holders hold;
  3. nobody, where no step holds that role or any lower one.
  It answers the rule that where a unit holds nobody in a role, the holder of the next lower role acts. An acting
  appointment gives head standing and no role, so it answers the first read's heads and not this
  one.
- **Both read for anyone of the unit's company and a head of the unit,** with the reader in `Owner-Key`; a unit
  of another company the reader heads not, a platform administrator's alike, and a role key its catalogue does
  not hold, is answered 404 as if nothing stood there.

### Everyone under a unit

- **`GET /units/{unit}/subtree`** answers a unit and every unit below it in one read, so a view of everyone a head
  heads needs no walk from one unit to its children. The units stand in tree order: the asked unit first, and
  each unit followed by every unit under it before its next sibling, siblings in the order a unit's `children`
  stand in (by name, then by id).
- **Each unit carries** its id, its name, its parent (absent for a company), its kind and short name where set,
  and the people standing in it, each with their name (the person's name, the login where none stands), in the
  order of their names, then their ids:
  - its heads granted directly, as a line's heads are: each marked acting where the grant is a running
    appointment's (「Acting」) and concurrent where the person holds a post in it; a head of a unit above stands
    under that unit alone;
  - its members, the people whose home unit it is, each with the role they carry there and whether their account
    has left (「A person who leaves」);
  - the people holding a post in it (「Concurrent posts」), each with the post's role and whether it carries the
    unit's head.
- **Who reads it:** a head of the unit or of a unit above it by sumida's `manage` on the unit, and the platform
  administrator in his own company, so an acting head reads it while the appointment runs and a head through a post as any head does; the
  reader is named in `Owner-Key`. A reader of the unit's company who heads neither is refused 403, and a unit of
  another company the reader heads not is answered 404 as if nothing stood there, a platform administrator's
  alike, so the read says nothing across companies.

### A unit's org memory

- **A unit's org memory is what every agent serving a person of the unit, or of a unit under it, shares:** the
  company's industry, a team's working hours, where its site photographs go. The brain keeps it, in an org brain of
  its own for each unit (the brain's `docs/design.md`, 「Org brains」); the brain calls no unit, so who may write it
  is this service's to say, and its caller asks before every write.
- **Who writes it:** a head of the unit, by sumida's `manage` on it, so a head of a unit above, a person whose acting
  appointment runs and a platform administrator in his own company too; and a person a head has granted the unit's
  org memory write. Being a platform administrator writes no unit's org memory of another company.
  A head's and a holder's word is a fact at once; anyone else's is a proposal, which a writer accepts or declines.
- **The grant is a relation of the deployment's rules,** `write` on a `bmo_org_memory` object named by the unit's id
  (`server/src/bmo.sz`), so the service keeps no table of it; the tuple names who gave it. It is the unit's alone: it
  reaches no unit under it, and it gives nothing else a head holds, so giving and taking it, the unit's people and its
  settings stay the heads'.
- **Who gives and takes it:** a head of the unit, by sumida's `manage` on it, and the platform administrator in his
  own company, with the one acting named in `Owner-Key`. It is given to a person of the unit's company who has not left: a person of
  another company is refused 409 `other-company` and one who left 409 `left`. Giving it again, or taking away a grant
  nobody holds, changes nothing.
- **`GET /units/{unit}/memory-writers`** answers the people holding the grant on the unit, each with their name, the
  login where none stands, and who gave it where a person did, for whoever gives the grant; a reader of the unit's
  company who heads it not is refused 403, and a unit of another company the reader heads not, a platform
  administrator's alike, is answered 404.
- **`GET /org-memory/units`** answers the units whose org memory the reader in `Owner-Key` writes, in the tree's
  order, each with its parent, its picture's address (「A unit's picture」), its company and whether the reader
  heads it: the units they head, every unit of
  his own company for a platform administrator, and those they hold the grant on.
- **`POST /checks/org-memory`** answers whether a user writes a unit's org memory, by heading it as the
  organisation's reads count a head or holding its grant, the grant asked for named as `bmo_org_memory:<unit>#may_write`, so a caller names the brain write's standing
  from it: `head` where it is allowed, `member` where it is not.
- **A memory about one person** stands in a unit's org memory only as what the organisation may know of them — their
  role, the duties they carry, how they prefer to be reached — and is marked shared (the brain's `docs/design.md`,
  「Org brains」). A writer of the unit writes one about a person standing in the unit or under it, who is of the unit's
  company and has not left; the person writes their own into their home unit's org memory, under the standing
  `person`, which the brain takes as a head's word for a shared memory about them alone. Anyone else's word on a
  person stays a proposal. Their circumstances, their health and any evaluation of them stay in their agents' own
  brains, and nothing of those is carried into an org memory by itself: a writer or the person puts it there.
- **Whether a person's agents read the org memory at all,** and the platform's base beside it, is the brain's two
  kinds of the delegation chain, `brain.organisation` and `brain.global`, declared by the brain's deployment (the
  brain's `docs/design.md`, 「The layers a reading takes」): a company or a unit turns either off for the people under
  it, and no unit below turns it on again.

### A person's history

- **Every change of a person's place is kept:** a move of their home unit, a role set or taken away, a head granted
  or taken away, an acting appointment made or ended early, a post given, changed or taken away, and leaving. Each
  entry holds who it was of, what changed, the unit it changed in and the unit they came from where they moved, the
  role before and after by its key and the name it had then, an appointment's end, who did it and when. A change made
  where no person stands behind the call, as the account command's, keeps no one as its doer.
- **The history holds what was done since the service kept it;** an appointment that runs to its end adds nothing
  as it ends, its entry naming the end.
- **Nothing in it is changed or removed while the person stands.** Deleting the account for good removes it with
  the account (「Deleting an account for good」). It is read on the roster's person read (「The people roster」), by the
  administrator and a head of the company's own unit.

### A person's BMO profile

- **Every account's own BMO stands under a profile:** the name it is called, the names that call it in a room, its
  and its picture; its persona is its supervisor's own, set on the supervisor's pieces on the agency and on no profile
  here. The account's own BMO is the supervisor the account owns (「Whose BMO a supervisor is」) that it was given as
  it was made ready, named `u<user>`, the one a person calls 내 BMO. Any other supervisor the account owns — one added
  under it by its own name — keeps the name, the call names and the picture it stands with, as the owner's own BMO and
  the supervisor that answers rooms naming none do.
- **The service is where the profile is decided.** It keeps a company's default, each person's own choice and who
  may make one, and answers the profile that stands for a person. The agency keeps the supervisor's label and call
  names, and the receiver its picture, as the console applies them from this answer (`docs/web.md`,
  「A person's BMO profile on the agency and the receiver」); neither decides one.
- **An organisation sets a default for its people's BMOs:** a name and the names that call it, each a setting of the
  delegation chain (「The delegation chain」): `agent-profile.name`, a text, and `agent-profile.call-names`, a list
  this service judges. A default carries no picture. Each is
  held at the platform's link and a unit's, resolved nearest first down the person's units, so a unit below the
  company sets its own where the company leaves it open and a company's lock holds its own for every unit below
  it. Any part may stand empty. The company's own default is set on the company's routes below by the company's
  heads — a head of the company unit itself, by sumida's `manage` on it, a platform administrator only where he heads
  it so — and a unit's below it on the chain's own routes by that unit's heads. The platform's own name and call
  names, the default of every company that sets none, are the platform administrator's, on the platform's route
  below.
- **A person may set their own,** where they may personalise their BMO: a name, the names that call it and a
  picture. Each part may stand empty. What is set is kept whether or not it may be used, so a permission taken
  away and given back finds it as it was.
- **Each part of the profile stands by one order:**
  1. the person's own part, where they may personalise their BMO and the part is set;
  2. the organisation's default part, the nearest unit's of the person's path that sets it;
  3. the deployment's own: the name the language pack gives a BMO, the label alone and no further names to call it by.
  The picture stands by the person's own alone: their own where they may personalise their BMO and set one, and none
  otherwise, the BMO then shown by its letter; an organisation's picture never stands in.
  Nothing of one person's profile reaches another.
- **Whether a person is given a BMO as they sign up is set on a unit or for the platform.** It is the delegation
  chain's `agent-profile.given`, a flag resolved nearest first down the person's path, given where nothing is set, so an
  organisation's table of the supervisors its people are given may stand empty: the console makes no BMO at the
  sign-up of a person whose path resolves it to false, and makes one at the sign-up of anyone else. A head of a unit
  sets it for the unit and the units below, and a platform administrator for every link.
- **Whether a person may personalise their BMO is set as 허용 or 허용 안 함 on a person, on a unit or for the platform.** It
  is the delegation chain's `agent-profile.personalize` (「The delegation chain」), a flag resolved nearest first: the
  person's own setting, then their unit's, then each unit above it up to the company, then the platform's own. Where
  none of them is set it is withheld: nothing is open until it is granted. The question is asked of the rules
  (`bmo.sz`), of whether a caller may personalise the BMO a user owns: that BMO is a kind of its own keyed by the
  users row, so every person has one with nothing written for it, its owner is the user, and `has_admin` is the
  rules' `platform:root->superuser`. The caller passes as whoever has `has_admin` on it, whatever the chain says, or
  as its owner where the chain allows; no code here branches on who is an administrator. The chain's flag is
  resolved nearest first with locks, which a rule cannot say, so the service adds it to the owner's term itself. A
  platform administrator therefore may personalise their own BMO and any other person's, through the rules' `has_admin`.
  An administrator's own profile and own-BMO screen hold only what their account owns.
- **Who sets it:** whoever the rules give `bmo_personalize` on the unit, an organisation permission `manage |
  platform:root->superuser`: a unit's head on that unit and every unit below it, and on every person standing in one
  of them, by sumida's `manage` on the unit, and a platform administrator on every unit and person, as he writes every
  link of the delegation chain, the platform's own too. Standing is sumida's word on the user
  `Owner-Key` names, never the role a call claims. A setting is taken away by setting it to follow the unit above,
  which removes it. Where a unit above locks the setting on the chain, a change below the lock is refused 409
  `locked`, whoever makes it, and what was set below it stands unread.
- **The routes.** Each takes the login it is made for in `Owner-Key`, whose standing — a platform administrator, a
  head — is sumida's word on that user; a call naming no user is a unit's own, which the bearer token alone or a key holding the account model
  stands for: the console reads a profile with it to apply it, and it reads what a head reads and changes nothing. A caller the route does not name is refused 403 `forbidden`, a company or unit that does not stand 404
  `not-found`, and a unit that is no company where a company is named 404 `not-found` as well.
  - **`GET /companies/{company}/agent`** answers the company's own default, `name?` and `callNames`, its own link's
    values, for a platform administrator and anyone of the company; **`PUT`**
    with `name?` and `callNames` writes them on the company's link and answers the default as it stands, for the
    company's heads, refused 409 `locked` where the platform locks them.
  - **`GET /platform/agent`** answers the platform's own default the same way, `name?` and `callNames`, for any
    caller; **`PUT`** with `name?` and `callNames` writes them on the platform's link and answers
    it as it stands, for the platform administrator alone.
  - **`GET /lent-pictures`**, **`GET`** and **`DELETE /lent-pictures/{company}`**, for a unit's own call alone: the
    pictures companies once lent their people's BMOs, kept by the migration that ended the company picture only until
    the console has told them from a picture set on a BMO itself (`docs/web.md`, 「Profile photos」). The list answers
    `companies`; a picture's read its bytes with their type, 404 `not-found` where none is kept; the delete 204.
  - **`GET /users/{user}/agent`** answers the profile standing for the user: `personalize`, whether they may
    personalise their BMO; `company?`, their company as a unit reference; `name`, `callNames` and `picture`, each with `from`,
    `own`, `company` (the organisation's default, whichever unit of the person's path set it) or `deployment`, and the value where it is text (`name?`, `callNames`; the
    deployment's name is null, for the console's pack to say); and `own`, the person's own parts as kept, `name?`,
    `callNames` and `picture`. For the user themselves and a head of the user's unit.
  - **`GET /users/{user}/agent/picture`** answers the bytes of the picture standing for the user, their own, 404
    `not-found` where none stands, for the same callers.
  - **`PUT /users/{user}/agent`** with `name?` and `callNames` replaces the person's own parts and answers
    the profile as it stands; **`PUT` and `DELETE /users/{user}/agent/picture`** set and take away their own picture
    as the company's are. For whoever may personalise that BMO: the user themselves where the chain allows, or a
    platform administrator whatever it says, who may so set another person's own parts. Those parts are kept, and
    take effect only where the person's own flag allows. Any other caller is refused 403 `forbidden`, and the user
    themselves where the chain withholds it 403 `personalize-withheld`, so nothing is kept for them.
  - **`GET /units/{unit}/agent-permissions`** answers `units`, the unit and every unit below it, each after its
    parent, each with its `id`, `name`, `picture?` (「A unit's picture」), `parent?` (absent for a company alone),
    `setting` (`allow`, `deny` or
    `inherit`) and `allowed`, what a person standing in it with no setting of their own resolves to; and `people`,
    every person standing in one of them, each with `user`, `name` (the person's name, the login where none
    stands), `unit`, the unit they stand in, `setting` and `allowed`. For the platform administrator and a head of the unit.
  - **`PUT /units/{unit}/agent-permission`** and **`PUT /users/{user}/agent-permission`** with `setting` set it, `inherit`
    removing it, and answer 204; for the platform administrator and a head of the unit, or of the person's unit.
  - A name is one line of 1 to 40 characters, a call name 1 to 40 with no comma, at most 10 of them and no two the same
    but for case, and a persona at most 100,000 characters, the agency's ceiling for a supervisor's persona; an empty
    name or persona is none. A value out of shape is refused 400 `bad-agent-profile`.

### Invitations and a person's machine

- **An invitation is a link that makes one account in one unit,** made by the platform administrator for any unit,
  or by a head for their unit or one below it. The unit is a company itself or a unit under it at any depth. It
  names the person's role there, the unit's head or a member, the head being the administrator's alone to give,
  how many hours it stands open, and, where its maker gives one, the person's name; past those hours, or once
  used, it opens nothing. The open invitations are listed with the name each was made for.
- **The units a login may invite into are answered with their parents and their company,** each unit after its
  parent, so the maker chooses a company and then a unit of its tree. A head reads their own unit and those below
  it, their own unit standing at the top of what they read under its company.
- **The link is opened with no sign-in.** It shows the unit and its company and the person's name the invitation
  was made for, and asks for a login, the person's name and a password, the name standing as the invitation gave
  it for the person to correct. The password is held to the rule every password is, eight characters or more, as a
  password reset holds it (「Account security」): a shorter one is refused 400 `weak-password` and makes nothing. Accepting it makes the account disabled, in the unit, a head where the invitation
  says so, with the person's name as its full name (the invitation's where the acceptance gives none), the
  console sections every user is given, and binds it to the machine name `u<user>`.
- **Acceptance needs the invitation open, the login free and the default role standing.** The account's
  organisation is the invitation's unit, so no unit's or company's name is read, and a company renamed after
  the invitation was made takes it in just the same. Where the default role does not stand, acceptance is refused 409
  `not-ready`, and the console says the deployment is not ready to make accounts.
- **An account is enabled only once its machine is proven,** connected one of two ways: the person opens the
  console's desktop app on their PC and signs in on it as the new account (「Desktop pairing」), or installs
  jake with the command the acceptance answers, which names the machine and carries a credential made for that name
  alone (jake's `docs/architecture.md`). Where the service's settings name the ports the machine's agent lets the hub
  stream to, the command names them too (jake's `--stream-ports`, `-StreamPorts` on Windows), so the agent offers
  agency's link to a person's PC its two ports from its first start (agency's `docs/person-nodes.md`, 「What the PC
  needs」) and the PC's workplace is set up and linked with nothing done on the PC by hand. Either way the service asks the jake hub whether an agent of that name is
  attached. Attached, the account is enabled and the machine recorded as proven.
- **An invitation used by an account that waits for its machine still connects it.** Asked again while the account it
  made waits for its machine — none of its bindings proven, and the account not enabled, or enabled by the
  administrator within the invitation's span, since an account whose machine is not proven signs in nowhere; an
  enabled account past that span is one in use whose machine was taken away, which its old link reaches no more —
  it answers that account's connection — the machine the account is bound to, bound afresh
  where the administrator took it away, that machine's credential, the hub's address and the one-line installs, as
  the acceptance answered them — and its account is still enabled by a sign-in on the desktop app, so a person who
  left the join page before connecting carries on where they left off rather than being stranded on an account whose
  login is taken. Once its machine is proven, the invitation answers no connection
  and its link says the account is ready, with the way to its login.
- **The invitation of an account that waits for its machine stays listed,** for the administrator and for its
  maker, beside the open ones (`GET /invites`, each with its `state`, `open` or `waiting`), so its link can be
  handed to the person again while their account signs in nowhere. **Renewed** (`POST /invites/{token}/renewal`), an
  open invitation by the administrator or its maker and a waiting one by the administrator alone, since its renewal
  opens the account's first connection again and a proof within the fresh span enables the account, an invitation
  is given a fresh token and closes 72 hours from then, and its old link opens nothing; one whose account is in use,
  its machine proven or the account enabled past the invitation's span, is refused 409 `account-active`, one whose
  account has left 409 `left`, and an expired one that was never accepted 409 `invite-closed`, since a new
  invitation stands in for it. The invitation's token is what reaches it, as the token alone reached the
  acceptance.
- **One machine, one agent.** A machine name is served by the desktop app's built-in agent or by an installed jake
  agent, never by both attached at once: the desktop app keeps its built-in agent off where a jake agent of its
  machine's name is installed on the PC, offering to switch to it by stopping the installed one through its own
  uninstaller, which keeps its configuration; and the hub refuses a hello under a name another install already
  holds, the one attached first keeping it (jake's `docs/desktop.md`, 「One agent per name」, and
  `docs/architecture.md`, 「Many agents, one hub」). The machine read answers which of the two is connected.
- **An account made ready is given its own BMO and its identity on the record road.** As the proof answers the
  account active, the console's server has the receiver stand the account's BMO with its private room and the
  account's record identity, and links that identity to the account (「Users and senders」), so the person reads and
  speaks in the console from their first sign-in with no chat service's identity at all.
- **Which node an account stands on is agency's record alone** (`person_nodes`, agency's `docs/person-nodes.md`,
  「Which node is a person's」): each record names the node by the node service's `name` and carries the marks
  `own`, `coOwned` and `default`. The account service keeps of a machine only what the console alone knows: the
  binding an invitation, a pairing or the administrator made, the hub agent `agent` the machine attaches under, when
  it was bound and when it was last proven. The console's server composes the machine read from the three: the
  binding, the node the node service lists for its hub agent (`agentName`, else a node of the agent's own name), and
  agency's records of the account, so the read answers the bound node, its marks, `nodeSettled` (whether agency holds
  a record of it; absent where agency cannot be read) and every further node agency records for the account, each
  with the node service's label.
- **A proven machine is set in agency where agency holds no record of it.** As a proof, a sign-in, a pairing or the
  settings' read finds the bound machine attached and listed by the node service, the console's server sets agency's
  record of it as the deployment's own: co-owned where another account's record names the node, otherwise the
  account's own machine where it holds none yet, and its default where it marks none. A record agency holds already is
  never overturned. A machine the node service has not listed yet is looked up again every 5 seconds for 2 minutes,
  one round an account at a time, and past that at the next sign-in; the account stands active whatever agency
  answers.
- **The administrator binds an account to another machine or takes its machine away.** Bound again, the account is
  given the machine the administrator names, or a fresh name of its own (`u<user>` and a random tail), and the answer
  carries its credential and one-line installs, as acceptance does; an account that has left is refused 409 `left`.
  Whether two accounts may stand on one machine is agency's to judge, not the account service's. Where the new machine
  is attached and listed, its record is set in agency in the administrator's name, co-owned where the administrator
  asks it or another account stands there; where agency refuses, the binding is put back as it stood and agency's
  refusal is answered. The former machine's record is then taken from agency as the deployment's own.
- **A person takes their own machine away too,** from the settings' machine section (`docs/web.md`, 「Settings」);
  anyone but the administrator and the account itself is refused 403. Agency's record of the bound node goes first and
  the binding next, and where the account service refuses, the record is set again as it stood.
- **A machine taken away is revoked, so its credential works no more,** unless agency's record of it was co-owned,
  since a co-owned machine stays for the other accounts on it. The console's server asks the service to revoke the hub
  agent the node service names for the node (`POST /machines/{agent}/revoke`), and the service asks the hub through
  its own control (jake's hub control, `POST /revoke`): the hub sends a leave to the machine now or at its next hello,
  and the desktop app answers it by signing the PC out, its window offering the sign-in again. The service refuses 409 `node-taken` while any account is
  still bound to the agent. A refused revoke leaves the machine taken away and is written to the log.
- **Co-owning, further nodes and the default node are agency's marks, changed in agency alone.** The bound machine is
  declared co-owned or no longer (`PUT /api/organization/users/<user>/node/co-owned`, the settings' `PUT
  /api/me/machine/co-owned`) once agency holds its record. An account is designated onto a further node by the node
  service's name (`PUT /api/organization/users/<user>/nodes/<node>`), set co-owned, and taken off it (`DELETE`); the
  bound node is refused as a designation. One node the account stands on is marked its default (`PUT
  …/nodes/<node>/default`, the settings' `PUT /api/me/machine/nodes/<node>/default`), which clears the mark on its
  others. Each is made in the name of the person who asks it, and agency's refusals are said in the pack's words.
- **Who may set agency's record** is agency's judgement of the caller (agency's `docs/person-nodes.md`, 「An
  organisation's nodes」): a node's owners, the heads of a unit holding it, and the account itself on its own record.
  A change a person asks for on a screen is made in that person's name, `Owner-Key` and `Owner-Role`, and the
  administrator holds nothing on a node by being the administrator. The sets the server makes as bookkeeping — at a
  proof, a sign-in, a pairing, the settings' read, a share bound at the asker's own ask, a record set back, the fold
  below — are the deployment's own. Agency's refusals are said naming who may make the change: 403 `forbidden`, 403
  `not-in-unit`, 409 `node-taken`, 503 `access-unchecked`.
- **What the console kept before is folded into agency once.** The migration that left the account service the
  binding alone keeps every row it took away in `user_nodes_retired`, listed at `GET /node-folds` until each is
  marked with what its fold came to (`POST /node-folds/{id}`); nothing is deleted. The console's server folds them as
  it starts, as the deployment's own, retrying on a growing wait while a unit cannot be read: first a record agency
  files under a sender's number rather than an account is filed again under the account that sender is linked to;
  then each kept row whose hub agent the node service lists is set in agency where agency holds no record of that
  node for the account, with the marks the proof gives, a kept designation co-owned. Agency's record wins wherever
  it holds one. A row the node service does not list is marked `not-listed` and stays kept.
- **An account whose machine is gone cannot be used until it is proven again:** the console refuses its sign-in
  while the hub holds no agent of its machine's name, and lets it in again once one attaches. An account bound to
  no machine — the administrator's, and every account made before invitations — is held to none of this.
- **The credential is made with the hub's agent key,** which the service's settings carry beside the hub's address,
  its control address and its control token; a service whose settings name no hub makes no invitation.

### A machine shared at an invitation's ask

- **One PC carries one agent,** so a person whose PC already serves another machine name cannot connect it as the
  invited account's own `u<user>`: the install stops before changing anything, naming the agent that holds the
  machine, and the hub refuses a second agent of one machine anyway (jake's `docs/install.md`, 「One jake per
  machine」, and `docs/architecture.md`, 「Many agents, one hub」). The account then asks to share that machine
  instead, by its name, while it waits for its machine, with the invitation's token and no sign-in, as a pairing
  is approved (`POST /invites/{token}/share`): an invitation not yet accepted is refused 409 `invite-open`, one whose
  account's machine is proven, or whose account is enabled past the invitation's span, 409 `account-active`.
- **Only a machine the hub holds now is asked for,** by the name a machine is bound by, and a name the hub holds no
  agent of is refused 404 `no-machine`, so a mistyped name asks nobody anything.
- **The asker's own machine binds at once.** The console names, as `owner`, the account the browser that asks is
  signed in to; where that account is bound to the machine and has not left, the machine is the same person's, and
  the share is bound as the ask is made. Otherwise the ask waits for a decision, one per account, a later ask
  replacing the account's earlier one.
- **The administrator decides any ask, an account on the machine one for it, and a head one wholly within their
  units:** an account bound to or designated onto the machine, other than the asking one, is its owner and decides
  who co-owns it; a head of the asking account's unit, or one above it, who heads the unit of every account bound to
  the machine as well, so no head shares the machine of a person outside their units; a machine bound to no account
  is the administrator's alone to share.
  `GET /machine-shares` lists the asks the reader may decide, each with the asking account, its unit and company,
  the machine and the accounts bound to it; `POST /machine-shares/{user}/approve` binds it and
  `POST /machine-shares/{user}/refuse` refuses it; anyone else is refused 403, and an ask that no longer waits 404.
- **Binding a share** declares every account already bound to the machine co-owned, where it was not, and binds the
  asking account to the machine co-owned, proven at once where the hub holds it, as the administrator's co-owned
  binding is made (「Invitations and a person's machine」). The answer names the accounts whose binding was declared
  co-owned.
- **Agency judges an approval first.** Before the console's server asks the account service to approve, it sets
  agency's record of every account already on the machine co-owned, in the decider's name; agency makes a person's
  own machine co-owned on its owner's call alone, so the approval goes through where the decider is the machine's
  holder, and anyone else is refused, the console saying that the account on the machine approves it. Only once
  agency accepts every record is the share bound; where agency or the account service refuses, each record already
  set is set back as it stood, as the deployment's own, and the refusal answered, so nothing of the share stands. A
  share bound at once at the asker's own ask, its machine the asking browser's account's, is followed into agency as
  the deployment's own, a refusal written to its log. The asking account's
  next proof then finds its machine attached and answers it active, as for any machine, and its node is set as
  every proof sets it.
- **The ask is read back with the token** (`GET /invites/{token}/share`): the machine, when it was asked, and
  whether it is asked, approved or refused; 404 where the account asked for none.

### Desktop pairing

- **The console's desktop app is given a machine credential by pairing,** never by asking for a secret: the app asks
  for a pairing with no sign-in, naming the PC it runs on; the person signs in on the app's own window, and that
  sign-in approves the pairing for their account (`docs/web.md`, 「Access」 and 「The desktop app's window」); the app
  then reads the machine and its credential once. No code is shown to the person or typed by them. It stands beside
  the invitation's one-line installs, which go on as they are.
- **A pairing is asked with no sign-in,** its body naming the PC: `machine`, a fingerprint of up to 64 hex digits the
  app reads off the PC, and `computer`, the PC's computer name, cut to the longest label the node service shows; an
  app that names neither asks all the same. It answers an unguessable id, which the app alone keeps; a code of eight
  letters and digits, leaving out 0, 1, I and O, which the app hands the console to approve the pairing by; when it
  closes; and how many seconds the app waits between reads. A pairing stands ten minutes.
- **The id is `sk-bmo-` followed by 64 hex characters,** so the platform's secret shapes know it by its start
  alone. It is read whole, so an id made bare before that is read as well, and it lives only as long as its pairing.
- **Asking is limited by the asker's address.** The console hands on the address its proxy names, as it does for a
  sign-in (「sumida's own routes」). An address that asked ten pairings in the last ten minutes is refused 429
  `too-many-pairings` until the oldest of them is ten minutes old, and at most a thousand pairings wait at once, past
  which every address is refused the same way.
- **The pairing is approved for the person signed in on the app,** whom the console names in `Owner-Key`
  (`POST /desktop/pairings/code/{code}/approve`). A sign-in on the app carries the pairing's code, and the console
  approves it as the session is made; the app also hands the code to the console once it learns who is signed in and
  holds no credential of that account, which is at each of its runs' first word, since the app holds a credential for
  its run alone and keeps none past it. A session kept from an earlier run so connects the PC with no step of the
  person's. An account that has left is refused 409 `left`.
- **Each PC of an account attaches under a machine name of its own** (`desktop_machines`), so two PCs of one account
  are two nodes and never push each other off the hub, which holds one agent of a name. A PC is known by its
  fingerprint: one paired before keeps the name it was paired under, its computer name updated; the account's first
  PC takes the machine the account is bound to, bound afresh as the administrator's rebind binds one where it is
  bound to none, while no other PC of the account took it and no installed agent holds it; every later PC takes a
  fresh `u<user>-<tail>`, which the node service reads as the account's own node. A PC whose name was revoked
  (`POST /machines/{agent}/revoke`) is forgotten with it, so its next pairing gives it a fresh name rather than one the
  hub would turn away. An app that names no PC is approved for the machine the account is bound to.
- **An account an invitation made that waits for its machine is enabled by the sign-in on the app.** It cannot be
  signed in to before its machine is proven, so the service approves the pairing the sign-in carries itself, waits a
  while for the hub to hold the machine, and proves it, as the invitation's proof does; the sign-in then goes on as
  for any enabled account. The join page leads the person to that sign-in. The invitation's token still approves a
  pairing for its waiting account (`POST /invites/{token}/pairings/{code}/approve`), for an app opened by the
  invitation's link: an invitation not yet accepted is refused 409 `invite-open`, and one whose account's machine is
  proven already, or whose account is enabled past the invitation's span, 409 `account-active`.
- **A pairing approved or expired is approved no more,** 410 `pairing-closed`, and one being approved at that moment
  is refused to a second approver the same way.
- **The app reads its pairing by the id:** 202 while it waits; once approved, 200 with the approving user, the
  machine's name, its credential and the hub's address, and only once, since the read takes the pairing away and a
  second read finds nothing, 404. The user tells the app whose credential it holds, so it serves the account signed in on it alone. Expired,
  it answers 410 `pairing-closed` for ten minutes past its close, and nothing after. An approved pairing unread when
  its ten minutes end is expired like any other.
- **The credential is made at that read and kept nowhere.** A pairing holds the approving user and the machine's
  name, never a credential; the read makes it with the hub's agent key, as an invitation's credential is made, for a
  machine that is still the account's at that moment: the one it is bound to, or one of its PCs. An account marked
  left, or a machine no longer the account's, closes the pairing at the read instead, 410. So a pairing never answers
  a credential for any machine but the approving person's, and never the hub's agent key or a control credential. No
  answer but that one read's carries the credential, and the service logs no request, body or answer.
- **Pairings are held in the service's memory, never in its database,** so a restart forgets every one and the app
  asks again. The PCs they named are kept in `desktop_machines`.
- **The console settles each paired PC** (`POST /desktop-machines/proof`, then `POST /desktop-machines/{agent}/settled`),
  as it settles a node install: the proof marks every PC whose machine the hub holds now as attached, and lists those
  not settled yet, each attached one and each the hub has not held within a day of its pairing, oldest first, with its
  account, machine name and computer name. The console then sets each attached PC in agency as the account's node,
  the bound one proven as a sign-in proves it, shows the node by the PC's computer name where nobody renamed it, and
  marks the PC settled. The settle answers 404 where no attached PC has the name.
- **A service whose settings name no hub makes no pairing,** 503 `no-hub`.

### A node added by an install code

- **A person adds a node to their own account by one line run on the PC,** never by a secret typed or a link
  made: the account asks for a node install (`POST /users/{user}/node-installs`, the account itself or the
  administrator, with the console's public address and, where the person named the node, its name), which names a
  fresh machine `u<user>-<tail>` and an open code, and answers the Linux and Windows lines. The node service reads that
  name as the account's own node.
- **The install may carry the name its node is shown by:** one line of at most 48 UTF-16 units, the node service's limit of a label, trimmed, an empty one
  none, any other refused 400, kept in `node_installs.label` and read back on the install's state and the proof. The
  console puts it on the node as its label once it sets the machine as the account's node, with a number after it where
  another node reads alike; a name that could not be put leaves the node as the node service lists it, which the person
  renames from the machines list.
- **The lines carry the code alone.** Each fetches the machine's jake install script through the console by the code
  (`GET /node-install-scripts/{code}/install.sh` or `install.ps1`, no sign-in), so the credential reaches the PC
  and nowhere else; the code is 24 random bytes in hex, kept as its hash, and no answer is cached or logged.
- **A code stays open a day, until its machine attaches.** A fetch by a closed code is refused 410
  `install-closed`, an unknown one 404, and a service whose settings name no hub makes no install, 503 `no-hub`.
- **The console settles an install** (`POST /node-installs/proof`, then `POST /node-installs/{agent}/settled`): the
  proof marks every open install whose machine the hub holds as attached and lists those not yet settled; the
  console sets each attached one the node service lists in agency as the account's node, with the marks a fresh
  record takes, and marks it settled. An account reads one of its installs by
  `GET /users/{user}/node-installs/{agent}`.
- **The agent tool `node_install_command`** makes the same install for the session's owner account and hands the
  two lines to relay (docs/verbs.md, 「The node install line」).

### A person who leaves

- **Leaving seals an account; it removes nothing.** The administrator, or a head of the unit the person stands
  in, marks the account left. What stands of the account is removed only by the platform administrator's permanent
  delete (「Deleting an account for good」), which asks for the account to be marked left first. Being a head is sumida's `manage` on that unit (「Companies and organisation units」,
  「Acting」), so a head of a unit above it and an acting head mark the person too, and a head of a unit beside or
  below it does not. Its sign-in is disabled for good, the moment and who marked it are kept, and the account stays
  in its unit with everything it held, so what it did stays where it was done. Its posts end, with the head grants
  they carried, and an acting appointment of theirs ends, each kept in their history.
- **A unit marks who among its members has left:** `GET /units/{unit}` and the administrator's list of units answer
  them beside the members, so a caller acting on a unit's people passes them over with no call for each person.
- **What stays readable is what was a unit's:** the unit's works assigned to the person stay their unit's, read
  and changed by the heads above as any unit's work is.
- **What was theirs alone is read by the platform administrator alone:** their own works, their private room with their supervisor (the receiver's `docs/receiver.md`) and their
  supervisor's memory (the brain's `docs/design.md`, 「The screen」). The administrator reads each of them and
  changes none; nobody else is given them, the person included once their sign-in is gone.
- **Their supervisor is woken nowhere again,** and a quiet instruction for it is let go (the receiver's
  `docs/wake.md`): the receiver reads the departure off the account's machine standing.

### Deleting an account for good

- **The platform administrator alone deletes an account for good,** and only an account marked left
  (「A person who leaves」). The removal takes everything keyed to the account in every unit and then the account
  itself, and nothing of it is kept to be brought back; only the removal record says it happened
  (「The removal record」).
- **The console runs it as one cascade, unit by unit** (`docs/web.md`, 「영구 삭제」): it asks this service whether the
  account may go and what would go, marks it left first where it has not left, in the same act, asks each
  content unit — the agency, the receiver, the brain, bmo-artifact, bmo-note, bmo-mail, the tool host and
  bmo-calendar, in that order — to remove what it keeps of the account, and asks this service last to remove its own
  rows and the person's secret space, handing it every unit's result to keep. A unit whose address the console's
  settings do not name is passed over and named; one that answers anything but its counts, a route it does not
  serve yet among them, fails. A unit that fails stops the cascade
  with what was removed so far, and running it again resumes it: every unit's removal is idempotent, and this
  service's own rows go last, so an account the service no longer holds is a cascade already finished.
- **`GET /users/{user}/removal`** answers, changing nothing, the person's login and name, whether the account has
  left, the refusal that would stop the removal now or none, and the count of each kind of row the removal would
  delete here:
  - `users`: sumida's user itself;
  - `sessions`, `remembered-devices`, `second-factors`, `recovery-codes`, `account-links` and `email-checks`: what
    keeps the account its holder's (「Account security」);
  - `senders`: the identities linked to it;
  - `grants`: every relation tuple naming the user, as a subject or as an object;
  - `roles`, `posts`, `appointments` and `history`: the person's role in their home unit, their posts, their acting
    appointments and their history;
  - `invitations`: the invitation the account was made by and sumida's own invitations of the user;
  - `profiles` and `own-agents`: the person's profile and their own BMO profile;
  - `user-pictures`: the picture the person registered (「A person's picture」);
  - `console-settings`: the console's own rows of the account — its guide, language, palette, theme, presence switch,
    own photo switch, thinking line switch, the rooms it pinned for itself, push devices, open tabs, how far it read
    each room and the rooms it left, and the console login standing under its login;
  - `sign-ins`: when it last signed in, every sign-in tried naming it and a lock on its login;
  - `supply`: its supply reservations, its settled costs and the supply audit's entries about it;
  - `memberships`: sumida's wallets, subscriptions, purchases and coupons the person owns, with everything kept under
    them;
  - `chain-settings`: its own link of the delegation chain, the rules naming it and its places in groups;
  - `departures`, `machines` and `keys`: its departure, the machine bound to it and its phone keys;
  - `access-records`: sumida's access logs, bans, preferences and verifications of the user;
  - `secrets`: the files standing in the person's secret space.
- **What it refuses,** in this order, each 409 with its code: the administrator's own account (`own-account`); the last user holding the platform
  administrator's standing (`last-administrator`); and an account not marked left (`not-left`). The read answers
  the same code as `refusal` rather than refusing, so the console says why before anything is asked of another
  unit.
- **`DELETE /users/{user}`** removes those rows in one transaction, after the person's secret space folder,
  `users/<user>/` under the store, so a removal broken half-way leaves the account standing to be removed again. It
  answers what it removed and the removal record it kept. An account that does not stand is 404 `not-found`, which
  the console takes as a removal already finished.
- **What another account keeps of the person stays as a number:** who gave a post, made an invitation, marked a
  departure or set a value, and the entries of other people's histories the person made, keep the user's id and
  read as nobody, as a change nobody stands behind does (「A person's history」).
- **Sessions on Valkey end with the account:** a sign-in disabled for good ends every session at its next check,
  and a session whose user does not stand is no session.

### Deleting a unit or a company

- **The platform administrator deletes a unit for good, with every unit under it;** a company is a unit with
  no parent, so the same removal deletes a whole company. A head deletes a unit where tree editing lets them edit it
  (「Companies and organisation units」), the read and the delete judged alike; a head's delete never takes people with
  it, so a subtree people stand in stays refused.
- **Nobody may stand in what goes:** a unit whose subtree is any person's home unit is refused until each such person
  is deleted for good, the console deleting them first where the administrator asks for it in the same act, and a
  subtree any platform administrator stands in is refused whatever is asked, so the platform's own company stays
  while an administrator stands in it.
- **The console runs it as a cascade too:** each person's account first where asked, then for each unit of the
  subtree, the deepest first, every content unit's removal of what it keeps of that unit, and this service's removal
  last, once for the whole subtree.
- **`GET /units/{unit}/removal`** answers, changing nothing, the unit's name and company, the units of its subtree
  the deepest first, each id and name, the people whose home unit stands in it, each user id, name, whether they have
  left and whether they are a platform administrator, the refusal that would stop the removal now or none, and the
  count of each kind of row the removal would delete here:
  - `units`: the organisations themselves, with sumida's closure rows;
  - `posts` and `appointments`: every post and acting appointment in those units, whoever holds them;
  - `grants`: every relation tuple on those units or naming them as subjects — head grants, org memory writers;
  - `chain-settings`: the units' links of the delegation chain, their rules, the rules naming them and the groups they
    keep with their members;
  - `supply`: their settled costs and the supply audit's entries about them;
  - `memberships`: sumida's wallets, subscriptions, purchases and coupons the units own;
  - `invitations`: the invitations into them;
  - `unit-attributes`: their kinds, short names and the units they report to;
  - `unit-pictures`: their pictures (「A unit's picture」);
  - `unit-tree-edits`: their openings to tree editing;
  - `roles` and `unit-kinds`: a removed company's roles and unit kinds;
  - `secrets`: the files standing in the units' secret spaces.
- **What it refuses,** each 409: `unit-holds-administrator` where a platform administrator's home unit stands in
  the subtree, and `unit-holds-people` where any other person's does. The read answers the code as `refusal`.
- **`DELETE /units/{unit}`** removes those rows in one transaction, after the units' secret space folders,
  `units/<unit>/` under the store. A unit of the same company outside the subtree that reported to a unit removed
  reports to its parent again. A unit that does not stand is 404 `not-found`, which the console takes as a removal
  already finished.
- **Other people's histories keep their entries,** since nothing in a history is changed: an entry naming a removed
  unit keeps its id and reads with no name.

### The removal record

- **Every removal leaves one record,** written in the same transaction as the rows it removes, in the table
  `removals`: whether an account or a unit went, its id, its login and name as they stood, who removed it, when, and
  the whole result — each content unit's removed counts the console handed over, and this service's own under `web`.
- **`GET /removals`** answers them to the platform administrator alone, the newest first, at most 200.

### The people directory

- **The directory is the users of the reader's own company:** every user whose unit stands under the company
  the reader's unit belongs to. The reader is named by `Owner-Key`; a call naming no user of the deployment is
  refused 403, and a search answers no user of a company the reader does not reach.
- **The platform administrator's directory is his own company's and every company that made him its head.** A
  reader sumida names a platform administrator (「The platform administrators」) finds the people of his own
  company, and of every further company whose own unit granted him a head, through the search and reads any of
  them through the person lookup, each with their unit's name, so a person of another company is told apart by
  it. The standing alone answers him nobody of a company that did not make him its head, and a search finds no
  such person. The members list stays the reader's own company, the administrator's his. Whether the reader is
  the administrator is the service's own reading of sumida for the user `Owner-Key` names; no header the caller sets grants it.
- **A person answers these fields:** their user id, their name (their full name where they keep one, their
  user name otherwise), their unit's name, their title as one line (「Users and senders」), their rank, their role
  in their home unit, their duty, and their landline, mobile and email. The person lookup answers their posts as
  well, each unit by its name with its role, and their profile message, which a search row does not carry and no
  search matches.
- **The contact details are read by the platform administrator and by the person themselves.** Everyone else
  in the company reads the name, the unit, the title, the rank, the role, the duty, the posts and the profile
  message alone; the three contact fields are absent from the answer, not empty.
- **The members list is every person of the reader's company who has not left,** the users of the company at the
  top of the reader's branch of the tree but those marked left (「A person who leaves」), each by their user id, their
  name and the name of their unit alone, in the directory's order and with no limit: what a picker needs to find a
  person and tell two of one name apart, and nothing of their job title or contact.
  It is refused as a search is, for a call naming no user of the deployment or a reader whose unit stands in no
  company. The console hands it to the screens a unit brings (`docs/web.md`, 「Screens a unit brings」).
- **A room names whom a reader may let in.** Asked with `room`, the search and the members list answer the
  people that reader may let into that room, on the entry check's own rule (「A room's callers」), instead of the
  reader's company: the room's company's people, or the reader's own company's where the room stands with no
  leader, none where the reader may let in none, and none of them marked left. A room search asked with no words
  answers that set whole, up to its limit: an empty answer says nobody may be let in, never that a narrower set
  was searched. Which company the reader stands in is asked of these two roads only where no room is named; a
  room's road asks none.
- **A search matches only the fields its reader may see.** A member's words are matched against the name, the
  organisation, the job title kept, the rank, the role's name, the duty and their own contact details; the
  administrator's against every contact detail of the people he reaches as well, so a refused field is never an
  answer to a search.
- **The console's search reads it** as typing stops, and a result opens the person's page at `/people/<user>`
  (`docs/web.md`, 「Sidebar」 and 「Person's page」). The page and its calls are the account section's, so a
  console route that the account section's read does not open answers as if nothing stood there.

### The people roster

- **The roster is the administrator's view of the people across companies,** read by the console's 조직 screen,
  its 사용자 tab (`docs/web.md`, 「사용자」). Beside the directory, which answers the reader's own company to
  anyone in it, the roster answers every company the reader looks after, with each person's account standing.
- **Who reads it.** The reader is named by `Owner-Key`. A user granted head of a company's own unit, the unit with
  no parent, looks through that company, every unit under it included. A platform administrator, one sumida holds
  `admin` on `platform:root`, looks through every company by that standing alone, whether or not his unit stands in it or
  it made him a head; the people directory and a person's messenger accounts keep the narrower reach of
  「The platform administrators」. A head of a unit below a company looks through none, and neither does anyone
  else: every route below but the list of companies refuses them 403 `forbidden`.
- **`GET /people/companies`** — the companies the reader looks through, each by its id and name, in name order;
  empty for a reader who looks through none, so the console tells from it whether the tab stands.
- **`GET /people?q=&company=&unit=&kind=&role=&state=&after=&limit=`** — one page of the people the reader looks
  through, in the order of their names, case set aside, then their user ids:
  - each person's user id, login, person's name (the login where none stands), company and unit, each an id and a
    name, `head`, whether they are granted head of the unit they stand in, `acting`, whether that grant is an
    acting appointment's, `administrator`, `state`, `active`, `pending` for an account not yet enabled that has
    not left, or `left`, the machine their account is bound to or none, when the account was made, when they last
    signed in or none, their title as one line, their rank, role and duty, the post through which they stand in
    the page where the page is narrowed to a unit or a kind and they count through a post alone, and their email
    for the administrator alone, so a row can show a search's hit in a field it does not otherwise show;
  - `total`, how many people match the whole ask, and `next`, the place past the last person answered to ask the
    next page from in `after`, or none where nothing stands past it.
  - `q` matches as the directory's search does, by words held anywhere in the login, the person's name, the unit's
    name, the job title kept, the rank, the role's name and the duty, and for the administrator in the contact
    details too, so a refused field never answers. `company` narrows to one company; `unit` to a unit and every
    unit under it, and `kind` to the units of one kind, each counting the people whose home unit it is and, marked
    with their post, the people holding a post there; `role` to `head` or `member` and `state` to one state, both
    read of the home unit. A company or a unit the reader does not look through is 404 `not-found`, and a kind no
    company the reader looks through keeps answers nobody.
  - `limit` is 50 where none is named and never more than 100. The page is read from the database as a page,
    after the place `after` names, so no ask reads every user into the service.
- **`GET /people/{user}`** — one person the reader looks through: what a page answers of them, with their landline
  and mobile for the administrator alone, their unit's path from the company down, the units they are granted head
  of directly, the units they act for with each appointment's end, their posts (「Concurrent posts」), their
  history, the newest first (「A person's history」), when they left and who marked it where they did, and their
  machine's standing, its name, whether it is co-owned, `coOwned`, and when it was last proven. 404 `not-found` where the person
  stands in no company the reader looks through.
- **The service keeps when each user last signed in:** the moment a sign-in answered with a session, one row a
  user, written over at each sign-in. What else a sign-in keeps is its person's own record of tries
  (「Signing in」).

### A person's messenger accounts

- **An organisation names the chat services its people may use** on the chain's `chat.services`: the platform's
  link keeps every chat service the receiver lists (its `GET /providers`, read as the service starts and on every
  read of a person's messenger accounts, which declare the setting and each service's account kind afresh), all
  but the receiver's own record road, which every room stands on and on which nobody holds a messenger account; a
  unit's head narrows them for the unit
  and the units below it, and a rule sets them apart for a person or a group. Until a link narrows them, every
  chat service stands for everyone, so nothing changes for anyone until a value is set.
- **A person sets, for each chat service they may use, the messenger account they use there:** `own`, their own
  login on the service, with `handle` naming it where the service shows one, or `node`, the account already signed
  in on one of their nodes, as Teams is used today, with `node` naming the node it connects from. It is kept at their own link of `chat.<service>.account`, which this
  service judges and writes alone: an account for a service the chain does not let the person use is refused
  `not-offered`, naming who lets it, one for a service neither the receiver lists nor a unit declared (「Node services」) `unknown-service`, and one by a way
  the service does not read an account by, as its `accountWays` names them, `bad-mode`.
- **A person's messenger accounts are their own:** the person reads and sets them, and the platform administrator
  does for anyone of his own company and for a person of another only where that company made him a head of its own
  unit; anyone else is refused, and a person standing in no company is read and set by themselves alone. Each chat
  service the receiver lists is answered with whether the person may use it and the account they set there, each
  kind declared afresh as it is read, so a service the receiver comes to list stands at once. A service the receiver lists with an app registration, `registration` with its `url` and
  the `fields` it gives, is answered with it, so the screen says what the person must do before their account reads.
- **A messenger account and its sign-in are one person's own, never the platform's:** the secret a service declares
  its sign-in by (its `signIn`, bmo-chat's `docs/contract.md`) is written and read as kept in the person's own
  folder, `users/<user>/<secret>`, a platform administrator's as anyone's, by the store's routes asked with `own`
  (「The secret store」), so every person's account is signed in and read the one same way.
- **An account read through a node names the node, which is one of the person's own.** The nodes a person reaches
  are the ones agency's records name for their account (agency's `GET /person-nodes`, its `docs/person-nodes.md`):
  their own machine, a node they co-own, and a node designated to them, each named by the node service's name for it,
  the one name every reference to a node uses, and nothing besides; no person's nodes stand apart from anyone
  else's. They are listed their own first, then those they co-own, then those designated to them, each group by
  name, and the one agency marks their default carries that mark.
- **A node is shown by its label.** Each node's label is the one the node service keeps, read through agency's
  `GET /nodes`; a node it does not list, or an agency that does not answer within three seconds, leaves the node
  shown by its name.
- **The list answers the nodes as `nodes`,** each `node`, `label` and whether it is their `default`, and each
  service's `startsOn`, the node an account on it naming none connects from, which the screen starts a choice on. Where agency's
  records cannot be read (no agency named, a refusal, no answer, or more than one page), `nodes` is null, so the
  screen tells the person their nodes could not be read and never takes an account's node for one they no longer
  reach; an empty list says they reach none.
- **A node is set and checked against that same list.** Setting `node` names one of the nodes they reach, and
  changes it the same way; one that names none takes the node its service picks, and the account is kept naming
  the node taken. A chat service picks their default node, else the first listed; a node service picks their own
  machine alone, never their default node. A node the person does not reach is refused 409 `not-your-node`, one
  naming none where the service picks none of theirs 409 `no-node`, and where agency's records cannot be read the
  set is refused 502 `upstream-failed`, or 503 `no-agency` where no agency is named, and nothing is kept.
- **An account's node is kept as stored.** An account whose node is no longer among the ones the person reaches
  still answers that node, so the screen shows it as one they no longer reach, with the way to choose another;
  nothing replaces it until they choose.
- **An account read through a node asks that the node holds the service's app.** A chat service that reads an
  account through a node declares its probe, `nodeProbe` (bmo-chat's `docs/contract.md`); setting `node` on it asks
  the node service to run that probe on the node the account names, as a caller of its runs (`[node_service]`, the
  node service's `docs/api.md`, 「Runs」). A node whose probe ends 1, saying it does not hold it, is refused 409
  `not-installed`, naming what to install; and where no node service is named, or it cannot be asked, nothing is
  refused for it.

### Phones

- **`POST /phones`** — a user; answers a new secured key of theirs, once, and the hash sumida keeps it by.
- **`POST /phones/adopt`** — a phone token issued before the model and the user it belongs to. The token
  becomes a secured key of that user, so the phone goes on without signing in again.
- **`POST /phones/who`** — a key; answers whose it is, or 401 where it is no live key of a user who may sign in.
- **`DELETE /phones/{hash}`** — a key taken away.
- **A key is made as `sk-bmo-` followed by 64 random letters and digits,** so the platform's secret shapes
  (bmo-chat's `secret-shapes`, the `sk-key` shape) know it by its start alone. A key made before it, bare, still
  answers, since a key is looked up by its hash whatever its form; a phone is moved onto the new form by making
  it a new key (`POST /phones`) and taking the old one away (`DELETE /phones/{hash}`). sumida keeps the mark and
  the first eight characters after it to tell keys apart on a screen.

### The secret store

- **The store is bmo-secret,** a service of its own keeping the data root's `env/` as one file under each secret's
  name (bmo-secret's `docs/store.md`), and this service is its front. It reaches the store over HTTP at the address
  and token its `secrets` settings name, asking one of the store's spaces under a key of this service's choosing; the
  store is never told what the key means. Where the settings name no store, every route of the store answers 503
  `no-secret-store`. Agents and settings are then given the name, never the value.
- **What this service judges, and what the store does.** Whose space is whose, who may list, write and empty it, what
  a file's line keys mean as a kind, and which kinds a space is offered down its chain are decided here, and the
  store is asked only once they are settled: every refusal of a caller, a kind or a space stands in this service's
  own words. What the store does to its files is the store's statement and not this one — the modes a file and a
  folder are written with, a value moved onto a name whole, the value a name held kept aside under
  `<name>.previous`, and the size and shape a file must have for its line keys to be read at all (bmo-secret's
  `docs/store.md`, `docs/api.md`). The store answers no value, and no route of this service reads one back.
- **A secret is a person's, an organisation unit's, or the platform's.** This service holds the platform's space, one
  space for each other person and one for each unit, and a space is listed, written and emptied by those it is held
  by alone: the console hands on the
  signed-in login's user in `Owner-Key`, and every route of the store refuses a call whose key is not the space's
  user. Nobody lists another person's names, an administrator included; a login with no user holds no space.
- **Where a space stands:**
  - **The platform's space is `env/` itself,** the store's own folder, which this service asks under the store's root
    key, and every platform administrator holds it (「The platform
    administrators」). The platform's own work runs on the administrators' accounts, every unit reads the
    deployment's secrets there by the file name its own settings carry, and every secret written before
    people held spaces of their own stands there; so it is the platform's, read where it always was, and each
    administrator lists, writes and empties the same names there under their own user.
  - **Every other person's space is `users/<user>/` under it,** `<user>` being their user's id written as a decimal
    number, the key `Owner-Key` carries and the one their supervisor `u<user>` is named by; the key this service hands
    the store for it is `users/<user>`, which names that folder alone. The login name, which a
    person may change, names no space. `users` itself is no secret's name in the platform's space, since that folder
    is where every person's space stands, and this service refuses the name there.
  - **The space follows the administrator's standing,** asked of sumida at each call: a user who stops being a
    platform administrator writes into `users/<user>/` from then on, and what they wrote in `env/` stays the
    platform's, with the administrators who remain; a user made an administrator writes into `env/` from then on,
    and what stands in their own folder stays there, listed while they are one only by a call of theirs that says
    `own` (below).
  - **A call that says `own` takes the person's own folder whatever their standing:** `users/<user>/`, for a
    platform administrator as for anyone, listed, written and emptied by that user alone as every space is. What
    is one person's and never the platform's stands there, a messenger account's sign-in among it (「A person's
    messenger accounts」), since a chat service reads a person's sign-in from `users/<user>/` alone; every other
    call keeps the space above.
  - **An organisation unit's space is `units/<unit>/` under it,** under the key `units/<unit>`, held by whoever may
    change the unit's link of
    `secret.kinds` now (「Who changes a link」): a head of the unit, by sumida's `manage` on it, while no link above
    the unit locks that kind. A lock above the unit on `secret.kinds` withholds the unit's space from its heads as it
    withholds the link, the same head rule the delegation chain holds every link to, until the lock is taken off; the
    keys standing in the space stay as they are, listed, written and emptied by nobody meanwhile. A platform
    administrator holds every unit's, as they write every link; `units` is no secret's name in `env/` either. It keeps
    the keys the unit
    registers as its own supply (agency's `docs/supply.md`, 「Organisation supply」), read by agency where a run of a
    person of the unit's path goes out on it. `GET /units/{unit}/secrets`, `PUT` and `DELETE
    /units/{unit}/secrets/{name}` list, write and empty it as a person's routes do theirs, for its holders alone.
    To anyone else a unit of their own company is refused 403, and a unit that does not stand, or stands in
    another company, answers 404 as if it did not stand.
- **A secret's address** is its space and its name, relative to `env/`: `<name>` for the platform's,
  `users/<user>/<name>` for a person's, an administrator's own folder's included, and `units/<unit>/<name>` for a
  unit's.
- **Who reads a secret:**
  - **A unit reads the deployment's secrets** by the path its own settings name under `env/`, as it always has.
  - **The platform's own agents** — a supervisor filed under the administrator's account, and the workers and runners
    it orders — are handed a name and read it in `env/`, where the chat agent's request names it (agency's chat
    procedure 「Asking for a secret」).
  - **An agent filed under an organisation unit** — agency's seat row carrying the unit and no account — is handed
    its names from `units/<unit>/` instead: its run opens on this machine as an administrator's does, but the space
    resolved for it is the unit's, so it reaches its unit's keys and login and no other space's.
  - **A person's own secret is read on this machine, by a unit acting for that person,** which takes the person from
    the account its caller's credential names, never from an argument, and reads `users/<user>/<name>`. A person's
    agents stand on their own PC (agency's `docs/person-nodes.md`, 「Which node is a person's」), where the data
    root's credentials are never sent (agency's `docs/work-nodes.md`, 「The link」); so they hand the name to such a
    unit, reached through the tool host's port the link carries back, and never read the file. A unit that comes to
    need a person's secret adds that reading by this address; a chat service reads a person's messenger sign-in
    there (「A person's messenger accounts」).
  - **The console and this service never read a value back.**
- **A person who leaves keeps their space as it stood,** sealed with their other private records (「A person who
  leaves」): their sign-in disabled, nobody lists it, and nothing reads it for them. Deleting the account for good
  removes their space whole, every file under it among them, and deleting a unit removes the unit's (「Deleting an
  account for good」, 「Deleting a unit or a company」); the platform's space is never removed, and no removal asks
  the store for it.
- **`GET /users/{user}/secrets`** lists the names standing in the person's space, each with its size, the time it
  last changed and the kind its file reads as, and never what a file holds. The platform's lists `env/`'s own
  files, never a folder under it.
- **The store keeps no kind; this service reads one off the keys the store answers** (「Secret kinds」). For every
  secret it lists, the store answers the keys of the file's lines — the text before each `=` of every line, in the
  order of the lines, repeats among them — and answers none at all for a file it does not read that way (bmo-secret's
  `docs/store.md`, 「What is read of a file, and what never is」). Those keys are the file as a kind's fields write it,
  so a secret reads as the first kind in the kinds' order holding more than one field whose fields are exactly those
  keys, none of them twice and every required one among them, and as no kind where the keys are none. A kind of one
  field gives its value alone, which no shape tells apart, so no file reads as one, and a secret reading as none is
  listed with no kind. Only the kind's key is answered, never the keys themselves.
- **`PUT /users/{user}/secrets/{name}`** writes a value under a name in the person's space, the store taking it
  whole. A name that stands already is replaced only where the call says so. It answers the
  name, the size and the time alone, its status saying whether the name was made or a value it held replaced. The
  value comes as text, or as base64 where the call says so, so a file that is not text is written as its own bytes.
  A call that says `fields` writes a value of `field=value` lines over the lines that stand: each line given replaces
  the line of the same field, the field being what comes before its first `=`, every other line stands as it was,
  and a field the name did not hold is added after them; a name that holds nothing yet takes the lines given.
  Such a call replaces what stands whatever `replace` says, and refuses a value that is not text.
- **`DELETE /users/{user}/secrets/{name}`** takes the secret away: 204 where one stood under the name, 404 where none
  does, which is also what a space that holds nothing yet answers.
- **No route reads a value back.** The value goes into the store and nowhere else: the server logs no request and no
  body, and no answer, refusal or line on its error stream carries it, here or at the store; no route of the store
  asks for one either, so none travels back over HTTP (bmo-secret's `docs/store.md`).
- **A name is a plain file name,** with no slash and no leading dot, and not ending in the suffix the store keeps a
  value before under; the store refuses any other name, and one that stands in its folder as something other than a
  file (`docs/boundary.md`, 「The secret store」). In the platform's space this service refuses `users` and `units` as
  names besides, since those folders are where every other space stands.

### Node services

- **A node service is a service a unit reads on a person's own node that is no chat service,** as Outlook is read for
  a person's sent mail and calendar. The unit reading it declares it as it starts on `PUT /node-services/{key}`: its
  key, the name a screen shows it by in every language, and the probe a node is asked with, shaped as a chat
  service's `nodeProbe`. Several units reading the same service declare it alike, any of them again, the latest
  declaration standing.
- **It stands among the messenger accounts as a service read through a node alone.** Each one whose key no chat
  service the receiver lists holds is listed after the chat services, on the same `chat.services` offer and its own
  `chat.<key>.account`, set and judged as a chat service's account is with `accountWays` `node`; it reads no room, so
  it stands out of the keeping of rooms never added. Where the person set none, the screen shows their own machine
  marked (기본값), the node its unit reads on then.
- **The unit reads the choice through the receiver,** as a chat service reads its accounts (the receiver's `GET
  /chat/accounts/{accountId}?via=<key>`); where the person set none, the unit decides what stands.

### Secret kinds

- **A kind is the shape a secret is asked in,** kept in the service's database and never holding a value: a key the
  console's address names it by, a name and a description a person reads, and its fields. Each field has the key its
  line is written under in the file — the name the unit that reads the file looks for, such as
  `AWS_ACCESS_KEY_ID` — a label, whether its value is masked as it is typed, how it is typed (one line, several
  lines, or a file) and whether it is required.
- **The fields decide the file's shape.** A kind of one field gives a file holding that value alone, the shape a
  token or a key file has; a kind of several gives one `KEY=VALUE` line to each field given, the shape of an
  environment file, so its fields are one line each. A several-line or file field stands alone in its kind, and its
  file is its bytes unchanged. The console's form writes the file by these rules and hands the store the whole of
  it (`docs/web.md`, 「비밀 보관함」); the store keeps no kind, answers only the keys of a file's lines, and the kind
  is read from those here (「The secret store」).
- **The deployment's, kept by the administrator.** The administrator alone adds, changes and removes one, and the
  routes refuse a kind that breaks the rules above (`docs/boundary.md`, 「Secret kinds」). A kind's key does not
  change once added.
- **Which kinds each link may keep stands on the chain,** as the setting kind `secret.kinds` (「The kinds the
  service's own consumers declare」): `keys`, `narrowing`, so a link may only narrow what the links above offer, and
  it is re-declared from the registry each time the registry changes, its choices the keys the registry then holds.
  A person's secret form offers the kinds resolved for them, and a unit's store the kinds resolved for its unit; a
  value the store writes is refused where the file reads as a kind the link is not offered. Where the kind says
  nothing for a link, every registered kind stands offered.
- **The defaults are seeded once each,** with their names and labels from the server's pack (`secret-kinds`), in
  this order: API key; account login, a user name and a password; AWS access key, the access key id, the secret
  access key and the region; OAuth client, the client id and the client secret; database connection, the host, the
  port, the user, the password and the database; SSH private key, one several-line field; file, one file field, for
  a certificate, a service account's JSON and the like; card (`card`), the card number `CARD_NUMBER` masked, the
  expiry `CARD_EXPIRY`, the security code `CARD_CVC` masked and the holder's name `CARD_HOLDER_NAME`; and delivery
  address (`delivery-address`), the recipient `RECIPIENT`, the phone `PHONE`, the postal code `POSTAL_CODE`, the
  address `ADDRESS` and the detail `ADDRESS_DETAIL`, the detail alone optional. Every field of the last two is one
  line. The migration that makes the table seeds all nine in that order, their names, descriptions and labels
  taken from the server's pack. From then on they are the owner's to change or remove like any other.

## The delegation chain

- **The delegation chain (위임 사슬) is how a setting reaches a person from above,** one link at a time: the
  platform, the person's company, each unit under it down to their home unit at any depth, and the person. At each
  link, for each setting, whoever administers that link says what the setting is there and whether the links below
  may change it. The service keeps the links and answers what stands; what a setting does is its consumer's.
- **A unit's chain is its own path:** the platform, its company and each unit down to it. A person's chain is their
  home unit's chain and then the person, and no other: a post in another unit (겸직) puts nothing on it, so a
  setting a unit holds reaches the people whose home unit is at or under it and never one who only holds a post
  there (「Concurrent posts」).
- **Every route stands in `docs/boundary.md`, 「The delegation chain」;** this section states what they keep and
  how a setting is resolved, and 「An app's two settings」 the pair of kinds every app is switched by.

### A setting kind

- **A setting kind is declared by the unit that uses it,** never listed here: a unit declares its kinds on `PUT
  /chain/kinds/{key}` as it starts, as it registers a hook, and the service's own consumers declare theirs as the
  service stands (「The kinds the service's own consumers declare」). The service supplies the storage and the
  resolution and holds no kind of its own; a kind nobody declared is answered 404 `no-such-kind`.
- **A declaration says:**
  - `key`: 1 to 64 characters of lowercase letters, digits, hyphens and dots, beginning with a letter, kept as long
    as the kind stands;
  - `declaredBy`: the unit declaring it, 1 to 40 characters of lowercase letters, digits and hyphens. A kind is
    declared again by the same unit alone; any other is refused 409 `kind-declared-elsewhere`;
  - `description`: what the setting is, for a screen to show;
  - `shape`: `flag` (true or false), `text` (at most 100,000 characters), `amount` (`"unlimited"` or a whole number
    of zero or more), `keys` (distinct keys out of the declaration's `choices`, in an order) or `json` (an object or
    a list the consumer judges);
  - `mode`: `nearest`, `narrowing` or `layered` (「Resolution」); `narrowing` stands for a flag, an amount or keys
    alone;
  - `default`: the value standing where no link says one, fitting the shape, or none;
  - `rules`: whether a link may set the value apart for a person, a group or a unit (「Rules and groups」); a `json`
    kind takes none;
  - `levels`: which of `platform`, `unit` and `person` may hold an entry, at least one;
  - `unitPermission`: the sumida organisation permission that lets a person write a unit's link, `manage` — a head
    — where none is named, or `manage_credit` for one the unit's credit manager keeps as well. Both reach down the
    tree, so a head of a unit above writes every link below it;
  - `personWriter`: who writes a person's link: `heads`, whoever holds `unitPermission` on the person's home unit
    (the default); `self`, the person alone; or `both`;
  - `personRaises`: whether a person's own link may only raise the value, `false` where none is named
    (「Resolution」). A `flag` under `nearest` alone; any other declaration of it is refused 400
    `bad-kind`. It says nothing about who may write the link: `personWriter` stands, and a link the rule binds is
    written as any other and answered as it then stands;
  - `titles`: the name a screen shows what the kind is about by, by language, each key a locale the language packs
    hold and each value a non-empty name of at most 80 characters, or none, where a screen names it otherwise.
- **A declaration out of that shape is refused 400 `bad-kind`.** One that changes the shape or the mode of a kind
  some link holds an entry of, or takes away a choice a stored value names, is refused 409 `kind-in-use`; anything
  else of a declaration may change.
- **The unit that declared a kind takes it away** with `DELETE /chain/kinds/{key}`, naming itself in `Declared-By`,
  once what the kind set out stands no longer: the kind goes with every link's value, delegation and rule of it,
  so nothing of it is read again. Any other unit is refused 403 `kind-declared-elsewhere`.
- **A `json` kind's value is written by its consumer alone.** The service cannot judge such a value, so the chain's
  own write of a value refuses it 409 `consumer-written`; the consumer judges it on its own routes and writes it on
  the chain from there: this service's own consumers in place, a unit through the chain's route in the person's name,
  naming itself in `Declared-By` as the unit that declared the kind. Its delegation is written on the chain's route as
  any kind's is.

### A link's entry

- **At each link a kind may hold an entry:** a `value`, none where the link follows what stands above it; a
  `delegation`; and for a kind with rules, its rules. A link holding no value, `inherit` and no rule holds no entry.
- **The delegation says whether the links below may change the setting:** `allow`, `lock`, or `inherit`, following
  the link above. The console words them 하위 조직 변경 허용, 하위 조직 변경 금지 and 상위 조직 설정 사용, the words of the BMO setting permission.
  - **A lock binds every link below it, at any depth:** none of them changes the setting, and what they held before
    it was set stays kept and unread, so taking the lock away finds it as it was.
  - **`allow` and `inherit` resolve alike:** neither lifts a lock above it. `allow` says a link means to keep the
    setting open below, for a screen to show; it reopens nothing a link above locked.
  - **A person's link has nothing below it** and holds `inherit` alone; another delegation there is refused 400
    `bad-link`.

### Rules and groups

- **A rule sets the value apart for some of the people under a link,** at the platform or at a unit: for one person,
  for a named group of people, or for a unit, each with a value of the kind's shape. A link holds at most one rule
  for each, and its rules are written whole. The person must stand at or under the link, the unit must be the
  link's own or one under it, and the group must be kept by a unit of the link's company; the platform's rules name
  anyone. A rule out of that shape is refused 400 `bad-rule`. A person's link holds no rules.
- **A group is a named list of people kept by a unit:** its name, one line of 1 to 40 characters, no two of one unit
  alike, case set aside (409 `group-exists`); and its members, people of the unit's company (409 `other-company` for
  anyone else). A head of the unit makes, renames, refills and removes it, as sumida grants a head, so the platform
  administrator keeps a unit's groups only where he heads it; anyone of the company and a head of the unit read the
  groups it keeps, and anyone else finds no such unit. A group a rule names is not removed (409 `group-in-use`).

### Resolution

What stands for a person, or for a unit, is read up its chain, the subject's own link last:

1. **What each link says to the subject.** A person's own link says its value. The platform and a unit say the
   first of: the rule naming the person; the rules naming a group the person belongs to — the narrowest of their
   values for a `narrowing` kind, otherwise the rule of the group made first; the rule naming the unit nearest the
   person on their path; and the link's own value. For a unit as the subject, the rules naming a unit on its path
   alone count.
2. **A lock cuts the chain.** Where links above the subject's own hold `lock`, the farthest of them ends it: nothing
   the links below that one say is read.
3. **The value, by the kind's mode:**
   - `nearest`: what the nearest link still read says, and the default where none says anything. Under a lock the
     nearest link read is the locking one or one above it, so a value set above a lock stands over every value
     below it.
   - `narrowing`: every link still read narrows what those above it say, so no link widens it: a flag holds where
     every link says it does, an amount is the smallest said (`unlimited` the widest), and keys are those every link
     names, in the order the nearest names them. The default stands where none says anything. A wider value below is
     kept and has no effect; it is never refused, since under rules what stands above differs from person to person.
   - `layered`: no one value. The answer is every link's word, top first, and the consumer composes them its own way.
4. **In one line:** the nearer link first; within one link, a person's rule, then a group's, then a unit's, then the
   link's own value; and a lock above overrides everything below it.

- **Where a kind `personRaises`, a person's own link raises the value and never lowers it.** The nearest word still
  read below their own link is what their link cannot take down, and where that word says `true` the value standing
  is `true` and it came from the link saying it, whatever their own link says. What no link below their own says
  holds nothing up, and least of all the default: where no link below their own says anything, their own word stands,
  and an app standing on only because its publisher declared it so is theirs to take down. A `false` they said under
  a link that switched it on stays kept and has no effect while that link's word stands, and stands again when it
  moves away — as a wider value below is kept under `narrowing` — and is never refused. A unit's link is bound by
  nothing here: a head lowers what a link above raised for the unit as any nearer link does, and only a lock reaches
  below it.

- **The answer names where it came from:** the value, the link and the rule it came from where one did, every link's
  word top first (the layers), the link holding the lock that cut the chain, every link of the subject's chain top
  first whether or not it says anything (the path), and, for a link a caller asks after, whether that link may change
  the setting. For a person under a kind that `personRaises`, the link named is the one above them holding the `true`
  that stands, never their own.
- **Nothing announces a change.** The service emits no event; a consumer asks the resolution afresh whenever it acts
  on a setting, and keeps no answer, as a run's supply order is asked for every run.

### Who changes a link

- **A link changes a setting only where no link above it holds `lock`,** read as resolution's second rule reads it.
  A write below a lock is refused 409 `locked`, naming the link holding it, whoever makes it, a platform
  administrator included; the lock is lifted where it was set. A link that is not one of the kind's `levels` is
  refused 400 `bad-link`.
- **Who writes a link:** a platform administrator every link, the platform's, every unit's and every person's; a
  unit's, besides, whoever holds the kind's `unitPermission` on the unit; a person's, as the kind's `personWriter`
  says, `heads` being whoever holds the `unitPermission` on the person's home unit. Anyone else is refused 403
  `forbidden`.
- **Whether a reader may change a link now is one rule:** they write it, no link above it holds a lock, and it is
  one of the kind's levels. The entry answers it as `writable`, and a unit's secret space is held by it
  (「The secret store」).
- **A link a kind's `personRaises` leaves unable to lower the value is written all the same:** the service keeps what
  is written and answers as the chain then stands (「Resolution」), and refuses nothing for being a lowering.
- **Who reads a link's entry:** whoever writes it, and the person at their own link. The resolution answers any
  caller the service admits, since every unit asks it on its own account.

### The kinds the service's own consumers declare

Each is declared by the module that uses it, as the service stands, under the unit name `web`:

| Kind | What it is | Shape and mode | Levels and writers |
|---|---|---|---|
| `agent-profile.personalize` | the BMO setting permission (「A person's BMO profile」) | a flag, `nearest`, withheld by default | the platform, units and people; `manage`, `heads` |
| `agent-profile.given` | whether a person is given a BMO at sign-up (「A person's BMO profile」) | a flag, `nearest`, given by default | the platform and units; `manage`, `heads` |
| `supply.credit-allowance` | a person's monthly limit of organisation credits: the organisation credits one person may spend in a calendar month (「How an order is resolved」) | an amount, `narrowing`, `unlimited` by default, with rules | the platform, units and people; `manage_credit`, `heads` |
| `supply.organisation` | whether a person may run on their organisation's own supply (「Organisation supply」) | a flag, `narrowing`, off by default, with rules | the platform and units; `manage`, `heads` |
| `agent-profile.name` | the name an organisation's default gives its people's BMOs (「A person's BMO profile」) | a text, `nearest` | the platform and units; `manage` |
| `agent-profile.call-names` | the names that call them | `json`, a list this service judges, `nearest` | the platform and units; `manage` |
| `secret.kinds` | which secret kinds the links below may keep (「Secret kinds」) | keys, `narrowing`, every registered kind by default, with rules | the platform and units; `manage` |
| `mail.system` | a link's system outgoing mail (「The platform's own mail」) | `json`, `nearest`, judged and written by this service | the platform and units; `manage` |
| `chat.services` | which chat services the links below may use (「A person's messenger accounts」) | keys, `narrowing`, every chat service the receiver lists by default, with rules | the platform and units; `manage` |
| `chat.<service>.account` | a person's messenger account on one chat service | `json`, `nearest`, judged and written by this service | people; `heads` and `self` |

- **The org memory's lock stands in the brain,** as a mark on each memory of an org brain, and the brain resolves a
  topic by the same rule a lock follows here: the farthest unit on the path holding a locked memory of it, else the
  nearest holding one (the brain's `docs/design.md`, 「Org brains」). The lock belongs to the memory it marks, not
  to a setting of a unit, and the brain calls no unit, so it is not kept on the chain. The service says who writes a
  unit's org memory (「A unit's org memory」).

### An app's two settings

- **An app is a screen and the tools that share one key,** switched on and off for people as one, never a screen
  apart from its tools. Its key is a kebab-case name, the service name a screen's manifest gives (bmo-ui's
  `docs/console-bundles.md`), and the tools sharing it are declared under the same key where they are published. The
  system's own screens and tools — the console's own screens, rooms, the brain and their kin — are no app and are
  never switched.
- **Each app stands on two kinds,** declared by the unit that publishes the app, never by this service. The tool host
  publishes every app: its `put` declares them for an app with tools, from the `[app]` table of a tool's manifest,
  and a unit whose app is a screen alone has its deployment declare them through the tool host's `app` verb, from a
  file holding that table alone (bmo-pocket's `docs/api.md`, 「An app on the delegation chain」), so a screen and
  the tools later published under its key stand on the same two kinds:
  - `app.<key>.offered`, whether the app may be used under a link: a flag, `narrowing`, with rules, at the platform
    and units, written by a unit's head. A link below only narrows what is offered above, so the platform's rule for
    one company offers an app to that company alone, and its default says whether an app nobody named is offered.
  - `app.<key>.on`, whether the app is on: a flag, `nearest`, with `personRaises`, at the platform, units and people,
    a person's link written by the person and by their heads alike (`personWriter` `both`), its default what a new
    app starts at. A unit that locks it decides it for everyone under it.
- **An app a platform or a unit link switched on is on for every person below it and none of them takes it back.**
  Their own link may switch an app on for themselves and never switch off one switched on above them, so an app they
  were supplied with has no switch of theirs to press: only the link that switched it on switches it off, and a head
  keeps that for their unit whole, never for one person (「Resolution」). Where an app stands on only because its
  default says so and no link above them said anything, it is theirs to switch off, and what they said about it
  stands again the moment the links above let go.
- **A personal app a person shares with their company, alone or in a plugin, is an app of that company alone** (bmo-pocket's
  `docs/catalogue.md`, 「The app on the delegation chain」): its key is `shared-<company>-…`, the company it was shared
  in, and the issuer offers it to that company by the platform's rule. Every list a person or a unit is shown — their
  own apps, a unit's — holds the platform's apps and their own company's shared apps and never another company's, not
  even as one not offered, and a write naming another company's is refused as no app; the platform administrator's
  list of every app holds them all.
- **An app is usable by a person where both resolve true for them;** a kind nobody declared says nothing against
  it. Every consumer asks both afresh as it acts — the console as it lists a reader's screens and relays each call
  (`docs/web.md`, 「Screens a unit brings」), the issuer of a session as it hands one its tools — and keeps no answer.
- **An app is recalled by the platform's link alone:** its `on` holding false under a lock, with no platform rule
  turning it on for anyone, cuts every link below, so the app is off for everyone at every consumer's next ask, and
  what the links below hold stands again once the lock is lifted (`docs/web.md`, 「System and organisation」, 앱·도구·스킬).

## Supply

- **Supply is who pays for a run, and on whose credential it goes out** (the agency's `docs/supply.md`). The
  agency measures what a run costs; this service is the consumer that answers, through the agency's `supply` hook
  point, which sources a run may take and whether its organisation's supply takes it. A run's provider and model
  never change with its source, and the agency is the only consumer of an order.
- **The sources, keyed everywhere by these keys:**

  | Key | What it is |
  |---|---|
  | `personal` | the person's own credential, paid to the provider |
  | `organisation` | the credential of a unit on the person's path, its cost counted as organisation credits (「Organisation supply」) |
  | `stop` | nothing left; always last in every order, never answered to the agency |

  No source is the platform's: what the whole platform shares is a unit at the top of the chain supplying everyone
  under it.
- **The service stands on sumida's membership domain for it,** with the `membership` and `mail-form` features
  on, sumida's membership tables standing in the service's schema (「The tables」), and sumida's `[membership]`
  settings written beside the service as sumida reads them: the default currency, a one-hour lifetime for a hold
  the caller gives no lifetime of its own, and the payment provider `none` — nothing is bought; credits arrive by a
  grant alone. The `serve` process runs one hourly membership pass: sumida's own maintenance — the releasing of
  expired holds, the sweeping of ended lots and the notices, advisory-locked so several instances run each pass
  once.
- **This service alone decides which sources a person's runs may take.** The agency follows the order the hook
  answers and shapes it no further (the agency's `docs/supply.md`, 「The sources a run walks」); every setting that
  opens or closes a source is one this service declares and judges.
- **What each source stands on** (「The tables」): the monthly limit of organisation credits as the links of
  `supply.credit-allowance`, whether organisation supply is open as the links of `supply.organisation` and the
  personal-account rule as the links of `supply.accounts` (「The delegation chain」); the platform's money settings in
  their one row, seeded `credits_per_dollar` 1500, `reservation_credits` 200 and `enforce` false; every reservation
  of organisation supply this service opens in `supply_reservations`; and every settled cost in `supply_costs`. The
  kinds `supply.policy` and `supply.own`, which no source is left for, are taken away with their links and rules as
  the service stands.

### How an order is resolved

- **A person's order is their own supply, then their organisation's, then `stop`:**
  - `personal` first, unless the personal-account rule closes it (「The personal-account rule」);
  - `organisation` after it where the platform opens organisation supply for the person and no unit below closes it,
    the personal-account rule leaves supplied accounts open and their credit allowance is not spent (「Organisation
    supply」).

  Each closed source names the layer that closed it, `blocked-by-administrator` or `blocked-by-organisation`.
- **A person's credit allowance is their monthly limit of organisation credits:** the delegation chain's
  `supply.credit-allowance` resolved for them, `unlimited` or the organisation credits they may spend in a calendar
  month, set at the platform, at any unit and on the person, for one person, a named group or a unit by rules,
  each link narrowing what stands above it. Once their organisation supply's spend of the month reaches it,
  `organisation` leaves their order, closed by `blocked-by-administrator` where the person's own link set the
  smallest allowance and by `blocked-by-organisation` otherwise.
- **`stop` stands last in every order;** a hook answer leaves it out, since the agency says the stop itself when no
  source is left.
- **`GET /supply/me` answers the resolved order and each source's standing,** the reason beside each it does not
  allow. Nothing of it is the person's to switch or to reorder.
- **The order is asked afresh for every run;** nothing of one is cached.

### The personal-account rule

- **Whether a person may run on their own accounts, on supplied ones, or both, is the chain's `supply.accounts`
  alone**, a `keys` kind this service declares, `narrowing`, with rules, held at the platform's link and a unit's,
  of the choices `personal` (the person's own accounts and keys) and `shared` (every account and key their
  organisation supplies). Both stand by default: allowed. `shared` alone forbids personal accounts; `personal`
  alone keeps a person to their own.
- **Each link narrows what the links above allow;** a lock at a link keeps every link below from narrowing it
  further, and a unit's head writes their unit's link as with every kind (「Who changes a link」).
- **In the resolution** a missing `personal` closes `personal`, and a missing `shared` closes organisation supply,
  each by `blocked-by-administrator` where the platform's link left it out and `blocked-by-organisation` where a
  unit's did. A person's local AI is personal supply and goes out only where their order reaches `personal` (the
  agency's `docs/supply.md`, 「A person's local AI」).

### The hook

- **One route, `POST /supply/hook`,** reached only by a caller presenting the server's bearer token, or a key that holds `editor`
  on `web/supply-hook:root` (the agency's). The body is `{ point, ask }` with the ask's `op`, and
  the answer is `{ answer }`. Amounts are US dollars, times epoch milliseconds, `run` is the agency's supply
  key for the run, a string (the agency's `docs/api.md`, 「Hook points」), and the `key` of every ask
  that moves money is `<run>:<step>:<op>`, taken once end to end: the key is carried into sumida's own
  idempotency and kept unique here, so a repeated ask answers what the first did and moves nothing twice.
  - **`order`** answers `sources`: the resolved order of the ask's `account`, each entry `personal` or
    `organisation`, `stop` left out.
  - **`reserve`** opens a reservation of `reservation_credits` credits for organisation supply, at the ask's
    `account` and `step`, and answers `accepted`, the `reservation` id opened (an opaque text the service
    generates and keeps in `supply_reservations`), its `amountUsd` and its `expiresAt`. When it refuses it
    answers `accepted` false and `reopensAt` where a moment is known: the expiry of the standing hold that holds
    the room down.
  - **`extend`** grows the standing reservation by one reservation unit at a time and answers its whole
    `amountUsd` now and its new `expiresAt`.
  - **`capture`** settles the ask's `costUsd` against the source, answers `taken`, and writes the cost to
    `supply_costs`. A capture may exceed what the source holds: sumida is asked with a ceiling of one
    reservation unit of debt, what stands over the ceiling is captured to it and the overage recorded in
    `supply_costs` and charged nowhere, and a capture of a reservation already past its expiry is taken as a
    direct charge of that amount. `release` answers `taken` and gives the reservation back unspent.
- **While `enforce` is on, a reservation is opened only for a source the person's resolved order holds;** one a
  layer closed is refused.
- **Organisation supply is reserved through the hook,** under `organisation` (「Organisation supply」), in credits
  converted at the standing `credits_per_dollar`. Its cost counts as organisation credits: it is recorded in
  `supply_costs` under `organisation`, counts toward the person's month of organisation-credit spend that their
  credit allowance holds, and, while `enforce` is on, is reserved against the wallet of the person's organisation
  (sumida's holds, captures and releases). Where that organisation keeps no credit wallet, the cost cannot be
  charged anywhere and is recorded alone.
- **While `enforce` is false** every ask records and answers as though the source were unlimited: the order
  is resolved and answered, a `reserve` is accepted at the full size and opens no sumida hold, nothing is ever
  refused, and so a run is never stopped by supply. `capture` and `release` still answer taken, still move
  their reservation's state, and still write `supply_costs`; the wallets stand untouched. Turning `enforce` on is
  the owner's call, made with `PUT /supply/platform`.
- **Registration:** as the server starts, where its settings name the agency, it answers `PUT
  /hooks/supply` at the agency with its own address plus `/supply/hook` as the `url` and its own token as the
  `token`, the same tolerance the receiver declaration has — a start where the agency is unknown or refuses
  goes on, the agency's rule for that case being that a person's run then takes personal supply alone.
  `DELETE /hooks/supply` takes the registration away.

### Organisation supply

- **A unit may hold supply of its own:** keys and Claude accounts it registers at the agency, which its people's runs
  go out on (the agency's `docs/supply.md`, 「Organisation supply」). Whether a person may take it is the delegation
  chain's `supply.organisation`, a flag this service declares, `narrowing` and off by default, held at the platform's
  link and a unit's with rules. A unit's word alone never opens it: it stands open for a person only where the
  platform's own link says so for them — its value, or a rule naming them, a group of theirs or a unit on their path,
  as the platform administrator opens it for one company — and no link below closes it. A head writes their unit's
  link; a lock keeps the units below from closing it further.
- **Where it stands open and the person's credit allowance is not spent, the resolution places `organisation` after
  `personal`,** and the hook answers it there; the agency takes the credential of the nearest unit of the person's
  path that holds one for the run's road. `GET /supply/me` answers its standing beside `personal`, closed by
  `blocked-by-organisation` where a unit closed it or the allowance is spent and by `blocked-by-administrator` where
  the platform does not open it.

### Who may change and read what

- **Only sumida's existing organisation relations stand behind the supply routes;** no new relation is
  declared. An organisation's credits are its `credit_manager` or its `manager`'s, a head reaching down the tree
  as sumida's `manage` does; everything platform-wide — the conversion rate, the reservation size, `enforce`,
  granting credits to anyone, the ledgers and the audit — is a platform administrator's; and reading a person's
  supply is the `credit_manager` or `manager`
  of the unit the person stands in, a platform administrator everywhere. The credit allowance is written on the
  delegation chain as every kind is (「Who changes a link」). `GET /supply/units` reads these relations back for the
  console: each company whose credits — its own or a unit's under it — the reader holds, and every company for a
  platform administrator.
- **Of another person's personal supply an administrator reads which providers it serves, never a credential
  and never a secret's value:** the roads come from the agency's own administrator read (`GET
  /personal-supply` under the person's `Owner-Key`), and the credentials stand in the agency and the secret
  store (「The secret store」). The person's own supply screen reads and changes the logins and keys through
  the agency's personal-supply routes directly (`docs/boundary.md`, 「Calls the console makes」); this service
  holds no copy.
- **The routes the console calls stand in `docs/boundary.md`, 「Supply」;** what each does is the two paragraphs
  above, the refusals they name, and the tables below. The audit (`GET /supply/credits/audit`) is written by
  the acts it reports: every grant and every change of the rate or `enforce`.

## Account security

What keeps an account its holder's beyond the password: the mail the platform sends of its own, a verified email,
a forgotten password set again by mail, a second factor, the sessions a person sees and ends, the guard on the
sign-in, and what the administrator and a person's heads do to an account. Every route here is the service's own,
under its token; the console is the one caller, and a browser reaches none of them.

A token made here — a reset or verification link's, a sign-in's ticket, a remembered browser's — is `sk-bmo-`
followed by 32 random bytes in URL-safe base64 with no padding, so the platform's secret shapes (bmo-chat's
`secret-shapes`, the `sk-key` shape) know it by its start alone. One made bare before that still answers, since each
is looked up by its hash, and each turns over by itself as it expires or is used, so none is rotated by hand.

### The platform's own mail

- **The platform sends mail of its own** — reset links, an email's verification, security notices — through
  bmo-mail, which keeps the mail servers as records many accounts choose from. The administrator sets the system mail
  on the 플랫폼 screen's 메일 tab with the platform chosen (`docs/web.md`, 「메일」): one of the outgoing server records bmo-mail keeps for the platform, the sender's address and name, and
  the name of a secret in the platform's space of the secret store (「The secret store」) of the kind `account-login`,
  whose `USERNAME` and `PASSWORD` the server is signed in with.
- **The system mail stands on the delegation chain,** as the setting kind `mail.system` (「The kinds the service's
  own consumers declare」): its value at the platform link is the platform's system mail, and the 메일 tab reads and
  writes that link. An organisation unit may hold a mail of its own as the same kind's value at its unit link, set
  through the chain's own routes (「A link's entry」) and readable and settable only down the chain, its login a name
  in that unit's space; a unit that says none follows the platform's.
- **A send to a person goes on the nearest mail their chain answers:** their unit's own where it holds one, the
  platform's otherwise. A login named in a value answered at a unit link goes to bmo-mail as its address under
  `env/` — `units/<unit>/<name>` — so it is read in that unit's space; the platform link's name goes as it
  stands. The `GET /mail` and `PUT /mail` routes and the administrator's test send are the platform link alone.
- **No password of the mail server stands here.** The setting names the secret alone, and the send names it to
  bmo-mail, which reads it off the data root's `env/` as every unit reads a secret by its name; the service never
  reads its value, and no route answers it.
- **The service reaches bmo-mail at the address its settings name, `mail.base`, under its key** and, where that
  is refused, the credential `mail.token` (`docs/boundary.md`, 「Calls the server makes」): bmo-mail's list of its outgoing servers, for the
  choice, and its system send, one mail a call.
- **System mail is set up** where bmo-mail is named in the settings, an outgoing server is chosen and a sender's
  address stands. Until then every act that would send mail says plainly that mail is not set up, and the console
  offers what stands in its place: the administrator's one-time link to hand over (「A password set again」).
- **A mail is written in its reader's language,** the one their account reads the console in, Korean where they
  chose none; its words are the server's pack's `account-mail` part. Each goes as plain text and as HTML, with one
  link where it carries one, and with a kind bmo-mail's log keeps it by: `test`, `email-verification`,
  `password-reset`, `password-changed`, `account-locked` or `new-device`.
- **A mail that does not go is said:** the act that sent it answers 502 `mail-failed` with bmo-mail's sentence, and a
  notice that goes beside another act — a lock, a new browser, a changed password — is written to the error stream
  and the act stands.
- **`GET /mail`** — the system mail as set, with whether it is set up, whether the secret it names stands, and the
  outgoing servers bmo-mail offers, an empty list and `mailService` false where bmo-mail is not named or does not
  answer. **`PUT /mail`** writes it whole, a server bmo-mail does not offer refused 400 `bad-mail`; no server leaves it
  not set up. **`POST
  /mail/test`** sends one test mail to the address named, in the administrator's language, and answers bmo-mail's
  refusal where it refuses. All three are the platform administrator's alone, by sumida's word for the user `Owner-Key`
  names: no unit's head and no member reaches them.

### A verified email

- **An account's email is the profile's** (「Users and senders」). It is verified by a link mailed to it, and only a
  verified email is sent a reset link or a security notice.
- **A change of the email undoes its verification:** a verification holds the address it was made for, so a profile
  naming another one reads unverified until the new address is verified in turn. The console asks for the mail as the
  email is changed, where mail is set up.
- **`POST /users/{user}/email/verification`** — mails a verification link to the profile's email, by the account's
  holder or the administrator; 409 `mail-unset` where mail is not set up, 400 `no-email` where the profile keeps none.
  The link stands 24 hours and for one use. **`POST /email-verifications/{token}`** — the link used: the email it
  was made for is verified, where the profile still names it; 404 `link-gone` otherwise.

### Signing in

- **The console signs a person in through `POST /sign-ins`,** never through sumida's own route: the login, the
  password, the token of a device remembered for the second factor where the browser holds one, the browser's
  address in `X-Real-IP` and its `User-Agent`. The answer is one of two:
  - `signed-in`, with the session's cookie set on the answer as sumida sets it, the user, and `enrol` where the
    organisation asks a second factor the account does not hold yet (「The second factor」);
  - `second-factor`, with a ticket: the password matched and the account holds a second factor. The ticket stands
    five minutes and takes five wrong codes; `POST /sign-ins/second-factor` hands it back with a code from the
    authenticator or a recovery code, and `remember` to have this browser asked no code for 30 days, which answers a
    device token beside the session.
- **Refusals say nothing of whether the login stands:** a login no account answers to and a wrong password are both
  401 `wrong-credentials`, the password checked at the same cost either way. A disabled account is said only after
  its password matched, 403 `account-disabled`. A wrong code is 401 `wrong-code`, and a ticket used up or past its
  five minutes 410 `ticket-gone`.
- **sumida's own sign-in, `POST /sumida/auth/session`, is closed** (404): a sign-in that skipped the guard and the
  second factor would be a road around both.
- **The guard on the sign-in counts failures** — a wrong password and a wrong code alike — by the login as it was
  typed, its case set aside, so a login that names nobody is held as one that does, and by the browser's address:
  - **By the login:** from the third failure in a row, within 15 minutes, the next try waits 2, 4, 8 seconds and so
    on, at most 60; the tenth locks it for 15 minutes, its password matching or not, and the person is mailed once
    that their account was locked, where the login names an account with a verified email.
  - **By the address:** from its tenth failure within 15 minutes the next try waits likewise, at most 300 seconds,
    and its fiftieth shuts the address out for 15 minutes.
  - **A try made too soon is not tried:** it answers 429 `throttled`, and a locked login 423 `locked`, each with
    `Retry-After` in seconds; neither is counted. A sign-in that goes through ends the login's run.
- **A sign-in from a new browser is told to its person:** where an account that signed in before signs in with a
  browser it never signed in with — its user agent read with its version numbers set aside — a notice is mailed to
  its verified email, naming the browser, the address and the moment.
- **Every try is kept for the person:** the moment, the address, the user agent and how it ended (`signed-in`,
  `second-factor`, `wrong-password`, `wrong-code`, `throttled`, `locked`, `disabled`), for 90 days.
  **`GET /users/{user}/sign-ins`** answers the newest 50, to the account's holder or the administrator.
- **When each user last signed in** is kept as it was (「The people roster」), written by a sign-in that went through.

### The second factor

- **The second factor is a time-based code** (RFC 6238: SHA-1, six digits, 30 seconds), from any authenticator.
  A code is taken one step either side of now, and a step once: a code used is refused if typed again.
- **A person enrols from their own account:** **`POST /users/{user}/second-factor`** makes a secret waiting to be
  confirmed and answers it, its `otpauth://` address and that address drawn as a QR code, an SVG made by the service
  itself, so no other site sees the secret. **`POST /users/{user}/second-factor/confirm`** with a code from it
  confirms it and answers ten recovery codes, shown this once and kept hashed, each good for one sign-in in place of
  a code. **`POST /users/{user}/recovery-codes`** makes ten new ones in their place. All three are the account's
  holder's alone.
- **A person turns it off** with their password, **`POST /users/{user}/second-factor/off`**; refused 409
  `second-factor-required` where their organisation asks for it.
- **The administrator and the person's heads reset it:** **`DELETE /users/{user}/second-factor`** takes the factor,
  the recovery codes and the remembered devices away, and is kept in the person's history (「A person's history」).
  A head is one who heads the unit the person stands in or a unit above it, as for a departure (「A person who
  leaves」).
- **An organisation asks a second factor of its people** by the chain's kind `account.second-factor-required`, a
  flag, nearest link first, at the platform, a company and a unit (「The delegation chain」); the console sets it on
  the 플랫폼's 보안 tab. A person it holds for who holds none is answered `enrol` at each sign-in, which the console leads
  to the enrolment.

### Sessions and devices

- **Every session the sign-in makes is kept as a device of its account:** the session's id hashed, the address and
  the user agent it was made from, when it was made and when it was last seen, the session check moving the last
  at most once a minute.
- **`GET /users/{user}/devices`** — the account's devices standing, the newest seen first, the one the call's
  `Session-Id` names marked as this one; the holder's alone. **`DELETE /users/{user}/devices/{device}`** ends one:
  the session check refuses it from then on. **`POST /users/{user}/devices/others`** ends every other one and answers
  a fresh session for this one, set on the answer, which the console's seal takes in place of the old.
- **A password set ends every other session:** a change of one's own password ends every session but a fresh one
  answered for the device that changed it, as above; a reset ends every one. The current password handed again as
  the next, which the console sends to check it alone, ends nothing. Both stand on sumida's own mark of when
  an account's credentials were last reset, which refuses every session made before it.

### A password set again

- **A person who forgot their password asks for a link** on the login screen, by their login or their email:
  **`POST /password-resets`**. The answer is the same 202 whatever was asked, so it tells nobody whether an
  account stands. Where the words name an enabled account with a verified email and mail is set up, a link is mailed
  to it: one use, 30 minutes. Each account is mailed three such links an hour at most, counted since its password was
  last set by one, and each address asks ten times an hour at most; past either, nothing is sent and the answer is
  the same.
- **`GET /password-resets/{token}`** reads whether a link stands and the login it is for; **`POST
  /password-resets/{token}`** sets the new password, of eight characters or more, ends every session of the account
  and every other link of it, and mails the person that their password was changed. A link used, replaced or past its
  time is 404 `link-gone`.
- **The administrator and the person's heads reset a password** from the person's row: **`POST
  /users/{user}/password-reset`**. Nobody sets or reads the password: a link is made, one use and 24 hours, the
  account's sessions end, and the act is kept in the person's history. Where mail is set up and the email is
  verified the link is mailed and the answer names the address it went to, partly hidden; a mail that does not go
  answers 502 `mail-failed` and leaves the account as it stood, its sessions and its links untouched. Otherwise the
  answer carries the link itself, once, for the one who made it to hand over.
- **The account command** sets a password from the machine as it always did (「The account command」).

### The administrator's acts on an account

- **`GET /users/{user}/security`** — what stands of an account's security: its email and whether it is verified,
  whether it holds a second factor and how many recovery codes are left, whether its organisation asks one, whether
  it is enabled, when it last signed in, and whether mail is set up. The holder, the administrator and the person's
  heads read it.
- **`PUT /users/{user}/enabled`** — the administrator disables an account or enables it again; a disabled account
  signs in no more and every session of it ends at its next check. The administrator's own account is refused 409
  `own-account`, and an account marked left 409 `left`, since leaving is for good. Each is kept in the person's
  history.

## The account command

- **The server's binary makes the user a name signs in as, or gives one standing a new password,** with the
  password read from standard input so it stands in no process listing.
  - A user made is enabled, in the first company with the default role (「The data move」), and given the
    console sections in force — their rooms and their account read and written — holding nothing else
    until it is granted; `--administrator` also makes it a platform administrator,
    one more beside those that stand (「The platform administrators」).
  - A user standing is enabled again with the new password, and keeps its grants and its links.
  - The password is hashed as sumida hashes every password.
- **It writes the database the service reads,** the one its settings name, and refuses where the data move has
  not run.
- **People reach it through the console's user script,** which hands it the name and the password
  (`docs/web.md`, 「Making an account and resetting a password」).
- **The agent verbs are another command,** `bmo-web`, and a hosted tool: the people's accounts, the organisation,
  the invitations, the names in a secret space, the secret kinds and the delegation chain worked by the owner's
  supervisors through this service's own routes (`docs/verbs.md`).

## Whose work a job is

- **Work stands only on a repository of its holder's side,** as the agency holds it (bmo-agency's
  `docs/api.md`, 「A repository takes the work of its own side alone」): an item filed, a worker held, a job
  launched and a repository lent are refused where the supervisor's account and the repository's owner
  differ, the platform's side being the repositories of no account or of the administrator's own. Whether the
  user holds a Claude account of their own is the agency's to answer too.
- **A member changes their own account's agents alone:** the console sections decide which part of agent
  management a member reaches, and the agency then refuses a change to a supervisor, a repository or a role
  agent filed under another account or the platform's (bmo-agency's `docs/api.md`, 「Who a caller acts for」).

## The tables

- **The schema starts at the 1.0.0 baseline,** one migration that makes every table of the database, sumida's
  among them — its users, keys, relation tuples, access log and membership domain, with their functions, triggers
  and the `uuid-ossp` extension they are made with — and seeds what a blank database starts with: sumida's
  bootstrap relation definitions and mail forms, the platform's supply policy and settings rows, and the default
  secret kinds (「Secret kinds」). Its way down drops all of it. sumida's boards and files stay unmade, and its rules
  over them read as absent. Every later change to the schema is a migration after the baseline; sumida runs no
  migrations of its own on this database. Migrations are run by sea-orm's migrator, which keeps the ones it ran in
  its own table, `seaql_migrations`, through the one entry point the `migrate` command and the tests
  both call.
- **An install from the last release before 1.0.0 is taken as it stands.** A database whose record names every
  migration of that release, sumida's among them, and nothing else, holds the baseline's schema with what the
  baseline no longer makes: the table of a grant's words, `grant_words`, and the relation tuples and the rules'
  projection rows of the kinds the rules no longer declare — a room (`bmo_room`), a room's members (`bmo_member`),
  a worker (`bmo_worker`), a repository (`bmo_repository`) and a tool capability (`bmo_tools`). In one
  transaction those are taken away, every other table and row left as it is, and the record is rewritten to name
  the baseline alone. A database whose record names only part of them is refused, with the migration it stopped
  at; it is brought to the last release before 1.0.0 by that release first.
- **An install whose record names the baseline beside the migrations the baseline has since taken in** —
  `m20261201_000002_no_room_grants` and `m20261201_000003_no_object_kinds`, which took the room relations and the
  agent object kinds away — is taken the same way: what of those kinds it still holds is taken away, and the
  record is rewritten to name the baseline alone, in one transaction. One that ran both holds nothing of them, so
  no table and no row is touched. A record naming the baseline alone is left as it is.
- **The migrations after the baseline run after it, in their order,** an install taken as it stands among them:
  `m20261201_000004_user_nodes_many` keys `user_nodes` by account and machine and marks every row it finds as its
  account's binding. Its way down keeps each account's binding alone and keys the table by account again.
  `m20261201_000005_user_nodes_co_owned` names the mark `co_owned`, keeping every row's value and the rule that a
  machine one account holds alone takes no other account, and adds `is_default`, at most one an account, marking
  each account's binding its default and no designation. Its way down drops the mark and names `shared` again.
  `m20261207_000010_user_nodes_binding` leaves `user_nodes` the binding alone, one row an account, since agency's
  records hold which nodes an account stands on and with which marks: every row is first kept as it stood in
  `user_nodes_retired`, the designations and the co-owned and default marks then go. Its way down puts them back from
  the kept rows.
  `m20261207_000011_node_installs` adds `node_installs` (「A node added by an install code」); its way down drops it.
  `m20261208_000012_desktop_machines` adds `desktop_machines` (「Desktop pairing」); its way down drops it.
  `m20261208_000013_room_leaves` adds `web_room_leaves`; its way down drops it.
  `m20261212_000018_node_install_label` adds `node_installs.label`; its way down drops it.
  `m20261212_000019_own_photo_hidden` adds `web_own_photo_hidden`; its way down drops it.
  `m20261218_000020_own_photo_shown` adds `web_own_photo_shown` and drops `web_own_photo_hidden`; its way down does
  the reverse.
  `m20261222_000021_profile_message` adds `user_profiles.message`; its way down drops it.
  `m20261223_000023_room_thinking_hidden` adds `web_room_thinking_hidden`; its way down drops it.
  `m20261224_000025_pinned_rooms` adds `web_pinned_rooms`; its way down drops it.

Beside sumida's own, the schema holds:

| Table | What it holds |
|---|---|
| `user_senders` | the link from a chat service's sender to a user |
| `user_profiles` | a user's job title, rank, duty, contact details and profile message, keyed by sumida's user; an account keeping none has no row and reads empty |
| `company_roles` | each company's roles: key, name and place, lowest first (「Roles and unit kinds」) |
| `unit_kinds` | each company's unit kinds: key, name and their order |
| `unit_attributes` | a unit's kind, short name and the unit it reports to, with its company so a short name is held once in it; a unit setting none has no row |
| `user_roles` | the role a person carries in their home unit; one carrying none has no row |
| `unit_posts` | each post: the person, the unit, its role or none, who gave it and when (「Concurrent posts」) |
| `unit_appointments` | each acting appointment: the unit, the person, its end, who made it and when, and who ended it early and when; the grant itself is sumida's tuple (「Acting」) |
| `org_history` | each change of a person's place (「A person's history」) |
| `user_invites` | each invitation: its token, its unit, whether it makes a head, the person's name it was made for (empty where none was given), who made it, when it closes, and who used it and when |
| `user_nodes` | the machine an account is bound to, one row an account: its hub agent, when the account was bound to it, and when it was last proven |
| `user_nodes_retired` | every `user_nodes` row as it stood before the binding was left alone, with its designation, co-owned and default marks, and when and with what outcome the console folded it into agency's records |
| `node_installs` | each node install: its machine's name, its code hashed, the account, the name its node is to be shown by where the person gave one, when it was made and closes, and when its machine attached and it was settled |
| `desktop_machines` | each PC the desktop app was paired on: its machine name, the account, the PC's fingerprint and computer name, when it was paired, and when its machine attached and it was settled |
| `machine_share_asks` | each invited account's ask to share a machine: the machine's name, when it was asked, whether it is asked, approved or refused, and who decided it and when |
| `user_departures` | each account marked left: when, and by whom |
| `user_sign_ins` | when each user last signed in (「The people roster」) |
| `sign_in_tries` | each sign-in tried, kept 90 days: the login as typed in lower case, the user it named or none, the address, the user agent, how it ended, whether it counts as a failure, and when (「Signing in」) |
| `sign_in_locks` | each login locked: until when, and whether its person was mailed |
| `account_links` | each link mailed or handed — a reset or an email's verification: its kind, the user, the token hashed, the address it was made for, who made it, when it stands until and when it was used |
| `email_checks` | the address each account's email was verified as, and when |
| `second_factors` | each account's second factor: its secret, a secret waiting to be confirmed, when it was confirmed and the last step a code was taken at |
| `recovery_codes` | each account's recovery codes, hashed, and when each was used |
| `remembered_devices` | each browser remembered for the second factor: the token hashed, the user and when it stands until |
| `account_devices` | each session the sign-in made: its id hashed, the user, the address, the user agent, when it was made, last seen and ended |
| `designed_relations` | each relation a service declared and why, the ground of the tuples a declaration gives (「Relations」) |
| `designed_requests` | when each request first came |
| `designed_decisions` | what an administrator decided on a request |
| `attachments` | each attached service's address and what it offers, under its namespace (「What attaches」) |
| `owner_records` | each owner record as it stands, its people among it, and the revision of its last change; a deleted one stays, marked (「What attaches」) |
| `lent_pictures` | each company's picture once lent its people's BMOs, the bytes with their type, kept until the console has told them from the pictures set on BMOs and gone with the company (「A person's BMO profile」) |
| `node_services` | each service a unit reads on a person's own node: its key, its name, its probe and when it was last declared (「Node services」) |
| `unit_pictures` | each unit's own picture: the bytes with their type, and who set it and when (「A unit's picture」) |
| `user_pictures` | the picture each person registered: the bytes with their type, and who set it and when (「A person's picture」) |
| `unit_tree_edits` | each unit open to tree editing by its heads, and who opened it and when (「Companies and organisation units」) |
| `own_agents` | each person's own BMO profile: the name, the call names, the persona and the picture with its type, kept whether or not they may use it |
| `secret_kinds` | each secret kind: its key, name, description and fields, and the order kinds were added in |
| `settings` | the service's own keys: the mark that the move is written and the system mail (「The platform's own mail」) |
| `web_users` | the console's own accounts, the sign-in that stands before the model is in force |
| `web_push_devices` | a user's browsers that take push notices |
| `web_tab_states` | a user's open tabs per screen, and the title bar's usage pins |
| `web_palettes` | the bubble palette each user reads rooms in |
| `web_themes` | the theme each user reads the console in |
| `web_languages` | the language each user reads the console in, where they chose one (`docs/web.md`, 「Wording and the language pack」) |
| `web_presence_hidden` | each account that turned its presence off, by its user, and when; an account showing its presence has no row (「Showing one's presence」) |
| `web_own_photo_shown` | each account that turned its own photo on, by its login, with the user where the sign-in has one, and when; an account not showing it has no row (「Showing one's own photo」) |
| `web_room_thinking_hidden` | each account that turned the thinking line off, by its login, with the user where the sign-in has one, and when; an account seeing it has no row (「Showing the thinking line」) |
| `web_pinned_rooms` | the rooms each account pinned for itself, in its order, by its login, with the user where the sign-in has one, and when the account last changed one; an account that never pinned one has no row (「A person's own pinned rooms」) |
| `web_room_reads` | how far each user has read each room (`docs/boundary.md`, 「A room given another number」) |
| `web_room_leaves` | each room an account left or was taken out of on the console, when, and whether the receiver still owes taking the membership away; the row goes once the account is let in again (`docs/web.md`, 「Access」). With `web_room_reads` and `web_pinned_rooms` the only tables here that name a room |
| `web_guides` | each account's progress through the start guide, by its user: the flow, the step reached, the supply's need as read when the flow began, whether that supply was put off, the road chosen, and when it was finished or put aside (`docs/web.md`, 「The start guide」) |
| `document_talk` | the console's threads about a document: each word said over one, by whom, with the passage, heading and version it was said over (`docs/documents-viewer.md`, 「The record」) |
| `todo_talk` | the console's threads about an item: each word said about one by the item's number at bmo-job, by whom and when (`docs/web.md`, 「Talking about an item」) |
| `chain_kinds` | each setting kind declared on the delegation chain: its key, the unit that declared it, the declaration whole as JSON, and when it was last declared (「The delegation chain」) |
| `chain_links` | each link's entry of a kind: the kind, the link (`platform`, `unit:<id>` or `person:<id>`, with the unit or the person it names), its value (JSON, null where it follows above), its delegation, and who set it and when; a link holding no value, `inherit` and no rule has no row. The supply policy's links hold `allowed`, `order` and, at the platform, `overridable` and `orderOverridable`; a person's own supply setting holds `order`, `off`, `on` and `personalCreditCredits` |
| `chain_rules` | each rule of a link at the platform or a unit: the kind, the link, whom it names (`person:<id>`, `group:<id>` or `unit:<id>`, with the person, group or unit), its value, and who set it and when |
| `chain_groups` | each named group of people: the unit keeping it, its name, and who set it and when |
| `chain_group_members` | each member of a group |
| `supply_settings` | the platform's one supply settings row (`id` = 1): `credits_per_dollar`, `reservation_credits`, `enforce`, and who set them and when (「Supply」) |
| `supply_plan_exposures` | what organisation plans once exposed to a unit and which it ran on, rows no code reads any more and none deletes |
| `supply_reservations` | every platform reservation this service opened: its `id` as answered to the agency, `run` (the agency's supply key, text), `step`, `user_id`, `source`, `amount_credits`, `spent_credits`, `expires_at`, `state` (`open`, `captured`, `released`), `sumida_reference`, the `key` it was opened on (unique), and its moments (「Supply」) |
| `supply_costs` | every settled cost, one row per accepted capture and every personal-supply cost recorded: `run` (the agency's supply key, text), `user_id`, `org_id`, `source`, `credits` (0 for personal supply), `cost_micros`, `settled_at` and its `period` (`YYYY-MM`) (「Supply」) |
| `removals` | each permanent delete (「The removal record」): `what` (`account` or `unit`), `subject` (the user's or the unit's id), `login` and `name` as they stood, `removed_by`, `removed_at`, and `result`, every unit's removed counts as JSON |
| `supply_audit` | every supply act an outsider must be able to name: each grant of credits and each change of the conversion rate or `enforce`, with the policy and plan acts of older entries — who, when, what kind, its subject and its detail (「Supply」) |

## Tests

- **The baseline's tests** migrate a blank database and find it shaped as the baseline and the migrations after it
  laid on a blank database, its record naming those alone and its starting rows standing; take an install at the
  last release before 1.0.0, holding a row of its own, room and agent object grants and a grant's words, to a
  record naming the baseline and the migrations after it, shaped as a blank database migrated, those grants and
  words gone and its own row unchanged, a second run changing nothing; take an install recording the baseline with
  the migrations it has since taken in, in full and in part, the same way; refuse an install holding only part of
  the last release's record and leave it as it was; take every migration down to a blank database; and find an
  account's binding and its designation kept through the co-owned mark's naming with their marks, and kept whole in
  `user_nodes_retired` as the binding is left alone.
- **The section tests** stand a user made, read the defaults they are given, have an administrator write one
  person's read and write, and ask the check for a permitted and a refused relation; a user other than the
  administrator is refused the write and the users list.
- **The people tests** read the same company's people by name, unit, job title and contact, across the units
  of one company, see a member's answer carry no contact detail, find nothing of another company, and match no
  contact detail a member may not see; a platform administrator neither finds nor reads a person of another company
  by the standing alone, and finds and reads them once that company makes him a head of its own unit.
- **The roster tests** walk a page to its end in name order, search and filter it, and open one person with their
  unit's path, headings, departure and machine: the administrator looks through every company, one he neither
  stands in nor heads included, a head of a company's own unit through that company alone and with
  no contact detail, and a head of a unit below a company or a member through none.
- **The invitation tests** stand a stand-in hub: a head invites a member into their unit and not a head, reads
  the units they may invite into with their parents and their company, an invitation into a unit three levels
  down makes its head there and one into the company itself a member of it, an invitation already standing in the
  table is listed, viewed and accepted into its unit and role as it was made, an invitation made with a person's
  name shows it on its link and in the list and gives it to the account, a name given at acceptance standing in its
  place, an expired or used invitation opens nothing, acceptance makes a disabled account bound to its machine with
  a credential the hub's key verifies, proof enables it once the hub holds the agent, and the machine check says
  gone where the hub holds none. A second account is bound to a machine another account is bound to, agency judging
  who owns it. The rows kept from before are listed until each is folded, and stay once folded. An ask to share a
  machine is listed to the machine's holder as well as to the head who approves it, and never to the asking account.
- **The pairing tests** stand the same stand-in hub and a clock of their own: a pairing asked, read as waiting,
  approved by a person bound to a machine and read once, with the approving user and a credential the hub's key
  verifies for that machine, then gone; a person bound to none given a fresh binding; an expired pairing answering
  410 and approved no more; a second approver refused; an approver bound elsewhere or marked left before the read
  answering 410 and no credential; an address refused past its tenth pairing until its window passes; an invitation
  approving for its waiting account alone; each PC of an account attaching under a name of its own, kept when it is
  paired again, never a name an installed agent holds, and listed until settled; and a waiting account enabled by the
  sign-in that carries its app's pairing.
- **The profile tests** read an account's profile empty where it keeps none, have its holder and an
  administrator write it whole, the person's name among it, see that name answered by the user's own route,
  the users list and the directory, and refuse any other login. A body of the five fields alone leaves the rank,
  the duty and the message as they stand; the directory and the roster answer the title composed from the rank
  and the role where either is set, and the job title kept where neither is.
- **The organisation tests** make a company and units under it as the administrator, rename and move one, refuse
  a move into another company and under itself, grant and take away a head, place a user, and refuse every one
  of these to a member.
- **The BMO profile tests** stand a company with units under it, its heads and a member, and read each part of the
  member's profile from the deployment, then the company's default, then their own once permitted, the company's
  again once the permission is withdrawn with their own kept, and their own once it is given back; the permission
  set on the company, a unit, the unit below it and the person, each read nearest first, none set withheld, and the
  administrator always permitted; the list of a company's units and people with each setting and what it resolves
  to; each refusal, a member setting what they may not, a head setting their unit and below and not above, a value
  out of shape, bytes that are no picture and a picture over 10 MB; and a member's BMO wearing its own picture while
  permitted and none otherwise, the company's never.
- **The unit tests** stand a company with units under it, read a user's unit, company and path, read a unit's
  children, heads and members, and check that a head of a unit heads the units below it and not the one above.
- **The role and kind tests** write a company's roles and kinds whole as the administrator and as a head of the
  company's own unit, read them as a member and as a unit calling for one, refuse a head of a unit below, a member
  and anyone of another company, refuse a list out of shape, and refuse removing a role a person carries or a kind
  a unit carries. A move sets a role, keeps it where it names none for a person who stays, and drops it for one
  coming from another unit; `GET /units/{unit}` answers it beside `members`, whose shape stays.
- **The unit attribute tests** set a kind, a short name and a unit to report to, refuse a short name the company
  already holds, a unit to report to of another company and one that makes the line come round, and refuse a
  parent move that would.
- **The kind test** sets, changes and takes away a unit's kind and reads every route of 「What the server serves」
  that a unit's kind could reach before and after: only the list of units narrowed by kind and the roster
  narrowed by kind change.
- **The line tests** read a line through a unit it reports to and up its parents, each step's heads and role
  holders; who stands for a role at the nearest step; the next lower role's holders marked acting with the reason
  where no step holds it; nobody where none stands; and a reader of another company answered 404.
- **The subtree tests** read a division's subtree as its head, the administrator and an acting head of it: the
  division first and each unit after its parent, siblings by name, each with its heads marked acting or concurrent,
  its members with their roles and a member who has left marked, and its posts; a member of the company is
  refused, a reader of another company answered as if no unit stood, a head of a unit below refused the unit
  above, and a call naming no user refused.
- **The acting tests** stand an appointment and, rather than wait for its end, move the end into the past in the
  database: the person passes the unit check and is listed acting while it runs, and neither once its end has
  passed, with no act between; a second
  appointment ends the first; a lasting head is refused one; ending it early takes the standing away; a head of a
  unit above appoints and a head of the unit itself does not.
- **The post tests** give a person a post with a role and a head grant: they are listed concurrent in the unit and
  hold its role in its line, `GET /users/{user}/unit` answers as before, the roster narrowed to the unit counts
  them marked, a move of their home unit leaves the post's head grant standing, a move into the post's unit ends
  the post, and leaving ends every post.
- **The history tests** read a person's moves, roles, head grants, appointments and posts back on the roster's
  person read, newest first, with who did each.
- **The removal tests** stand a company with units under it, people in them and rows of every kind the removal
  counts, and a secret service standing in for the store: the read counts what the delete then removes, and a second
  read
  finds the account or the unit gone; the refusals, the caller's own account, an account not left, a subtree holding people and one holding an administrator, the last administrator standing
  beyond a test's reach since the caller is an administrator beside the account; a member, and a login naming the
  role sumida does not hold an administrator, refused every route; the delete taking the person's and the units' spaces
  and leaving every other person's, the platform's space and another account's rows left as they stood; and the
  removal record kept with the result handed over and read back by the administrator alone.
- **Every route of `docs/boundary.md`'s 「What the server serves」 answers in a test.**
- **The secret store's tests stand on a temporary folder** in place of the data root's `env/`: the modes a write
  leaves, the value kept before, the names refused, a base64 value written as its bytes, and that no answer and no
  refusal carries a value; the platform's space at the folder and a member's under `users/<user>/`, neither
  listing the other's; an administrator the account command made writing into and listing the folder the move's
  administrator does, and their own folder again once their standing is taken away; and every route refused to a
  key that is not its space's user, an administrator's included.
- **The secret kind tests** read the seeded defaults with their fields, add, change and remove a kind as the
  administrator, refuse each rule a kind can break and a key that does not match its path, read the kinds as a
  member, and refuse a member every change.
- **The supply tests** stand sumida's membership domain on the scratch database and resolve orders: a person's
  own supply first and their organisation's after it, each closed by the personal-account rule under a lock, the
  organisation's opened by the platform for one company and closed by a unit below or a spent credit allowance,
  `stop` always last. They drive the hook against sumida's own holds — reserve, extend, capture and release — and
  hold that the same key twice moves nothing, that a capture's debt is bounded by one reservation unit, that a
  reservation opens only for a source the order holds, and that with `enforce` off nothing is ever refused while
  every cost still stands; the agency's captured asks are answered. They open every supply route with each relation
  that opens it and nothing more: a `credit_manager` and a head on the unit's credits, a member and a
  `subscription_manager` on nothing and an administrator everywhere, and the units read names each company
  whose credits the reader holds; the kinds no source is left for are taken away as the service stands.
- **The delegation chain's tests** resolve a kind of each mode over a chain held in memory — the nearest value, a
  lock above cutting what the links below say, a narrowing amount and narrowing keys that no lower link widens, a
  layered kind's words top first, and a person's rule before a group's before a unit's before the link's own value,
  the nearer link first — and stand the routes on the scratch database: a kind declared, declared again by its own
  unit, refused to another and refused a shape change while in use; who writes which link and who is refused; a
  write below a lock refused `locked`; a `json` value refused `consumer-written`; rules and groups kept and refused
  out of shape; the resolution and whether a link may change it; a person's messenger accounts set on the services
  their chain lets them use and read by nobody else — the platform administrator among them, until the person's
  company makes him a head of its own unit, which reaches that company alone; and the credit allowance closing
  organisation credits once a month's spend reaches it.
- **The account security tests** stand the service on the scratch database with a stand-in bmo-mail that keeps what
  it is handed: the system mail set and read with no value of its secret answered; a test mail sent; a verification mailed and
  used, and undone by a change of the email; a sign-in answered `signed-in` and one answered `second-factor` and
  finished with a code and with a recovery code, a code used twice refused; the same refusal for a login that names
  nobody and a wrong password; the waits by the login and by the address and the lock with its one mail; a reset asked
  by login and by email answering the same as one for nobody, the link used once and the sessions ended; a reset by
  the administrator and by a head, mailed or handed, refused to anyone else and kept in the history; the second factor
  reset; a device ended and refused by the session check; and an account disabled and enabled, its own refused. The
  sessions themselves stand in the sign-in target, on the machine's Valkey.
- **The console's side tests against a stand-in** answering these routes, so a console test needs neither the
  binary nor Valkey.
