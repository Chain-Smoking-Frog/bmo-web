//! The account model's routes: its standing, checks, relations, attachments, units, the delegation chain and permanent delete.

use super::*;

pub(super) fn add(document: &mut Document) {
  add!(
    document,
    "GET",
    "/accounts/model",
    "modelState",
    "Account model",
    "Where the account model stands, and why it is not in force where it is not.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<ModelState>(&mut document.generator))],
    codes: vec!["database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/accounts/move",
    "moveAccounts",
    "Account model",
    "Writes the account model once, in one transaction; a second call writes nothing.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<MoveAsk>())),
    answers: vec![(200, json_answer::<Moved>(&mut document.generator))],
    codes: vec!["bad-request", "conflict", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/checks/unit",
    "checkUnit",
    "Checks",
    "Whether a user heads an organisation unit, through a head grant on it or on a unit above it.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<UnitCheckAsk>())),
    answers: vec![(200, json_answer::<CheckAnswer>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/relations/check",
    "checkRelation",
    "Relations",
    "Whether a subject holds a relation on an object: owning is also editing and viewing, editing is also viewing, a grant to a unit reaches the people of the units below it, and admin on platform:root is the platform administrator's standing.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<Relation>())),
    answers: vec![(200, json_answer::<RelationAnswer>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/relations/checks",
    "checkRelations",
    "Relations",
    "Whether each of several relations holds, answered in the order they were asked.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<RelationChecks>())),
    answers: vec![(200, json_answer::<RelationAnswers>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/relations/subjects",
    "relationSubjects",
    "Relations",
    "The subjects holding a relation on an object, exactly those the check answers yes for: each as it is written (user:<id>, unit:<id>, service:<namespace>, an object's name, link:<hash>, user:*, public:anyone and system:root), including what is given to every object of the kind, a unit standing for its people and the units below it, owning and administering counted as editing and viewing, and the platform administrators and the heads above the owner as administering; on platform:root, every platform administrator.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<RelationSubjectsAsk>())),
    answers: vec![(200, json_answer::<RelationSubjects>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/relations/objects",
    "relationObjects",
    "Relations",
    "The objects of one kind a subject holds a relation on, exactly those the check answers yes for: every object of the kind where the subject is a platform administrator asked for administering, editing or viewing, and otherwise each object by its full name, through the subject's own relations, those of the units it stands in or under, and the heads above an owner as administering.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<RelationObjectsAsk>())),
    answers: vec![(200, json_answer::<RelationObjects>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/relations",
    "writeRelation",
    "Relations",
    "Writes one relation on another unit's object, ending at `expiresAt` where one is given; writing it again changes nothing. An object standing for every object of a kind, user:* and public:anyone are refused: a declaration gives them. Where the call carries a Caller-Key, the object must be the key's own service's.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<Relation>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "forbidden", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/relations",
    "removeRelation",
    "Relations",
    "Removes one relation on another unit's object; removing one that does not stand changes nothing.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<Relation>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/callers/check",
    "checkCaller",
    "Relations",
    "Whether the unit a Caller-Key names holds a relation on an object, as service:<namespace>; with `for`, a person user:<id>, whether it also acts for the people of the object's service and that person holds the relation. A key the service does not know answers no caller and no hold.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<CallerCheck>())),
    answers: vec![(200, json_answer::<CallerAnswer>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/relations/designed",
    "putDesignedRelations",
    "Relations",
    "Replaces the whole list of relations the service a Caller-Key names declares: its lines on its own objects, among them openings to request, and its requests on others'. A tuple given by `designed` stands while a naming line or an open, allowed request grounds it. The call must carry the key.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<DesignedRelations>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/relations/designed",
    "designedRelations",
    "Relations",
    "Every relation each service declares, services in name order, each with the why it gave, whether it acts in a person's name, and for a request whether it is open and where it stands.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<DesignedList>(&mut document.generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/relations/designed/decisions",
    "decideRequest",
    "Relations",
    "A platform administrator, named in Owner-Key by the console, allows a service's request or takes it back.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<RequestDecision>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/attachments",
    "attachments",
    "Attachments",
    "Every attached service, in name order.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<AttachmentList>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/attachments",
    "putAttachment",
    "Attachments",
    "States the attachment of the service a Caller-Key names whole, replacing what it stated before. The address is an absolute http or https one with no user information, query or fragment, http only on this machine or a private network.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<AttachmentWrite>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/attachments",
    "withdrawAttachment",
    "Attachments",
    "Withdraws the attachment of the service a Caller-Key names.",
    params: vec![],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/attachments/{namespace}",
    "removeAttachment",
    "Attachments",
    "Withdraws a service's attachment on the server's token, for its removal; a call under a key withdraws its own only.",
    params: vec![string_path("namespace")],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/owners",
    "ownersAfter",
    "Attachments",
    "The owner records changed after a revision, in revision order, at most 200; with none the answer is held until one is stated or a minute passes.",
    params: vec![parameter("after", "integer", false)],
    body: None,
    answers: vec![(200, json_answer::<OwnerList>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/owners/{owner}",
    "owner",
    "Attachments",
    "One owner record with what the account may do with it.",
    params: vec![string_path("owner"), parameter("account", "integer", true)],
    body: None,
    answers: vec![(200, json_answer::<OwnerRead>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/owners/{owner}",
    "putOwner",
    "Attachments",
    "States an owner record of the caller's namespace whole; the same content again raises no revision, and a deleted label is refused.",
    params: vec![string_path("owner")],
    body: Some(json!(document.generator.subschema_for::<OwnerWrite>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "owner-deleted", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/owners/{owner}",
    "removeOwner",
    "Attachments",
    "Marks an owner record of the caller's namespace deleted.",
    params: vec![string_path("owner")],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/checks/org-memory",
    "checkOrgMemory",
    "Checks",
    "Whether a user writes an organisation unit's org memory, heading it or a unit above it, a platform administrator every unit of his own company, or holding the unit's grant.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<UnitCheckAsk>())),
    answers: vec![(200, json_answer::<CheckAnswer>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/checks/entry",
    "checkEntry",
    "Checks",
    "Whether a user may let another into a room or take them out: a leader of the room, a head of a leader's unit or a head of a unit leading it, or for letting in any member of it, within the room's company; a room no account and no unit leads is nobody's to act in by standing alone.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<EntryCheckAsk>())),
    answers: vec![(200, json_answer::<CheckAnswer>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "upstream-failed", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/unit",
    "userUnit",
    "Organisation units",
    "The unit a user stands in, its company, and the units from the company down to it.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<UserUnit>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units",
    "units",
    "Organisation units",
    "Every unit, or the units of one kind, companies first and each unit after its parent, for the administrator alone.",
    params: vec![parameter("kind", "string", false), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Units>(&mut document.generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/units",
    "makeUnit",
    "Organisation units",
    "A unit made under a parent, or a new company where none is named: by the administrator, or under a parent by a head whose unit on the parent's path the head above opened to tree editing.",
    params: vec![owner_key()],
    body: Some(json!(document.generator.subschema_for::<NewUnit>())),
    answers: vec![(201, json_answer::<UnitView>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "other-company", "cycle", "short-name-taken", "no-such-kind", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/{unit}/picture",
    "unitPicture",
    "Organisation units",
    "The bytes of a unit's own picture with their type; 404 where the unit keeps none.",
    params: vec![
      integer_path("unit"),
      described_parameter("v", "integer", false, "The moment the picture was set, as its address names it; the route does not read it."),
    ],
    body: None,
    answers: vec![(200, picture_answer())],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/units/{unit}/picture",
    "setUnitPicture",
    "Organisation units",
    "Sets a unit's own picture from the body's bytes, a PNG, JPEG, WebP or GIF of at most 10 MB, by whoever changes the unit's name.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(picture()),
    media: PICTURE,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "not-a-picture", "picture-too-large", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/units/{unit}/picture",
    "deleteUnitPicture",
    "Organisation units",
    "Takes a unit's own picture away, by whoever changes the unit's name.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PATCH",
    "/units/{unit}",
    "changeUnit",
    "Organisation units",
    "A unit renamed, moved under another parent of its company, or given its kind, short name and the unit it reports to: by the administrator, or by a head of an open unit strictly above it, a move keeping the unit and its new parent under that one open unit.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<UnitChange>())),
    answers: vec![(200, json_answer::<UnitView>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "other-company", "cycle", "short-name-taken", "no-such-kind", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/tree",
    "unitTree",
    "Organisation units",
    "The units of a company the reader reaches as a head, the administrator every one, each after its parent: each with whether it is open to tree editing, whether the reader may open or close it, add under it or move a unit into it, and rename, change, move or delete it.",
    params: vec![parameter("company", "integer", true), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitTree>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/units/{unit}/tree-edit",
    "setTreeEdit",
    "Organisation units",
    "A unit opened to tree editing by its own heads, or closed: by a head of its parent or the platform administrator, a company by the administrator alone.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<TreeEditAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/users/{user}/leave",
    "markLeft",
    "Organisation units",
    "An account marked left and its sign-in disabled, by the administrator or a head of the user's unit.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/units/{unit}/heads/{user}",
    "grantHead",
    "Organisation units",
    "A user granted head of a unit, by the administrator.",
    params: vec![integer_path("unit"), string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/units/{unit}/heads/{user}",
    "revokeHead",
    "Organisation units",
    "A user's head grant on a unit taken away, by the administrator.",
    params: vec![integer_path("unit"), string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/unit",
    "placeUser",
    "Organisation units",
    "A user placed in a unit, by the administrator.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<UnitPlacement>())),
    answers: vec![(200, json_answer::<UserUnit>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/units/{unit}/members",
    "movePeople",
    "Organisation units",
    "Several people moved into a unit in one act, each its head or a member and with the role named, by the administrator.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<PeopleMove>())),
    answers: vec![(200, json_answer::<UnitView>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "left", "moved", "no-such-role", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/{unit}",
    "unit",
    "Organisation units",
    "One organisation unit: its parent, company and path, the units directly under it, its heads and its members, its kind, short name and the unit it reports to, the roles its people carry, the people holding a post in it and the acting appointment running.",
    params: vec![integer_path("unit")],
    body: None,
    answers: vec![(200, json_answer::<UnitView>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/{unit}/line",
    "unitLine",
    "Organisation units",
    "A unit's line, the unit first and its company last, following the unit it reports to where set and its parent otherwise, each step with its heads and the people holding each role there, for anyone of the unit's company and a head of the unit.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitLine>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/{unit}/subtree",
    "unitSubtree",
    "Organisation units",
    "A unit and every unit below it in tree order, each with its heads, the acting one marked, its members with their roles and the people holding a post in it, for a head of the unit or of a unit above and the platform administrator in his own company.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitSubtree>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/{unit}/memory-writers",
    "memoryWriters",
    "Organisation units",
    "The people granted a unit's org memory write, by name then id, each with who gave it, for a head of the unit or of a unit above and the platform administrator in his own company.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<MemoryWriters>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/units/{unit}/memory-writers/{user}",
    "grantMemoryWrite",
    "Organisation units",
    "A person of the unit's company granted its org memory write, by a head of the unit or of a unit above or the platform administrator in his own company.",
    params: vec![integer_path("unit"), string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "other-company", "left", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/units/{unit}/memory-writers/{user}",
    "takeMemoryWrite",
    "Organisation units",
    "A person's grant of a unit's org memory write taken away, by the same callers; none standing changes nothing.",
    params: vec![integer_path("unit"), string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/org-memory/units",
    "orgMemoryUnits",
    "Organisation units",
    "The units whose org memory the login writes, companies first and each unit after its parent, each with whether the login heads it.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<OrgMemoryUnits>(&mut document.generator))],
    codes: vec!["forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/{unit}/line/{role}",
    "roleStand",
    "Organisation units",
    "Who stands for one role for a unit: the holders nearest on its line, else the holders of the next lower role, marked acting with the reason.",
    params: vec![integer_path("unit"), string_path("role"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<RoleStand>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/units/{unit}/acting",
    "appoint",
    "Organisation units",
    "A person named to act for a unit's head until a moment still to come, by a head of a unit above or the platform administrator in his own company; a company's own unit by a platform administrator in his own company or heading it.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<AppointmentAsk>())),
    answers: vec![(200, json_answer::<Appointment>(&mut document.generator))],
    codes: vec!["bad-request", "bad-period", "unauthorized", "forbidden", "not-found", "other-company", "left", "already-head", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/units/{unit}/acting",
    "endAppointment",
    "Organisation units",
    "The acting appointment running on a unit ended, by a head of a unit above or the platform administrator in his own company.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/units/{unit}/posts/{user}",
    "givePost",
    "Organisation units",
    "A post given to a person in a unit of their company other than their home unit, with a role or none and the unit's head or not, by a head of the unit or of one above or the platform administrator in his own company.",
    params: vec![integer_path("unit"), string_path("user"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<PostAsk>())),
    answers: vec![(200, json_answer::<Post>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "home-unit", "other-company", "left", "no-such-role", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/units/{unit}/posts/{user}",
    "takePost",
    "Organisation units",
    "A post and the head grant it carried taken away, by a head of the unit or of one above or the platform administrator in his own company.",
    params: vec![integer_path("unit"), string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/posts",
    "userPosts",
    "Organisation units",
    "A person's posts, each with its unit, path and role, whether it carries the unit's head, and when and by whom it was given, for anyone of the person's company and a head of their home unit.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Posts>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/companies/{company}/roles",
    "companyRoles",
    "Organisation units",
    "A company's roles, lowest first, for anyone of the company and a head of its own unit.",
    params: vec![integer_path("company"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<CompanyRoles>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/companies/{company}/roles",
    "setCompanyRoles",
    "Organisation units",
    "A company's roles written whole, lowest first, by a head of the company's own unit or the platform administrator in his own company.",
    params: vec![integer_path("company"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<CompanyRolesAsk>())),
    answers: vec![(200, json_answer::<CompanyRoles>(&mut document.generator))],
    codes: vec!["bad-request", "bad-catalogue", "unauthorized", "forbidden", "not-found", "role-held", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/companies/{company}/unit-kinds",
    "unitKinds",
    "Organisation units",
    "A company's unit kinds, in its order, for anyone of the company and a head of its own unit.",
    params: vec![integer_path("company"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitKinds>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/companies/{company}/unit-kinds",
    "setUnitKinds",
    "Organisation units",
    "A company's unit kinds written whole, by a head of the company's own unit or the platform administrator in his own company.",
    params: vec![integer_path("company"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<UnitKindsAsk>())),
    answers: vec![(200, json_answer::<UnitKinds>(&mut document.generator))],
    codes: vec!["bad-request", "bad-catalogue", "unauthorized", "forbidden", "not-found", "kind-held", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/chain/kinds",
    "chainKinds",
    "The delegation chain",
    "Every setting kind declared on the delegation chain, by key.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<ChainKinds>(&mut document.generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/chain/kinds/{key}",
    "chainKind",
    "The delegation chain",
    "One setting kind as its unit declared it.",
    params: vec![string_path("key")],
    body: None,
    answers: vec![(200, json_answer::<ChainKind>(&mut document.generator))],
    codes: vec!["no-such-kind", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/chain/kinds/{key}",
    "declareChainKind",
    "The delegation chain",
    "Declares a setting kind, or declares it again by the unit that declared it; a shape or mode changed while an entry stands is refused.",
    params: vec![string_path("key")],
    body: Some(json!(document.generator.subschema_for::<ChainKind>())),
    answers: vec![(200, json_answer::<ChainKind>(&mut document.generator))],
    codes: vec!["bad-request", "bad-kind", "kind-declared-elsewhere", "kind-in-use", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/chain/kinds/{key}",
    "withdrawChainKind",
    "The delegation chain",
    "A setting kind taken away by the unit that declared it, named in Declared-By, with every link's entry and rule of it.",
    params: vec![string_path("key"), declared_by()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "no-such-kind", "kind-declared-elsewhere", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/chain/kinds/{key}/resolve",
    "resolveChain",
    "The delegation chain",
    "A setting resolved for a person or a unit: its value, the link and rule it came from, every link's word top first, the lock that cut the chain, and whether a link asked after may change it.",
    params: vec![string_path("key"), parameter("person", "string", false), parameter("unit", "integer", false), parameter("link", "string", false)],
    body: None,
    answers: vec![(200, json_answer::<ChainResolution>(&mut document.generator))],
    codes: vec!["bad-request", "bad-link", "not-found", "no-such-kind", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/chain/kinds/{key}/links/{link}",
    "chainEntry",
    "The delegation chain",
    "A link's entry of a kind, with the lock above it and whether the caller may change it now; for its writers and the person at their own link.",
    params: vec![string_path("key"), string_path("link"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ChainEntry>(&mut document.generator))],
    codes: vec!["bad-request", "bad-link", "forbidden", "not-found", "no-such-kind", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/chain/kinds/{key}/links/{link}/value",
    "setChainValue",
    "The delegation chain",
    "A link's value written, null to follow above; a json kind's is its consumer's alone, written by the unit that declared it naming itself in Declared-By.",
    params: vec![string_path("key"), string_path("link"), owner_key(), declared_by()],
    body: Some(json!(document.generator.subschema_for::<ChainValueAsk>())),
    answers: vec![(200, json_answer::<ChainEntry>(&mut document.generator))],
    codes: vec!["bad-request", "bad-link", "forbidden", "not-found", "no-such-kind", "locked", "unauthorized", "not-in-force", "database", "failed", "bad-value", "consumer-written"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/chain/kinds/{key}/links/{link}/delegation",
    "setChainDelegation",
    "The delegation chain",
    "A link's delegation written: allow, lock or inherit.",
    params: vec![string_path("key"), string_path("link"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<ChainDelegationAsk>())),
    answers: vec![(200, json_answer::<ChainEntry>(&mut document.generator))],
    codes: vec!["bad-request", "bad-link", "forbidden", "not-found", "no-such-kind", "locked", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/chain/kinds/{key}/links/{link}/rules",
    "setChainRules",
    "The delegation chain",
    "A link's rules written whole, each naming a person, a group or a unit under the link.",
    params: vec![string_path("key"), string_path("link"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<ChainRulesAsk>())),
    answers: vec![(200, json_answer::<ChainEntry>(&mut document.generator))],
    codes: vec!["bad-request", "bad-link", "forbidden", "not-found", "no-such-kind", "locked", "unauthorized", "not-in-force", "database", "failed", "bad-rule"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/chain/kinds/{key}/links/{link}",
    "clearChainEntry",
    "The delegation chain",
    "A link's entry taken away whole, the link following above.",
    params: vec![string_path("key"), string_path("link"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "bad-link", "forbidden", "not-found", "no-such-kind", "locked", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/chain/groups",
    "chainGroups",
    "The delegation chain",
    "The named groups of people a unit keeps; for anyone of its company and a head of the unit.",
    params: vec![parameter("unit", "integer", true), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ChainGroups>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/chain/groups",
    "makeChainGroup",
    "The delegation chain",
    "A named group of people made in a unit, by a head of the unit.",
    params: vec![owner_key()],
    body: Some(json!(document.generator.subschema_for::<ChainGroupAsk>())),
    answers: vec![(201, json_answer::<ChainGroup>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "group-exists", "other-company", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/chain/groups/{group}",
    "chainGroup",
    "The delegation chain",
    "One group, for its readers.",
    params: vec![integer_path("group"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ChainGroup>(&mut document.generator))],
    codes: vec!["forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/chain/groups/{group}",
    "changeChainGroup",
    "The delegation chain",
    "A group's name and members written whole, by its keepers.",
    params: vec![integer_path("group"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<ChainGroupAsk>())),
    answers: vec![(200, json_answer::<ChainGroup>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "group-exists", "other-company", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/chain/groups/{group}",
    "removeChainGroup",
    "The delegation chain",
    "A group removed by its keepers; refused while a rule names it.",
    params: vec![integer_path("group"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["forbidden", "not-found", "group-in-use", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/removal",
    "accountRemoval",
    "Permanent delete",
    "What deleting an account for good would take now, changing nothing: who it is, whether it has left, the refusal that would stop it or none, and the count of each kind of row; for a platform administrator.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<AccountRemoval>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/users/{user}",
    "removeAccount",
    "Permanent delete",
    "An account marked left deleted for good with every row of it and its secret space, the units' results kept in the removal record; for a platform administrator.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<RemovalAsk>())),
    answers: vec![(200, json_answer::<Removed>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "own-account", "last-administrator", "not-left", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/{unit}/removal",
    "unitRemoval",
    "Permanent delete",
    "What deleting a unit and every unit under it for good would take now, changing nothing: the subtree the deepest first, the people standing in it, the refusal that would stop it or none, and the count of each kind of row; for a platform administrator, or a head of an open unit strictly above it.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitRemoval>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/units/{unit}",
    "removeUnit",
    "Permanent delete",
    "A unit and every unit under it deleted for good with every row of them and their secret spaces, the units' results kept in the removal record; for a platform administrator, or a head of an open unit strictly above it where nobody stands in the subtree.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<RemovalAsk>())),
    answers: vec![(200, json_answer::<Removed>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "unit-holds-administrator", "unit-holds-people", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/removals",
    "removals",
    "Permanent delete",
    "Every removal record, the newest first, at most 200; for a platform administrator.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Removals>(&mut document.generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
}
