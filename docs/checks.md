# The repository's checks

## How the suite runs the tests

The suite `testbed.toml` declares has two units: the server's crate, whose test targets Cargo runs, and the
client, a Bun project of its own by its manifest and lockfile in `client/`, whose `check` script runs the
console's typecheck and then every test file under `client/tests` in one `bun test`.

- **A screen gets no browser test of its own.** A browser test is written only for a flow whose breaking does
  serious harm: sign-in, permissions, secrets, sending, saving or deleting. It runs once, at one width, in that
  flow's existing file where there is one. Widths are read by `client/tests/browser/screens.test.ts` alone, and a
  new screen only adds its address there. Everything else goes to a fast test; spacing, colour, position, motion
  and wording get no test.
- **The whole browser run takes about five minutes, the test console included.** Somewhat over is accepted; far
  over, tests are taken out or the way the console stands is changed.
  Each browser file drives a whole browser, one file after another, and a test that pins appearance breaks with
  every design change.
- **The browser tests run inside the client's check,** one file after another in that one process, so no two
  browsers ever come up side by side. The check runs with the real home, so Playwright finds the browser builds
  it pins; a file asks `touchReady()` and skips only on a machine without them.
- **They are not in the testbed's browser lane.** The testbed gathers no test file inside a project of its own,
  and its layout check holds every `package.json` to a project or the root's package workspace, which this
  repository does not have. So `client/` stays a project, and its browser files run in its check rather than as
  declared browser files.
- **Most browser files drive a running console** rather than a page of their own: each reads the console's
  address from `BMO_CONSOLE_TEST_URL`. The suite stands up no console, so without that variable they skip; every
  other browser file runs.
- **Every client file shares that one process,** its globals and the console's server state among them, such as
  the bundles attached. Bun reports a test that runs out of its time as failed and goes on, while the test's body
  runs on to its end in the tests after it. So state another describe sets up in its own hooks, the bundles
  attached among it, is taken back in a hook of the describe that changed it, never at the end of a test's body,
  where a late body would take it from the describe running then.
- **`h3` is loaded before any test,** by a module `client/bunfig.toml` preloads. The tests' compiler configuration
  maps `h3` to its folder, so Bun loads its CommonJS build for a test's own imports beside the ES build the app
  loads, and the two loading at once fail a file with `require() async module` over `uncrypto`.
- **A server a test stands up listens on the loopback address, `127.0.0.1`, alone,** as the tests reach it. A
  server left to Bun's default listens on every address, and a machine whose loopback reaches such a listener only
  after its first connection attempts are dropped makes every call to it wait seconds.

### The change check runs the touched tests alone

The suite runs the client whole. The change check runs the client's typecheck and then only the test files a change
reaches, as the `bmo` section of `client/package.json` asks: `tests` names the test files, `static` the typecheck
script, and `test_reads` what a test reads beyond what it imports (the testbed's `docs/checks.md`, 「Which tests a
change runs」). A change to the client's manifest, lockfile, compiler or runner configuration or a preloaded module
runs every test, and so does one to a workspace member's manifest, a patch or a vendored package.

A test is reached only through a name the testbed can read:

- **An import is spelled out** where the test stands. A route's test hands `routeOf` its own
  `import("…/server/api/…")`; a name put together at run time reaches nothing.
- **A file read as text is named by `new URL("…", import.meta.url)`**; a folder named so reaches everything under it,
  and nothing outside it.
- **Anything else is declared in `test_reads`,** such as a sweep that walks the sources from a folder's path.

`client/tests/test-reads.test.ts` holds the tests to this: it fails on a module that names a file another way and
neither is declared nor says there why it owes nothing, and on a declared glob that reaches no file.

The browser files that drive a running console import none of the screens they drive, so a change to a screen does
not reach them. The change check stands up no console and they skip there. A change to one of the flows they guard,
or to the harness, runs them whole once; any other change runs none (「Running the console-driven browser files」).

### The scratch databases

Every test that needs PostgreSQL makes a database of its own on the server `BMO_TEST_POSTGRES` names, else the
machine's own socket's `bmo_test`, and every name carries the process that made it:

- **The server's tests:** the first test of a binary migrates a template, `bmo_web_tmpl_` followed by the
  binary's process id; each test gets a copy of it, `bmo_web_copy_` followed by the process id and a count; and
  a module whose tests share one database seeds it once, `bmo_web_shared_` followed by the process id and a count.
- **The client's tests:** a test file gets a database of its own, `bmo_web_console_` followed by the process id
  and a count, and the browser harness one for its console, `bmo_web_browser_console_` followed by its process id.
- **A drop that fails fails the test.** A copy is dropped when its test ends and a client file's database when
  its file is done; the browser harness drops its own when it stops and exits with a failure where it cannot. The
  drop first ends the suite role's own sessions on the database and then drops it without forcing: forcing needs
  the right to end other roles' processes, an autovacuum worker's among them, which the suite's role need not
  hold, while the plain drop stops an autovacuum worker itself.
- **A template and a shared database outlive their binary,** since a test binary ends without dropping what its
  tests share, and so does any database of a process that was killed.
- **The sweep drops what a dead process left.** Before a server test binary makes its first database, it drops
  every database of the server's three names; before a client test process makes its first, every one of
  `bmo_web_console_`; and before the browser harness makes its own, every one of `bmo_web_browser_console_`. Each
  drops only a database whose process no longer runs on this machine and that no client's session is on, so a
  run of another checkout against the same server keeps its own, and reads no name but its own. A database it
  cannot drop is named on the error stream and left for the next run.

### The browsers' language

Every browser a client test launches lists Korean, `ko-KR`, as its language unless the test names another. The
tests read the console's words in Korean through the shared wording module, and the console follows the browser's
languages for a reader whose account names none (`docs/web.md`, 「Wording and the language pack」), while a browser
left to itself lists its own build's language, English. So the client's tests preload one module, named in
`client/bunfig.toml`, that gives every context and page opened from a launched Chromium, Firefox or WebKit the
Korean locale where the test passes none. A test about another language passes that language as its own `locale`,
which stands.

### Running the console-driven browser files

`client/tests/support/browser-console.ts` stands up the console they drive. Its scratch folder under the system's
temporary folder holds its console's process id, and a console starting takes away every other scratch folder whose
console no longer runs on the machine, or that names none and last changed past a day ago, so a console ended without
its interrupt, which alone takes its own folder and scratch database away, leaves nothing standing for long:

- **What it starts:**
  - the account service, the checkout's own server build or the binary `BMO_WEB_SERVER_BIN` names
    (「The account model on a scratch console」), on a scratch database of the test server (`BMO_TEST_POSTGRES`, or
    the machine's own socket where it names none), its account model brought into force before any other account
    is made;
  - a stand-in for bmo-secret, the store the account service's secret routes front, and one for bmo-mail, the road
    the platform's own mail goes through, which keeps every mail handed to it and reads them back at `GET /sent`;
  - a stand-in for each unit the console reads, answering what the screens ask of it, and for the tool host's
    control socket, so no unit and no outside site is asked. These run as a process of their own
    (`browser-console/stand-ins.ts`), told what the harness knows through a file in the scratch folder it reads on
    each request, and what it says goes to the harness's error stream besides its log;
  - the fixture accounts the browser files sign in with, made by the console's own `user` script: those made with
    the administrator flag are platform administrators, and the members have their console sections written as the
    플랫폼's 권한 tab writes them. The first account is the one the data move made, and the harness links the
    fixture's first sender to it the way any person's sender is linked, so a file that reads the owner's words as
    the reader's own signs in with it;
  - the console, under the base path `/console/`: its development server, or with `BMO_CONSOLE_TEST_BUILT=1` its
    production build, made into `client/apps/web/.check-build/browser` through the testbed beside the rest of the
    preparation. The app's own type settings stand in `.nuxt`, so a checkout the app was never prepared in is
    prepared first.
- **What it prints:** the console's address, once it answers, and `BMO_CONSOLE_TEST_MAIL=` with the stand-in
  bmo-mail's address, which `account-security` reads the mails from and skips without.
- **When it stops:** on an interrupt, stopping everything it started, dropping the database and removing its scratch
  directory. It watches every process it started: where one ends while it stands, it names that process and how it
  ended, stops the rest, keeps the scratch directory, whose logs the failure names, and exits with a failure. Where
  it failed to start it does the same, as where the database cannot be dropped.

The whole set runs in one command, from `client/`:

```
BMO_CONSOLE_TEST_BUILT=1 bmo-testbed run -- bun run browser
```

It stands the console, runs every file under `tests/browser/` against it, prints the seconds preparing, testing and
both took, stops everything and ends with the tests' exit code. Files named after it run alone, as in
`bun run browser tests/browser/room-write.test.ts`.

To look at the console by hand, `bun tests/support/browser-console.ts` stands it and leaves it until interrupted;
a test run beside it is given the address it printed:

```
BMO_CONSOLE_TEST_URL=<the address> BMO_CONSOLE_TEST_MAIL=<the stand-in> bmo-testbed run -- bun test tests/browser/account-security.test.ts
```

The console listens on this machine's loopback address alone, so a file is run on the machine that stands it. The
testbed's declaration names `BMO_CONSOLE_TEST_URL` among the variables only this machine reaches, so a run that sets
it is never placed on another machine, where it would skip every test.

Stand the console once and leave it while the script that looks at it is mended: run the script against the address
as often as it takes, and stop the console when the look is done. Have the script print the page's heading first, so
a wrong page shows at once.

A console left standing runs its stand-ins under `bun --watch`: saving a file of their answers changes them at the
same address, and reloading the page shows it. What the stand-ins kept of the changes made through them starts over
then. A new unit, a new fixture account and a change of the harness itself need a new start, which takes a
minute where the server's binary is kept. `--run` reads the stand-ins once.

**The development server stands in a memory scope of its own.** The browser console and the dev console start it
under `systemd-run --user --scope` with a memory ceiling, `BMO_WEB_DEV_MEMORY_MAX` where it is set and eight gigabytes
otherwise, two more of swap, so its growth is counted against its own ceiling rather than the agents' unit it was
started from. Where the user manager cannot be asked for a scope, the development server starts as it stands, and
the script says so once.

### The vendored packages as installed

Every package the console takes from a tarball under `client/vendor/` runs as that tarball holds it. Bun installs
a package's files as hard links to its shared install cache, so one file written in place inside any
`node_modules` changes the cache entry and every checkout and build tree linked to it, and a later install,
`--force` among them, links the changed entry again. The client's check therefore reads, for each such
dependency of the client and its workspace members, the tarball the manifest names and the copy installed for
it: every file the tarball holds stands installed with the same bytes. Only the tarball's files are read, since
the install writes markers of its own into the installed copy, `.bun-tag` among them, that no tarball holds. A
finding names the package and the files.

A copy found changed is repaired in the shared cache first: the cache entry is replaced by the tarball's contents,
or removed so the next install extracts it again, and every tree linked to it then has its copy of the
package removed and installs again. A change to a vendored package is made in its own repository and reaches
the console as a new tarball, never as an edit under `node_modules`.

### The account model on a scratch console

A console stood for checking, the browser harness above and the standing dev console below alike, stands on an
account service whose data move it writes itself, so no organisation read it answers is refused `not-in-force`
and no job writes the move or the logins by hand (`docs/accounts.md`, 「The data move」).

- **The server is the checkout's own.** Where `BMO_WEB_SERVER_BIN` names no binary, the script runs a copy, in its
  own folder, of a binary built from the checkout's server source, so a server change is checked on the console that
  stands on it and a later build leaves the running one alone. Built binaries are kept for every checkout under
  `${XDG_CACHE_HOME:-~/.cache}/bmo-web/servers/<key>/`, the three used last. The key is a SHA-256 of the names and
  contents of the tracked and untracked, unignored files of `server` (its two `tests` folders aside), `Cargo.toml`,
  `Cargo.lock` and `relations.toml`, and of each workspace dependency taken by a path outside the repository, with
  its repository's root `Cargo.toml`. Where no binary is kept under the key, the server crate is built through the
  testbed's Cargo verb, and the binary is kept if the key is the same after the build.
- **The console's own accounts are cleared before the first account is made.** Where the service answers that the
  move has not been written, the script first empties the console's own account table (`web_users`), because a
  database that outlives a run keeps a row there for every login an earlier run made, and the move carries one
  account. Then the script makes the console's one account with the `user` script and the administrator flag and
  runs the move, which makes that account the platform administrator and links no sender, and reads the model in force before anything else stands. A service already in force is left as it stands,
  its table with it: past the move each account keeps its own row there, for the services of the machine that check
  the same login against it (`docs/web.md`, 「Access」), and such a row is the account's to keep or lose, never a
  checking run's to clear. What a screen keeps keyed by a login (a theme, a language, a room's read marks, a push
  device, a tab's state) stands through the clear, and a later login of the same name reads it again. Every login
  the clear removed is named on the script's error stream.
- **The clear reaches the script's own scratch database alone.** The database is the one the script made or was
  handed as the one it stands its console on, and the script declares it once, where it names its database, through
  the helper that owns the repository's scratch databases. An address of a server other than this machine's own, or
  one naming no database, cannot be declared, and so is never cleared. No script that stands a console for checking
  has any other way to that table, and no code of the console's clears it, so a deployment's console holds its
  accounts whoever runs a check. The move keeps its own rule over a console holding more than one account
  (`docs/accounts.md`, 「The data move」): a move the service refuses stops the script with the service's words.
- **The declaration keeps the live console's own database out.** Standing on this machine is no warrant, since the
  machine's own server holds the live console's database beside the scratch ones. So an address naming a database
  the deployment's own web settings name cannot be declared either, whether it names that database in its path or in
  a `dbname` parameter, which a connection reads off the address where the address carries no `host` of its own.
  Those settings are the console's environment and the server's settings, both under the data root's `env/`, and the
  declaration reads them the way the repository reads them, so no database name stands written into a checking
  script. The name alone decides, since a database stood for checking is never given the name the live console
  holds. The refusal holds by itself: a database is kept
  out by its name whether or not the deployment's move has been written. Where no such setting stands to be read, no
  console is deployed on that machine and the declaration has nothing of its own to refuse. A setting that stands and
  cannot be read, or holds no database, is a deployment nobody can tell the bounds of, and nothing is declared while
  it stands.

`client/tests/harness-model.test.ts` holds that step to a fresh stand-in account service and a scratch database of
the test server: its organisation read refused `not-in-force` before, answered after, and one already in force given
no account, no clear and no move; a scratch database holding a login an earlier run left beside the console's own,
cleared to the one account the move carries; and an address that is no scratch database of this machine refused the
declaration, including the database a deployment's settings name, held for the test in a data root of its own.

### A standing dev console

`client/tests/support/dev-console.ts` stands a console a job checks its screens on by hand or with a browser, on a
database and a folder that outlive it, so its logins and what was pressed there stay between runs:

- **What it is told:** `BMO_DEV_CONSOLE_DIR`, the folder holding its keys, its logs, the service's secret store and
  the console's data; `WEB_DATABASE_URL`, the scratch database it stands its console on, made where it does not
  stand yet; `BMO_DEV_CONSOLE_PORT` and `BMO_DEV_CONSOLE_SERVER_PORT`, the loopback ports of the console and of the
  account service; and, where wanted, `BMO_DEV_CONSOLE_LOGIN`, the first account's login, `tester` where none is
  named.
  Every other variable it is started with reaches both processes as it stands: the server's settings as
  `BMO_WEB_SERVER_` variables, the chat agent's name among them, which the server does not stand without, and the
  console's base path, build folder, allowed hosts and public names as the console's own (`docs/web.md`,
  「Settings」).
- **The gate it translates through:** the gate's address and the token it is called with, and the console's own
  settings naming the translator a screen asks, are read at the moment the console stands from the deployment's
  console environment under the data root's `env/` — the file the console's own unit reads (`docs/web.md`,
  「Running as a service」) — so a store row or a document read asked of a dev console reaches the translator the live
  console reaches, and its screens ask it at all. Where the caller named a gate with a value, that gate stands over
  the file's; a caller that named one empty named nothing, since whoever means this console to reach no gate moves
  `BMO_DATA_DIR` aside rather than blanking a key. Where the machine holds no such file, or it names no gate, the
  console stands asking no translation, and the script says so once. No value of that file is printed, copied into the
  checkout, or written to a file a check writes.
- **The start guide a fixture login is held to:** a dev console that reaches the deployment's units answers the guide's
  question as the live console does, so a login the `user` script made without the administrator flag is a member
  whose own supply is required and holds none on, and every screen asked of it opens to the start guide rather than to
  its own address (`docs/web.md`, 「The start guide」). A console-driven file whose fixture is such a login is driven
  against this console with that login made with the `--administrator` flag; a wait for a row of the screen reads as
  the guide holding it long before it reads as a unit that is not reached.
- **What it starts:** the account service on the checkout's own build, migrated and brought into force as
  「The account model on a scratch console」 says, the first account's password made once into `login.password` in
  its folder, then the console's development server.
- **What it prints:** the console's address once it answers, `BMO_DEV_CONSOLE_LOGIN=` with the login, and
  `BMO_DEV_CONSOLE_PASSWORD_FILE=` with the file its password stands in.
- **When it stops:** on an interrupt or a terminate, stopping both processes and keeping the database and the
  folder. Where either process ends while it stands, it names that process and its log, stops the other and exits
  with a failure; where it failed to start it does the same.

```
cd client
BMO_DEV_CONSOLE_DIR=<folder> WEB_DATABASE_URL=<database> BMO_DEV_CONSOLE_PORT=<port> \
  BMO_DEV_CONSOLE_SERVER_PORT=<port> bun tests/support/dev-console.ts
```

A dev command a worker registration runs sets those variables and the deployment's own, and runs this command.

## The Cargo lock's freshness

The change check and a deployment's static check sweep whether `Cargo.lock` holds what the Cargo workspace's
manifests resolve to. The sweep is the declaration's `cargo-lock` step: it asks Cargo to resolve the workspace in
its `--locked` mode, where Cargo writes nothing, and fails where that resolution would rewrite the lock. Nothing
is compiled, so the step runs where the check stands and takes seconds.

The step runs plain `cargo`. The testbed's Cargo verb brings a lock's path packages to the versions their own
manifests name before each command it starts and puts the lock back as it found it once the command has ended, so
a command run through the verb resolves a lock the tree does not hold and calls it fresh. A
package taken by path is what that drift hides, since its version stands in its manifest and Cargo supplies it
without asking: a base library or a member of this workspace missing from the lock passes a command run through
the verb and fails the step.

The step declares no `when`, so every change is swept. The server and its client both take a base library by
path, and that library's manifest can gain a dependency this repository's lock never recorded with no manifest of
this repository changed.

The step leaves Cargo its network. In `--offline` mode Cargo resolves nothing beyond what the machine already
holds, so a lock with a package missing passes the sweep on a machine kept from its registry, which is the very
fault the sweep stands against.

Where the step fails, the lock wanted is the one Cargo itself writes: a command that compiles the workspace
writes it, and it is committed beside the manifests that asked for it. The hold is the same one
`bun install --frozen-lockfile` puts on `client/bun.lock` in the suite's setup and in a build, and its point is
alike: a lock kept beside its manifests is what makes a build reproducible and what makes an added dependency a
change anyone can rebuild.

## The console's production build

The change check builds the console for production, as a deployment builds it, wherever a change reaches what
decides what the build bundles: the client's manifests and lock, its patches, the vendored packages, the Nuxt
configuration and the app's modules. The typecheck and the browser files run against the dev server, which loads
a module only once a page asks for it, so a module the production build cannot bundle passes both and stops only
the deployment. The step is the testbed declaration's `console-build`, in the testbed's wide lane. It writes
Nuxt's generated project and the build's output into `client/apps/web/.check-build`, which the checkout ignores,
so a typecheck and a standing dev console in the same checkout keep their own. The app's `tsconfig.json` refers
to the project configs Nuxt generates into `client/apps/web/.nuxt`, and the build's transform reads them for every
file it compiles, so a tree holding no `.nuxt` yet, as a new worktree or bench does after its install, has the step
prepare one first with `nuxi prepare`; a tree that already holds one keeps it untouched.

## The repository-wide checks

What must hold across the whole tree is swept by the testbed's quick checks, which the repository's
declaration enables (`bmo-testbed check quick`), and by the two guard modules the repository itself runs:
`tests/literals.rs`, a module of the root harness, which reads this machine's account name, host name and the
address git commits under and refuses them, their Hangul among them, across the tree, and `repository`, a module
of the account service's test harness, which holds what only the console's files are judged by:

```
bmo-testbed cargo test -p bmo-web-server --test main repository::
```

- **Dependencies.** The `dependencies` quick check reads every manifest in the tree and admits only registry
  crates and packages, entries inside the repository, and the base libraries the declaration names: the base
  libraries `bmo-chat`, `bmo-chat-client`, `bmo-secret-shapes`, `bmo-text` and `bmo-ui`, the sign-in base
  `sumida`, and the published clients of the units the parts reach (`docs/api.md`, 「Calls agency makes」;
  `docs/boundary.md`). Another unit is reached over HTTP alone.
- **Language.** The `language` quick check reads every code file: none holds more lines with a letter that is
  not English than the ledger `korean-ledger.json` allows it, and a file the ledger does not name is allowed
  none. The Korean and other non-Latin words a person reads stand in the language packs (`server/lang/`,
  `client/apps/web/i18n/`), and a test's recorded input in its fixtures; the ledger holds the few lines that
  are the letters of a check reading them or a test's made-up input, which are written as themselves.
- **Layout.** The `layout` quick check holds the README's folder table to the tree's top-level folders, no
  folder of the top two levels named for a language outside its own project, and every folder holding a
  manifest a member of its workspace or a project of its own. `tests/layout.rs` refuses a directory named
  after its parent and any build tool's manifest but Cargo's at the root.
- **Assertions and test places.** `repository` reads the console's files — its code and its tests, the
  third-party packs under `client/vendor/` passed over — and refuses any that asserts a value through
  `unknown` into another type (`as unknown as`): a value takes its type from a type guard, a narrowing
  function, a generic parameter, an annotation or `satisfies`; where a library's typing leaves no other way,
  from a single `as` with a line saying why. It also refuses a test standing inside a `src/` folder or
  anywhere but a `tests/` folder, in any part of the tree: no Rust test module in a crate's source, and no
  `.test.` or `.spec.` file beside the code it tests.
- **Personal data.** The `personal-data` quick check reads every file git tracks or would track for the forms
  the testbed's policy names — a mail address outside the reserved example domains, a person's home path, a
  telephone number, a token, a private key's block, a private network address — and names the file, the line
  and the kind, never the value. A neutral form is not a finding: a mailbox at `example.com`, `example.net` or
  `example.org`, a home path naming `user` or an agent such as `agent-a`, a loopback address. A file under
  `fixtures/` or `node_modules/` is recorded input and is never read. No list of addresses, paths or values is
  kept in the repository (`docs/PERSONAL-DATA.md`).
- **Names.** `tests/literals.rs` holds the machine's own names out of the tree, and the list of agent, person
  and machine names no tracked file may hold is read from outside every repository, from the file the variable
  `BMO_NAMES_LIST` names: a TOML file with `words` (matched as whole words, ignoring case), `exact_words`
  (whole words, case kept), `anywhere` (matched anywhere, as a Korean name takes its particles with no space)
  and `allowed` (terms of others that hold a name, such as a dependency's address, set aside first). Where the
  variable names no file, the names are not checked and the run says so.

What a name is replaced by: an agent by its registration, which the deployment's settings carry (the chat agent's
name and label among them); a person by their role; a test's people and agents by neutral names such as `agent-a`.
The console's own name is the pack's, filled with the chat agent's label.
