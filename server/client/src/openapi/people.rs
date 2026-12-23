//! The routes about people: users and senders, the roster, BMO profiles, messenger accounts, phone keys, rooms and watching.

use super::*;

pub(super) fn add(document: &mut Document) {
  add!(
    document,
    "GET",
    "/watching",
    "watching",
    "Watching",
    "The rooms the console has open now, which the receiver reads as it starts.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<Watching>(&mut document.generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/watching",
    "putWatching",
    "Watching",
    "Reports the rooms the console has open now.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<WatchingAsk>())),
    answers: vec![(200, json_answer::<Watching>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/room-moves",
    "moveRoom",
    "Rooms",
    "How far each user has read a room given another number, made how far they have read the new one; called again it changes nothing.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<RoomMove>())),
    answers: vec![(200, json_answer::<RoomMoved>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/senders/{sender}/user",
    "senderUser",
    "Users and senders",
    "The user a sender is linked to.",
    params: vec![integer_path("sender")],
    body: None,
    answers: vec![(200, json_answer::<SenderUser>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/senders/users",
    "senderLinks",
    "Users and senders",
    "The senders asked after that are linked to a user, each with the user and whether they may sign in.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<SendersAsk>())),
    answers: vec![(200, json_answer::<SenderLinks>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/users/senders",
    "usersSenders",
    "Users and senders",
    "The users asked after, each with the sender ids linked to them.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<UsersAsk>())),
    answers: vec![(200, json_answer::<UsersSenders>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users",
    "users",
    "Users and senders",
    "Every user with their name and whether they are the platform administrator, for the administrator alone.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UserList>(&mut document.generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/search",
    "searchPeople",
    "Users and senders",
    "The people of the reader's company, and of every further company that made the platform administrator a head of its own unit, whose name, organisation, job title or permitted contact details hold the words; with `room`, the people the reader may let into that room.",
    params: vec![
      parameter("q", "string", true),
      parameter("limit", "integer", false),
      described_parameter("room", "integer", false, ROOM_PARAMETER),
      owner_key()
    ],
    body: None,
    answers: vec![(200, json_answer::<People>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/members",
    "members",
    "Users and senders",
    "Every member of the reader's company but those marked left, each by their account key and name alone, in the directory's order; with `room`, the people the reader may let into that room.",
    params: vec![
      described_parameter("room", "integer", false, ROOM_PARAMETER),
      owner_key()
    ],
    body: None,
    answers: vec![(200, json_answer::<Members>(&mut document.generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/person",
    "person",
    "Users and senders",
    "One person of the reader's directory: their own company, and for the platform administrator every further company that made him a head of its own unit. With their posts, their profile message and the contact details only an administrator or the person themselves may see.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<PersonDetail>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/people/companies",
    "rosterCompanies",
    "People roster",
    "The companies the reader looks through, each by its id and name, in name order: every company for the platform administrator, the companies whose own unit the reader is granted head of for anyone else, and none for a reader who is neither.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<RosterCompanies>(&mut document.generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/people",
    "roster",
    "People roster",
    "One page of the people the reader looks through, in the order of their names, case set aside, then their user ids, each with their title, rank, role and duty and, for the administrator alone, their email, with how many match the whole ask and the place the next page starts; 50 where no limit is named and never more than 100. A unit or a kind counts the people holding a post in a unit it names, marked with the post.",
    params: vec![
      parameter("q", "string", false),
      parameter("company", "integer", false),
      parameter("unit", "integer", false),
      parameter("kind", "string", false),
      json!({
        "name": "role",
        "in": "query",
        "required": false,
        "schema": { "type": "string", "enum": ["head", "member"] },
      }),
      json!({
        "name": "state",
        "in": "query",
        "required": false,
        "schema": { "type": "string", "enum": ["active", "pending", "left"] },
      }),
      parameter("after", "string", false),
      parameter("limit", "integer", false),
      owner_key(),
    ],
    body: None,
    answers: vec![(200, json_answer::<RosterPage>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/people/{user}",
    "rosterPerson",
    "People roster",
    "One person the reader looks through, as a page answers them, with their landline and mobile for the administrator alone, their unit's path, the units they are granted head of and act for, their posts, their history, their departure and their machine's standing.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<RosterDetail>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}",
    "user",
    "Users and senders",
    "One user: their name, whether they are the platform administrator, and the senders linked to them.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<UserView>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/senders",
    "userSenders",
    "Users and senders",
    "The sender numbers linked to a user.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<Senders>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/senders/{sender}",
    "linkSender",
    "Users and senders",
    "A sender linked to a user where it is linked to none, by a platform administrator: the user `Owner-Key` names, as sumida stands them.",
    params: vec![string_path("user"), integer_path("sender"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "sender-linked", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/users/{user}/password",
    "changePassword",
    "Users and senders",
    "Changes a user's password on the strength of their current one and ends every other session of the account; with `Session-Id` naming the caller's own, a fresh session for it is set on the answer.",
    params: vec![string_path("user"), session_id(false), real_ip(), user_agent()],
    body: Some(json!(document.generator.subschema_for::<PasswordAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "wrong-password", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/users/{user}/name",
    "renameUser",
    "Users and senders",
    "Gives a user another name.",
    params: vec![string_path("user")],
    body: Some(json!(document.generator.subschema_for::<NameAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "name-taken", "conflict", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/profile",
    "userProfile",
    "Users and senders",
    "A user's job title, contact details and profile message, read by the account's holder or an administrator.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UserProfile>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/users/{user}/profile",
    "setUserProfile",
    "Users and senders",
    "Writes a user's job title and contact details whole, and their rank, duty and profile message where named, by the account's holder or an administrator.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<ProfileAsk>())),
    answers: vec![(200, json_answer::<UserProfile>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/companies/{company}/agent",
    "companyAgent",
    "BMO profiles",
    "A company's default for its people's BMOs: its name, call names and whether it keeps a picture; for a platform administrator and anyone of the company.",
    params: vec![integer_path("company"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<CompanyAgent>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/companies/{company}/agent",
    "setCompanyAgent",
    "BMO profiles",
    "Replaces a company's default name and call names, by the company's heads; answers the default as it stands.",
    params: vec![integer_path("company"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<CompanyAgentAsk>())),
    answers: vec![(200, json_answer::<CompanyAgent>(&mut document.generator))],
    codes: vec!["bad-request", "bad-agent-profile", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/platform/agent",
    "platformAgent",
    "BMO profiles",
    "The platform's own default for every company's people's BMOs, which a company setting none follows: its name and call names; for any caller.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<CompanyAgent>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/platform/agent",
    "setPlatformAgent",
    "BMO profiles",
    "Replaces the platform's own default name and call names, by the platform administrator; answers the default as it stands.",
    params: vec![owner_key()],
    body: Some(json!(document.generator.subschema_for::<CompanyAgentAsk>())),
    answers: vec![(200, json_answer::<CompanyAgent>(&mut document.generator))],
    codes: vec!["bad-request", "bad-agent-profile", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/lent-pictures",
    "lentPictures",
    "BMO profiles",
    "The companies whose picture, once lent their people's BMOs, is still kept for the console to tell from one set on a BMO itself, for a unit's own call alone.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<LentPictures>(&mut document.generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/lent-pictures/{company}",
    "lentPicture",
    "BMO profiles",
    "The bytes of the picture a company once lent its people's BMOs, with their type, for a unit's own call alone; 404 where none is kept.",
    params: vec![integer_path("company"), owner_key()],
    body: None,
    answers: vec![(200, picture_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/lent-pictures/{company}",
    "deleteLentPicture",
    "BMO profiles",
    "Takes away the picture a company once lent, once the console has told it from the pictures set on BMOs, for a unit's own call alone.",
    params: vec![integer_path("company"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/picture",
    "userPicture",
    "Users and senders",
    "The bytes of the picture a person registered as their own face, with their type, for the person, a platform administrator and a unit's own call; 404 where they keep none.",
    params: vec![
      string_path("user"),
      described_parameter("v", "integer", false, "The moment the picture was set, as a caller's address names it; the route does not read it."),
      owner_key(),
    ],
    body: None,
    answers: vec![(200, picture_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/picture",
    "setUserPicture",
    "Users and senders",
    "Registers a person's picture from the body's bytes, a PNG, JPEG, WebP or GIF of at most 10 MB, by the person themselves or a platform administrator.",
    params: vec![string_path("user"), owner_key()],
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
    "/users/{user}/picture",
    "deleteUserPicture",
    "Users and senders",
    "Takes a person's registered picture away, by the person themselves or a platform administrator.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/user-pictures",
    "userPictures",
    "Users and senders",
    "Every person who keeps a registered picture, with the moment it was set, for a platform administrator and a unit's own call.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UserPictures>(&mut document.generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/messengers",
    "userMessengers",
    "Messenger accounts",
    "Every chat service the receiver lists, with whether the person's organisation lets them use it and the messenger account they set there; for the user themselves, and for the platform administrator within the companies he reaches.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Messengers>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/messengers/{service}",
    "setUserMessenger",
    "Messenger accounts",
    "Sets the messenger account a person uses on a chat service their organisation lets them use: their own login, or the one signed in on their node.",
    params: vec![string_path("user"), string_path("service"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<MessengerAccount>())),
    answers: vec![(200, json_answer::<MessengerSet>(&mut document.generator))],
    codes: vec!["bad-request", "unknown-service", "unauthorized", "forbidden", "not-offered", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/users/{user}/messengers/{service}",
    "deleteUserMessenger",
    "Messenger accounts",
    "Takes a person's messenger account on a chat service away.",
    params: vec![string_path("user"), string_path("service"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unknown-service", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/node-services",
    "nodeServices",
    "Messenger accounts",
    "Every node service a unit declared: a service read on a person's own node that is no chat service, by key.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<NodeServices>(&mut document.generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/node-services/{key}",
    "declareNodeService",
    "Messenger accounts",
    "Declares a node service, or declares it again, by any unit reading it: its key, the name it is shown by and the probe a node is asked with; a person then chooses among their own nodes the one it reads on.",
    params: vec![string_path("key")],
    body: Some(json!(document.generator.subschema_for::<NodeService>())),
    answers: vec![(200, json_answer::<NodeService>(&mut document.generator))],
    codes: vec!["bad-request", "bad-node-service", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/agent",
    "userAgent",
    "BMO profiles",
    "The BMO profile standing for a user, each part with where it came from, whether they may personalise it, and their own parts as kept; for the user themselves and a head of the user's unit.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<AgentProfile>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/agent",
    "setUserAgent",
    "BMO profiles",
    "Replaces a person's own name, call names and persona for their BMO, by whoever may personalise it: the user themselves where the permission allows, or a platform administrator whatever it says, the parts then taking effect only where the person's own permission allows; answers the profile as it stands.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<OwnAgentAsk>())),
    answers: vec![(200, json_answer::<AgentProfile>(&mut document.generator))],
    codes: vec!["bad-request", "bad-agent-profile", "unauthorized", "forbidden", "personalize-withheld", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/agent/picture",
    "userAgentPicture",
    "BMO profiles",
    "The bytes of the picture standing for a user's BMO, their own, with their type; 404 where none stands.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, picture_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/agent/picture",
    "setUserAgentPicture",
    "BMO profiles",
    "Sets a person's own picture for their BMO from the body's bytes, a PNG, JPEG, WebP or GIF of at most 10 MB, by whoever may personalise that BMO: the user themselves where the permission allows, or a platform administrator.",
    params: vec![string_path("user"), owner_key()],
    body: Some(picture()),
    media: PICTURE,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "not-a-picture", "picture-too-large", "unauthorized", "forbidden", "personalize-withheld", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/users/{user}/agent/picture",
    "deleteUserAgentPicture",
    "BMO profiles",
    "Takes a person's own picture for their BMO away, by whoever may personalise that BMO: the user themselves where the permission allows, or a platform administrator.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "personalize-withheld", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/{unit}/agent-permissions",
    "agentPermissions",
    "BMO profiles",
    "The permission to personalise one's BMO across a unit: the unit and every unit below it, each after its parent, and every person standing in one of them, each with its setting and what it resolves to; for a head of the unit and a platform administrator.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<AgentPermissions>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/units/{unit}/agent-permission",
    "setUnitAgentPermission",
    "BMO profiles",
    "Sets the permission to personalise one's BMO on a unit, inherit removing it; for a head of the unit and a platform administrator.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<AgentPermissionAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/agent-permission",
    "setUserAgentPermission",
    "BMO profiles",
    "Sets the permission to personalise one's BMO on a person, inherit removing it; for a head of the person's unit and a platform administrator.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<AgentPermissionAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/sections",
    "userSections",
    "Users and senders",
    "One user's console sections, each with whether they may read and write it: their own or an administrator's.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Sections>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/sections",
    "setUserSections",
    "Users and senders",
    "One user's console sections written whole, by an administrator: every write is also a read.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<Sections>())),
    answers: vec![(200, json_answer::<Sections>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/phones",
    "makePhoneKey",
    "Phone keys",
    "Makes a new key for a user's phone, handed out once, with the hash it is kept by.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<PhoneAsk>())),
    answers: vec![(200, json_answer::<PhoneMade>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/phones/adopt",
    "adoptPhone",
    "Phone keys",
    "Carries a token issued before the model onto a key of the same text.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<PhoneAdoptAsk>())),
    answers: vec![(200, json_answer::<PhoneAdopted>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/phones/who",
    "phoneHolder",
    "Phone keys",
    "Whose a phone's key is, where it is a live key of a user who may sign in.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<PhoneWhoAsk>())),
    answers: vec![(200, json_answer::<PhoneHolder>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/phones/{hash}",
    "deletePhoneKey",
    "Phone keys",
    "Takes a phone's key away by its hash.",
    params: vec![string_path("hash")],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
}
