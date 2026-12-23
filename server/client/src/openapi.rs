//! The account service's OpenAPI 3.1 document (`docs/openapi.json`): every route the server exposes, in the
//! common wire format. The bodies' schemas are generated from this crate's own types; the TypeScript package is
//! generated from this document.

use std::collections::BTreeMap;

use schemars::JsonSchema;
use schemars::Schema;
use schemars::generate::{SchemaGenerator, SchemaSettings};
use serde_json::{Map, Value, json};

use crate::chain::*;
use crate::organisation::*;
use crate::removal::*;
use crate::security::*;
use crate::supply::*;
use crate::types::*;
use crate::wire::{SessionError, WireError};

/// Where the schemas the routes refer to stand in the document.
const SCHEMAS: &str = "/components/schemas";

const DESCRIPTION: &str = "The web console's server: the account service on sumida, which holds the users, the \
  senders linked to them, the grants they hold, the account model they stand in, the fixed lines a room says, the supply the agency asks who pays for — the sources, \
  the policy layers, the reservations and the settled costs — and the secret store, which writes each person's secrets \
  as files in a space of their own, the administrator's the folder every unit reads the deployment's secrets \
  from, and answers no value, with the kinds its form asks a value in. Its own routes answer \
  in the common wire format: camelCase keys, times as integers of epoch milliseconds, ids as signed 64-bit \
  integers, and every failure as a non-2xx answer carrying code and error. sumida's session routes are mounted under /sumida and take the \
  session cookie instead of the bearer token; their refusals are sumida's own shape. A user's id is answered as \
  the digits of sumida's whole number, a string a caller hands on as it stands.";

/// Which refusal body a route's failures carry.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Refusal {
  /// The service's own two keys, `code` and `error`.
  Wire,
  /// sumida's session shape.
  Session,
}

/// One route as the document states it.
struct Route {
  id: &'static str,
  tag: &'static str,
  summary: &'static str,
  parameters: Vec<Value>,
  body: Option<Value>,
  /// The media type the body is sent in: JSON, or a picture's own bytes.
  media: &'static str,
  answers: Vec<(u16, Option<Value>)>,
  codes: Vec<&'static str>,
  refusal: Refusal,
  security: Option<Value>,
}

/// The `room` parameter's words: what naming a room does to the people directory's search and members list.
const ROOM_PARAMETER: &str = "The number of a room: the people the reader may let into it answer on the entry check's own rule, instead of the reader's company, and none of them marked left; where the reader may let in nobody, nobody answers. A search asked with no words then answers that set whole, up to the limit.";

fn parameter(name: &str, kind: &str, required: bool) -> Value {
  json!({
    "name": name,
    "in": "query",
    "required": required,
    "schema": { "type": kind },
  })
}

/// A query parameter that says what naming it does, where the name alone does not carry the rule.
fn described_parameter(name: &str, kind: &str, required: bool, description: &str) -> Value {
  json!({
    "name": name,
    "in": "query",
    "required": required,
    "description": description,
    "schema": { "type": kind },
  })
}

/// The `own` parameter of a person's secret routes: their own folder whatever their standing.
fn own_space() -> Value {
  described_parameter(
    "own",
    "boolean",
    false,
    "True to take the person's own folder, users/<user>/, whatever their standing, a platform administrator's as anyone's: where what is one person's and never the platform's stands, a messenger account's sign-in among it. Absent or false, a platform administrator's call takes the platform's space.",
  )
}

fn integer_path(name: &str) -> Value {
  json!({
    "name": name,
    "in": "path",
    "required": true,
    "schema": { "type": "integer", "format": "int64" },
  })
}

fn string_path(name: &str) -> Value {
  json!({
    "name": name,
    "in": "path",
    "required": true,
    "schema": { "type": "string" },
  })
}

/// The user of the login a call is made for, which the console hands on.
fn owner_key() -> Value {
  json!({
    "name": "Owner-Key",
    "in": "header",
    "required": true,
    "description": "The user of the login the call is made for, its id written as a decimal number. Whether that user is a platform administrator is sumida's word on them; no header the caller sets grants it.",
    "schema": { "type": "string" },
  })
}

/// The unit that declared a kind, as it names itself writing a `json` value it judged.
fn declared_by() -> Value {
  json!({
    "name": "Declared-By",
    "in": "header",
    "required": false,
    "description": "The unit that declared the kind: the one that judged the json value it writes, or the one taking the kind away.",
    "schema": { "type": "string" },
  })
}

/// The session the console holds for the call, the value of its `bmo.sid` cookie.
fn session_id(required: bool) -> Value {
  json!({
    "name": "Session-Id",
    "in": "header",
    "required": required,
    "description": "The value of the session cookie the console holds for the signed-in person, which names their device.",
    "schema": { "type": "string" },
  })
}

/// The browser's user agent, as the console hands it on.
fn user_agent() -> Value {
  json!({
    "name": "User-Agent",
    "in": "header",
    "required": false,
    "description": "The browser's user agent, which the sign-in keeps for its record and its notice of a new browser.",
    "schema": { "type": "string" },
  })
}

/// The address of the browser a call is made for, as the console's proxy names it.
fn real_ip() -> Value {
  json!({
    "name": "X-Real-IP",
    "in": "header",
    "required": true,
    "description": "The address the console's proxy took the connection from, which a pairing's limit is kept by.",
    "schema": { "type": "string" },
  })
}

fn json_answer<Answer: JsonSchema>(generator: &mut SchemaGenerator) -> Option<Value> {
  Some(json!({ "application/json": { "schema": generator.subschema_for::<Answer>() } }))
}

/// The body `POST /words/render` takes: one of the fixed line's codes with its fields, and the language.
fn render_body(generator: &mut SchemaGenerator) -> Option<Value> {
  let line = json!(generator.subschema_for::<FixedLineAsk>());

  Some(json!({
    "allOf": [
      line,
      {
        "type": "object",
        "required": ["language"],
        "properties": {
          "language": {
            "type": "string",
            "description": "The pack's language, `ko`.",
          },
        },
      },
    ],
  }))
}

fn no_answer() -> Option<Value> {
  None
}

/// What a BMO's picture is sent and answered as: the bytes of a PNG, JPEG, WebP or GIF, by their own type.
const PICTURE: &str = "image/*";

fn picture() -> Value {
  json!({ "type": "string", "format": "binary" })
}

fn picture_answer() -> Option<Value> {
  Some(json!({ PICTURE: { "schema": picture() } }))
}

impl Route {
  fn operation(self, wire: &Schema, session: &Schema) -> Value {
    let mut responses = Map::new();

    for (status, content) in self.answers {
      let description = match status {
        200 => "Answered.",
        201 => "Made.",
        202 => "Waiting; no content yet.",
        204 => "Done; no content.",
        _ => "Answered.",
      };
      let mut answer = json!({ "description": description });
      if let Some(content) = content {
        answer["content"] = content;
      }
      responses.insert(status.to_string(), answer);
    }

    if !self.codes.is_empty() {
      let error = match self.refusal {
        Refusal::Wire => wire,
        Refusal::Session => session,
      };
      let codes = self.codes.join(", ");
      responses.insert(
        "default".to_owned(),
        json!({
          "description": format!("A refusal or failure: {codes}"),
          "content": { "application/json": { "schema": error } },
        }),
      );
    }

    let mut operation = json!({
      "operationId": self.id,
      "tags": [self.tag],
      "summary": self.summary,
      "responses": responses,
      "x-codes": self.codes,
    });
    if !self.parameters.is_empty() {
      operation["parameters"] = self.parameters.into();
    }
    if let Some(body) = self.body {
      operation["requestBody"] = json!({
        "required": true,
        "content": { self.media: { "schema": body } },
      });
    }
    if let Some(security) = self.security {
      operation["security"] = security;
    }

    operation
  }
}

/// The document as JSON.
pub fn openapi() -> Value {
  let mut generator = SchemaSettings::draft2020_12()
    .for_serialize()
    .with(|settings| {
      settings.definitions_path = SCHEMAS.into();
      settings.meta_schema = None;
    })
    .into_generator();
  let wire: Schema = generator.subschema_for::<WireError>();
  let session: Schema = generator.subschema_for::<SessionError>();
  let mut paths: BTreeMap<String, Value> = BTreeMap::new();

  macro_rules! add {
    (
      $method:literal, $path:literal, $id:literal, $tag:literal, $summary:literal,
      params: $params:expr, body: $body:expr, answers: $answers:expr, codes: $codes:expr
    ) => {{
      add!(
        $method, $path, $id, $tag, $summary,
        params: $params, body: $body, answers: $answers, codes: $codes,
        refusal: Refusal::Wire, security: Value::Null
      )
    }};
    (
      $method:literal, $path:literal, $id:literal, $tag:literal, $summary:literal,
      params: $params:expr, body: $body:expr, answers: $answers:expr, codes: $codes:expr,
      refusal: $refusal:expr, security: $security:expr
    ) => {{
      add!(
        $method, $path, $id, $tag, $summary,
        params: $params, body: $body, media: "application/json", answers: $answers, codes: $codes,
        refusal: $refusal, security: $security
      )
    }};
    (
      $method:literal, $path:literal, $id:literal, $tag:literal, $summary:literal,
      params: $params:expr, body: $body:expr, media: $media:expr, answers: $answers:expr, codes: $codes:expr,
      refusal: $refusal:expr, security: $security:expr
    ) => {{
      let security = match $security {
        Value::Null => None,
        ref other => Some(other.clone()),
      };
      let route = Route {
        id: $id,
        tag: $tag,
        summary: $summary,
        parameters: $params,
        body: $body,
        media: $media,
        answers: $answers,
        codes: $codes,
        refusal: $refusal,
        security,
      };
      let operation = route.operation(&wire, &session);
      let entry = paths.entry($path.to_owned()).or_insert_with(|| json!({}));
      entry[$method.to_lowercase()] = operation;
    }};
  }

  let bearer = || json!([{ "bearerAuth": [] }]);
  let cookie = || json!([{ "session": [] }]);
  let open = || json!([]);

  add!(
    "GET",
    "/health",
    "health",
    "Health",
    "Whether the service is up, its version, and whether the account model is in force.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<Health>(&mut generator))],
    codes: vec![],
    refusal: Refusal::Wire,
    security: open()
  );
  add!(
    "GET",
    "/accounts/model",
    "modelState",
    "Account model",
    "Where the account model stands, and why it is not in force where it is not.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<ModelState>(&mut generator))],
    codes: vec!["database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/accounts/move",
    "moveAccounts",
    "Account model",
    "Writes the account model once, in one transaction; a second call writes nothing.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<MoveAsk>())),
    answers: vec![(200, json_answer::<Moved>(&mut generator))],
    codes: vec!["bad-request", "conflict", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/watching",
    "watching",
    "Watching",
    "The rooms the console has open now, which the receiver reads as it starts.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<Watching>(&mut generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/watching",
    "putWatching",
    "Watching",
    "Reports the rooms the console has open now.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<WatchingAsk>())),
    answers: vec![(200, json_answer::<Watching>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/room-moves",
    "moveRoom",
    "Rooms",
    "How far each user has read a room given another number, made how far they have read the new one; called again it changes nothing.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<RoomMove>())),
    answers: vec![(200, json_answer::<RoomMoved>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/senders/{sender}/user",
    "senderUser",
    "Users and senders",
    "The user a sender is linked to.",
    params: vec![integer_path("sender")],
    body: None,
    answers: vec![(200, json_answer::<SenderUser>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/senders/users",
    "senderLinks",
    "Users and senders",
    "The senders asked after that are linked to a user, each with the user and whether they may sign in.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<SendersAsk>())),
    answers: vec![(200, json_answer::<SenderLinks>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/users/senders",
    "usersSenders",
    "Users and senders",
    "The users asked after, each with the sender ids linked to them.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<UsersAsk>())),
    answers: vec![(200, json_answer::<UsersSenders>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users",
    "users",
    "Users and senders",
    "Every user with their name and whether they are the platform administrator, for the administrator alone.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UserList>(&mut generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    answers: vec![(200, json_answer::<People>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    answers: vec![(200, json_answer::<Members>(&mut generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}/person",
    "person",
    "Users and senders",
    "One person of the reader's directory: their own company, and for the platform administrator every further company that made him a head of its own unit. With their posts, their profile message and the contact details only an administrator or the person themselves may see.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<PersonDetail>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/people/companies",
    "rosterCompanies",
    "People roster",
    "The companies the reader looks through, each by its id and name, in name order: every company for the platform administrator, the companies whose own unit the reader is granted head of for anyone else, and none for a reader who is neither.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<RosterCompanies>(&mut generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    answers: vec![(200, json_answer::<RosterPage>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/people/{user}",
    "rosterPerson",
    "People roster",
    "One person the reader looks through, as a page answers them, with their landline and mobile for the administrator alone, their unit's path, the units they are granted head of and act for, their posts, their history, their departure and their machine's standing.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<RosterDetail>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}",
    "user",
    "Users and senders",
    "One user: their name, whether they are the platform administrator, and the senders linked to them.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<UserView>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}/senders",
    "userSenders",
    "Users and senders",
    "The sender numbers linked to a user.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<Senders>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "POST",
    "/users/{user}/password",
    "changePassword",
    "Users and senders",
    "Changes a user's password on the strength of their current one and ends every other session of the account; with `Session-Id` naming the caller's own, a fresh session for it is set on the answer.",
    params: vec![string_path("user"), session_id(false), real_ip(), user_agent()],
    body: Some(json!(generator.subschema_for::<PasswordAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "wrong-password", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/users/{user}/name",
    "renameUser",
    "Users and senders",
    "Gives a user another name.",
    params: vec![string_path("user")],
    body: Some(json!(generator.subschema_for::<NameAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "name-taken", "conflict", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}/profile",
    "userProfile",
    "Users and senders",
    "A user's job title, contact details and profile message, read by the account's holder or an administrator.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UserProfile>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/users/{user}/profile",
    "setUserProfile",
    "Users and senders",
    "Writes a user's job title and contact details whole, and their rank, duty and profile message where named, by the account's holder or an administrator.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(generator.subschema_for::<ProfileAsk>())),
    answers: vec![(200, json_answer::<UserProfile>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/companies/{company}/agent",
    "companyAgent",
    "BMO profiles",
    "A company's default for its people's BMOs: its name, call names and whether it keeps a picture; for a platform administrator and anyone of the company.",
    params: vec![integer_path("company"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<CompanyAgent>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/companies/{company}/agent",
    "setCompanyAgent",
    "BMO profiles",
    "Replaces a company's default name and call names, by the company's heads; answers the default as it stands.",
    params: vec![integer_path("company"), owner_key()],
    body: Some(json!(generator.subschema_for::<CompanyAgentAsk>())),
    answers: vec![(200, json_answer::<CompanyAgent>(&mut generator))],
    codes: vec!["bad-request", "bad-agent-profile", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/platform/agent",
    "platformAgent",
    "BMO profiles",
    "The platform's own default for every company's people's BMOs, which a company setting none follows: its name and call names; for any caller.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<CompanyAgent>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/platform/agent",
    "setPlatformAgent",
    "BMO profiles",
    "Replaces the platform's own default name and call names, by the platform administrator; answers the default as it stands.",
    params: vec![owner_key()],
    body: Some(json!(generator.subschema_for::<CompanyAgentAsk>())),
    answers: vec![(200, json_answer::<CompanyAgent>(&mut generator))],
    codes: vec!["bad-request", "bad-agent-profile", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/lent-pictures",
    "lentPictures",
    "BMO profiles",
    "The companies whose picture, once lent their people's BMOs, is still kept for the console to tell from one set on a BMO itself, for a unit's own call alone.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<LentPictures>(&mut generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "GET",
    "/user-pictures",
    "userPictures",
    "Users and senders",
    "Every person who keeps a registered picture, with the moment it was set, for a platform administrator and a unit's own call.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UserPictures>(&mut generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}/messengers",
    "userMessengers",
    "Messenger accounts",
    "Every chat service the receiver lists, with whether the person's organisation lets them use it and the messenger account they set there; for the user themselves, and for the platform administrator within the companies he reaches.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Messengers>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/users/{user}/messengers/{service}",
    "setUserMessenger",
    "Messenger accounts",
    "Sets the messenger account a person uses on a chat service their organisation lets them use: their own login, or the one signed in on their node.",
    params: vec![string_path("user"), string_path("service"), owner_key()],
    body: Some(json!(generator.subschema_for::<MessengerAccount>())),
    answers: vec![(200, json_answer::<MessengerSet>(&mut generator))],
    codes: vec!["bad-request", "unknown-service", "unauthorized", "forbidden", "not-offered", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "GET",
    "/node-services",
    "nodeServices",
    "Messenger accounts",
    "Every node service a unit declared: a service read on a person's own node that is no chat service, by key.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<NodeServices>(&mut generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/node-services/{key}",
    "declareNodeService",
    "Messenger accounts",
    "Declares a node service, or declares it again, by any unit reading it: its key, the name it is shown by and the probe a node is asked with; a person then chooses among their own nodes the one it reads on.",
    params: vec![string_path("key")],
    body: Some(json!(generator.subschema_for::<NodeService>())),
    answers: vec![(200, json_answer::<NodeService>(&mut generator))],
    codes: vec!["bad-request", "bad-node-service", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}/agent",
    "userAgent",
    "BMO profiles",
    "The BMO profile standing for a user, each part with where it came from, whether they may personalise it, and their own parts as kept; for the user themselves and a head of the user's unit.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<AgentProfile>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/users/{user}/agent",
    "setUserAgent",
    "BMO profiles",
    "Replaces a person's own name, call names and persona for their BMO, by whoever may personalise it: the user themselves where the permission allows, or a platform administrator whatever it says, the parts then taking effect only where the person's own permission allows; answers the profile as it stands.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(generator.subschema_for::<OwnAgentAsk>())),
    answers: vec![(200, json_answer::<AgentProfile>(&mut generator))],
    codes: vec!["bad-request", "bad-agent-profile", "unauthorized", "forbidden", "personalize-withheld", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "GET",
    "/units/{unit}/agent-permissions",
    "agentPermissions",
    "BMO profiles",
    "The permission to personalise one's BMO across a unit: the unit and every unit below it, each after its parent, and every person standing in one of them, each with its setting and what it resolves to; for a head of the unit and a platform administrator.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<AgentPermissions>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/units/{unit}/agent-permission",
    "setUnitAgentPermission",
    "BMO profiles",
    "Sets the permission to personalise one's BMO on a unit, inherit removing it; for a head of the unit and a platform administrator.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(generator.subschema_for::<AgentPermissionAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/users/{user}/agent-permission",
    "setUserAgentPermission",
    "BMO profiles",
    "Sets the permission to personalise one's BMO on a person, inherit removing it; for a head of the person's unit and a platform administrator.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(generator.subschema_for::<AgentPermissionAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}/sections",
    "userSections",
    "Users and senders",
    "One user's console sections, each with whether they may read and write it: their own or an administrator's.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Sections>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/users/{user}/sections",
    "setUserSections",
    "Users and senders",
    "One user's console sections written whole, by an administrator: every write is also a read.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(generator.subschema_for::<Sections>())),
    answers: vec![(200, json_answer::<Sections>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/invites",
    "makeInvite",
    "Invitations",
    "An invitation made into a unit: by the administrator, or by a head for their unit or one below, never a head's.",
    params: vec![owner_key()],
    body: Some(json!(generator.subschema_for::<InviteAsk>())),
    answers: vec![(201, json_answer::<Invite>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/invites",
    "invites",
    "Invitations",
    "The open invitations the login made and those whose account waits for its machine, or every such one for the administrator.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Invites>(&mut generator))],
    codes: vec!["forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/invites/units",
    "inviteUnits",
    "Invitations",
    "The units the login may invite into.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<InviteUnits>(&mut generator))],
    codes: vec!["forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "DELETE",
    "/invites/{token}",
    "dropInvite",
    "Invitations",
    "An invitation taken back by whoever made it, or the administrator.",
    params: vec![string_path("token"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/invites/{token}",
    "invite",
    "Invitations",
    "An invitation as its link shows it to a person with no account.",
    params: vec![string_path("token")],
    body: None,
    answers: vec![(200, json_answer::<InviteView>(&mut generator))],
    codes: vec!["not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/invites/{token}/accept",
    "acceptInvite",
    "Invitations",
    "An invitation accepted: a disabled account in its unit, bound to its machine, with the machine's install.",
    params: vec![string_path("token")],
    body: Some(json!(generator.subschema_for::<AcceptAsk>())),
    answers: vec![(201, json_answer::<Accepted>(&mut generator))],
    codes: vec!["bad-request", "weak-password", "not-found", "invite-closed", "name-taken", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/invites/{token}/connection",
    "inviteConnection",
    "Invitations",
    "The connection of the account an invitation made, while it waits for its machine, as the acceptance answered it.",
    params: vec![string_path("token")],
    body: None,
    answers: vec![(200, json_answer::<Accepted>(&mut generator))],
    codes: vec!["not-found", "invite-open", "account-active", "left", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/invites/{token}/renewal",
    "renewInvite",
    "Invitations",
    "An open invitation, or one whose account waits for its machine, given a fresh token by its maker or the administrator, its old link opening nothing.",
    params: vec![string_path("token"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Invite>(&mut generator))],
    codes: vec!["forbidden", "not-found", "account-active", "left", "invite-closed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/invites/{token}/proof",
    "proveInvite",
    "Invitations",
    "Whether the invited account's machine is attached; attached, the account is enabled.",
    params: vec![string_path("token")],
    body: None,
    answers: vec![(200, json_answer::<Proof>(&mut generator))],
    codes: vec!["not-found", "invite-open", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/invites/{token}/share",
    "askInviteShare",
    "Invitations",
    "The invitation's waiting account asks to share a machine another agent holds; bound at once where the asking browser's account is bound to it.",
    params: vec![string_path("token")],
    body: Some(json!(generator.subschema_for::<ShareAsk>())),
    answers: vec![(200, json_answer::<ShareAnswer>(&mut generator))],
    codes: vec!["bad-request", "not-found", "no-machine", "invite-open", "account-active", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/invites/{token}/share",
    "inviteShare",
    "Invitations",
    "The invitation's account's ask to share a machine, as it stands.",
    params: vec![string_path("token")],
    body: None,
    answers: vec![(200, json_answer::<ShareAskState>(&mut generator))],
    codes: vec!["not-found", "invite-open", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/machine-shares",
    "machineShares",
    "Invitations",
    "The asks to share a machine the reader may decide, oldest first.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ShareAsks>(&mut generator))],
    codes: vec!["forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/machine-shares/{user}/approve",
    "approveMachineShare",
    "Invitations",
    "An ask to share a machine approved: every binding of the machine declared shared and the asking account bound to it shared.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ShareAnswer>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/machine-shares/{user}/refuse",
    "refuseMachineShare",
    "Invitations",
    "An ask to share a machine refused.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}/node",
    "userNode",
    "Invitations",
    "The machine an account is bound to under the name the hub knows it by, and whether the hub holds it.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<UserNode>(&mut generator))],
    codes: vec!["bad-request", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/users/{user}/node",
    "rebindNode",
    "Invitations",
    "An account bound to another machine by the administrator: the one named, or a fresh name, with its install.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(generator.subschema_for::<NodeBinding>())),
    answers: vec![(200, json_answer::<Rebound>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "left", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "DELETE",
    "/users/{user}/node",
    "unbindNode",
    "Invitations",
    "An account bound to no machine any more, by the administrator or by the account itself.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/node-folds",
    "nodeFolds",
    "Invitations",
    "The rows of the accounts' machines kept from before agency's records alone held which nodes an account stands on, not folded into those records yet, oldest first.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<NodeFolds>(&mut generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/node-folds/{id}",
    "foldNode",
    "Invitations",
    "A kept row recorded as folded into agency's records, with what came of it; the row itself stays.",
    params: vec![string_path("id")],
    body: Some(json!(generator.subschema_for::<NodeFolded>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/machines/{agent}/revoke",
    "revokeMachine",
    "Invitations",
    "A machine name bound to no account revoked at the hub, so the machine under it is told to leave.",
    params: vec![string_path("agent")],
    body: None,
    answers: vec![(200, json_answer::<MachineRevoked>(&mut generator))],
    codes: vec!["bad-request", "node-taken", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/users/{user}/node/proof",
    "proveNode",
    "Invitations",
    "The account's machine as the hub holds it now; held, the moment is recorded as its proof.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<UserNode>(&mut generator))],
    codes: vec!["bad-request", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/users/{user}/node-installs",
    "makeNodeInstall",
    "Node installs",
    "A node install asked by the account itself or the administrator: a fresh machine name, an install code open for a day, and the one-line installs that fetch the machine's script from the console by the code.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(generator.subschema_for::<NodeInstallAsk>())),
    answers: vec![(201, json_answer::<NodeInstall>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "left", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}/node-installs/{agent}",
    "nodeInstall",
    "Node installs",
    "One node install of the account as it stands, read by the account itself or the administrator.",
    params: vec![string_path("user"), string_path("agent"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<NodeInstallState>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/desktop-machines/proof",
    "proveDesktopMachines",
    "Desktop pairing",
    "Every paired PC whose machine the hub holds marked attached; answered with the paired PCs not yet set as their account's node.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<DesktopMachinesPending>(&mut generator))],
    codes: vec!["no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/desktop-machines/{agent}/settled",
    "settleDesktopMachine",
    "Desktop pairing",
    "An attached paired PC marked settled, its machine set as its account's node and shown by its computer name.",
    params: vec![string_path("agent")],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/node-installs/proof",
    "proveNodeInstalls",
    "Node installs",
    "Every open node install whose machine the hub holds marked attached, closing its code; answered with the installs still open or attached and not settled.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<NodeInstallsPending>(&mut generator))],
    codes: vec!["no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/node-installs/{agent}/settled",
    "settleNodeInstall",
    "Node installs",
    "An attached node install marked settled, once its machine is set in agency as the account's node.",
    params: vec![string_path("agent")],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/node-install-scripts/{code}/{script}",
    "nodeInstallScript",
    "Node installs",
    "The script an install line fetches by its open code, `install.sh` or `install.ps1`, as plain text: the deployment's jake install handed the machine's hub, credential and name.",
    params: vec![string_path("code"), string_path("script")],
    body: None,
    answers: vec![(200, Some(json!({ "text/plain": { "schema": { "type": "string" } } })))],
    codes: vec!["not-found", "install-closed", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/desktop/pairings",
    "askPairing",
    "Desktop pairing",
    "A desktop pairing asked with no sign-in, the body naming the PC the app runs on where the app names it: the id the app keeps, the code the console approves it by, when it closes.",
    params: vec![real_ip()],
    body: Some(json!(generator.subschema_for::<PairingAsk>())),
    answers: vec![(201, json_answer::<PairingMade>(&mut generator))],
    codes: vec!["too-many-pairings", "no-hub", "unauthorized", "not-in-force", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/desktop/pairings/{pairing}",
    "readPairing",
    "Desktop pairing",
    "A desktop pairing read by the app: waiting, or once approved its machine and credential, answered once.",
    params: vec![string_path("pairing")],
    body: None,
    answers: vec![(200, json_answer::<PairingCredential>(&mut generator)), (202, no_answer())],
    codes: vec!["not-found", "pairing-closed", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/desktop/pairings/code/{code}/approve",
    "approvePairing",
    "Desktop pairing",
    "A desktop pairing approved for the signed-in person's account: the machine name the PC its app named attaches under, or the account's bound machine, bound afresh where it has none.",
    params: vec![string_path("code"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<PairingApproved>(&mut generator))],
    codes: vec!["forbidden", "not-found", "pairing-closed", "left", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/invites/{token}/pairings/{code}/approve",
    "approveInvitePairing",
    "Desktop pairing",
    "A desktop pairing approved with the invitation that made the account, while that account waits for its machine.",
    params: vec![string_path("token"), string_path("code")],
    body: None,
    answers: vec![(200, json_answer::<PairingApproved>(&mut generator))],
    codes: vec!["not-found", "invite-open", "account-active", "pairing-closed", "left", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/checks/unit",
    "checkUnit",
    "Checks",
    "Whether a user heads an organisation unit, through a head grant on it or on a unit above it.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<UnitCheckAsk>())),
    answers: vec![(200, json_answer::<CheckAnswer>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/relations/check",
    "checkRelation",
    "Relations",
    "Whether a subject holds a relation on an object: owning is also editing and viewing, editing is also viewing, a grant to a unit reaches the people of the units below it, and admin on platform:root is the platform administrator's standing.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<Relation>())),
    answers: vec![(200, json_answer::<RelationAnswer>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/relations/checks",
    "checkRelations",
    "Relations",
    "Whether each of several relations holds, answered in the order they were asked.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<RelationChecks>())),
    answers: vec![(200, json_answer::<RelationAnswers>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/relations/subjects",
    "relationSubjects",
    "Relations",
    "The subjects holding a relation on an object, exactly those the check answers yes for: each as it is written (user:<id>, unit:<id>, service:<namespace>, an object's name, link:<hash>, user:*, public:anyone and system:root), including what is given to every object of the kind, a unit standing for its people and the units below it, owning and administering counted as editing and viewing, and the platform administrators and the heads above the owner as administering; on platform:root, every platform administrator.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<RelationSubjectsAsk>())),
    answers: vec![(200, json_answer::<RelationSubjects>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/relations/objects",
    "relationObjects",
    "Relations",
    "The objects of one kind a subject holds a relation on, exactly those the check answers yes for: every object of the kind where the subject is a platform administrator asked for administering, editing or viewing, and otherwise each object by its full name, through the subject's own relations, those of the units it stands in or under, and the heads above an owner as administering.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<RelationObjectsAsk>())),
    answers: vec![(200, json_answer::<RelationObjects>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/relations",
    "writeRelation",
    "Relations",
    "Writes one relation on another unit's object, ending at `expiresAt` where one is given; writing it again changes nothing. An object standing for every object of a kind, user:* and public:anyone are refused: a declaration gives them. Where the call carries a Caller-Key, the object must be the key's own service's.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<Relation>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "forbidden", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "DELETE",
    "/relations",
    "removeRelation",
    "Relations",
    "Removes one relation on another unit's object; removing one that does not stand changes nothing.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<Relation>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/callers/check",
    "checkCaller",
    "Relations",
    "Whether the unit a Caller-Key names holds a relation on an object, as service:<namespace>; with `for`, a person user:<id>, whether it also acts for the people of the object's service and that person holds the relation. A key the service does not know answers no caller and no hold.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<CallerCheck>())),
    answers: vec![(200, json_answer::<CallerAnswer>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/relations/designed",
    "putDesignedRelations",
    "Relations",
    "Replaces the whole list of relations the service a Caller-Key names declares: its lines on its own objects, among them openings to request, and its requests on others'. A tuple given by `designed` stands while a naming line or an open, allowed request grounds it. The call must carry the key.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<DesignedRelations>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/relations/designed",
    "designedRelations",
    "Relations",
    "Every relation each service declares, services in name order, each with the why it gave, whether it acts in a person's name, and for a request whether it is open and where it stands.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<DesignedList>(&mut generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/relations/designed/decisions",
    "decideRequest",
    "Relations",
    "A platform administrator, named in Owner-Key by the console, allows a service's request or takes it back.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<RequestDecision>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/attachments",
    "attachments",
    "Attachments",
    "Every attached service, in name order.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<AttachmentList>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/attachments",
    "putAttachment",
    "Attachments",
    "States the attachment of the service a Caller-Key names whole, replacing what it stated before. The address is an absolute http or https one with no user information, query or fragment, http only on this machine or a private network.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<AttachmentWrite>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "GET",
    "/owners",
    "ownersAfter",
    "Attachments",
    "The owner records changed after a revision, in revision order, at most 200; with none the answer is held until one is stated or a minute passes.",
    params: vec![parameter("after", "integer", false)],
    body: None,
    answers: vec![(200, json_answer::<OwnerList>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/owners/{owner}",
    "owner",
    "Attachments",
    "One owner record with what the account may do with it.",
    params: vec![string_path("owner"), parameter("account", "integer", true)],
    body: None,
    answers: vec![(200, json_answer::<OwnerRead>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/owners/{owner}",
    "putOwner",
    "Attachments",
    "States an owner record of the caller's namespace whole; the same content again raises no revision, and a deleted label is refused.",
    params: vec![string_path("owner")],
    body: Some(json!(generator.subschema_for::<OwnerWrite>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "owner-deleted", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "POST",
    "/checks/org-memory",
    "checkOrgMemory",
    "Checks",
    "Whether a user writes an organisation unit's org memory, heading it or a unit above it, a platform administrator every unit of his own company, or holding the unit's grant.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<UnitCheckAsk>())),
    answers: vec![(200, json_answer::<CheckAnswer>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/checks/entry",
    "checkEntry",
    "Checks",
    "Whether a user may let another into a room or take them out: a leader of the room, a head of a leader's unit or a head of a unit leading it, or for letting in any member of it, within the room's company; a room no account and no unit leads is nobody's to act in by standing alone.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<EntryCheckAsk>())),
    answers: vec![(200, json_answer::<CheckAnswer>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "upstream-failed", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/users/{user}/unit",
    "userUnit",
    "Organisation units",
    "The unit a user stands in, its company, and the units from the company down to it.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<UserUnit>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/units",
    "units",
    "Organisation units",
    "Every unit, or the units of one kind, companies first and each unit after its parent, for the administrator alone.",
    params: vec![parameter("kind", "string", false), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Units>(&mut generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/units",
    "makeUnit",
    "Organisation units",
    "A unit made under a parent, or a new company where none is named: by the administrator, or under a parent by a head whose unit on the parent's path the head above opened to tree editing.",
    params: vec![owner_key()],
    body: Some(json!(generator.subschema_for::<NewUnit>())),
    answers: vec![(201, json_answer::<UnitView>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "other-company", "cycle", "short-name-taken", "no-such-kind", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "PATCH",
    "/units/{unit}",
    "changeUnit",
    "Organisation units",
    "A unit renamed, moved under another parent of its company, or given its kind, short name and the unit it reports to: by the administrator, or by a head of an open unit strictly above it, a move keeping the unit and its new parent under that one open unit.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(generator.subschema_for::<UnitChange>())),
    answers: vec![(200, json_answer::<UnitView>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "other-company", "cycle", "short-name-taken", "no-such-kind", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/units/tree",
    "unitTree",
    "Organisation units",
    "The units of a company the reader reaches as a head, the administrator every one, each after its parent: each with whether it is open to tree editing, whether the reader may open or close it, add under it or move a unit into it, and rename, change, move or delete it.",
    params: vec![parameter("company", "integer", true), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitTree>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/units/{unit}/tree-edit",
    "setTreeEdit",
    "Organisation units",
    "A unit opened to tree editing by its own heads, or closed: by a head of its parent or the platform administrator, a company by the administrator alone.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(generator.subschema_for::<TreeEditAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "PUT",
    "/users/{user}/unit",
    "placeUser",
    "Organisation units",
    "A user placed in a unit, by the administrator.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(generator.subschema_for::<UnitPlacement>())),
    answers: vec![(200, json_answer::<UserUnit>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/units/{unit}/members",
    "movePeople",
    "Organisation units",
    "Several people moved into a unit in one act, each its head or a member and with the role named, by the administrator.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(generator.subschema_for::<PeopleMove>())),
    answers: vec![(200, json_answer::<UnitView>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "left", "moved", "no-such-role", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/units/{unit}",
    "unit",
    "Organisation units",
    "One organisation unit: its parent, company and path, the units directly under it, its heads and its members, its kind, short name and the unit it reports to, the roles its people carry, the people holding a post in it and the acting appointment running.",
    params: vec![integer_path("unit")],
    body: None,
    answers: vec![(200, json_answer::<UnitView>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/units/{unit}/line",
    "unitLine",
    "Organisation units",
    "A unit's line, the unit first and its company last, following the unit it reports to where set and its parent otherwise, each step with its heads and the people holding each role there, for anyone of the unit's company and a head of the unit.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitLine>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/units/{unit}/subtree",
    "unitSubtree",
    "Organisation units",
    "A unit and every unit below it in tree order, each with its heads, the acting one marked, its members with their roles and the people holding a post in it, for a head of the unit or of a unit above and the platform administrator in his own company.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitSubtree>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/units/{unit}/memory-writers",
    "memoryWriters",
    "Organisation units",
    "The people granted a unit's org memory write, by name then id, each with who gave it, for a head of the unit or of a unit above and the platform administrator in his own company.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<MemoryWriters>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "GET",
    "/org-memory/units",
    "orgMemoryUnits",
    "Organisation units",
    "The units whose org memory the login writes, companies first and each unit after its parent, each with whether the login heads it.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<OrgMemoryUnits>(&mut generator))],
    codes: vec!["forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/units/{unit}/line/{role}",
    "roleStand",
    "Organisation units",
    "Who stands for one role for a unit: the holders nearest on its line, else the holders of the next lower role, marked acting with the reason.",
    params: vec![integer_path("unit"), string_path("role"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<RoleStand>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/units/{unit}/acting",
    "appoint",
    "Organisation units",
    "A person named to act for a unit's head until a moment still to come, by a head of a unit above or the platform administrator in his own company; a company's own unit by a platform administrator in his own company or heading it.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(generator.subschema_for::<AppointmentAsk>())),
    answers: vec![(200, json_answer::<Appointment>(&mut generator))],
    codes: vec!["bad-request", "bad-period", "unauthorized", "forbidden", "not-found", "other-company", "left", "already-head", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "PUT",
    "/units/{unit}/posts/{user}",
    "givePost",
    "Organisation units",
    "A post given to a person in a unit of their company other than their home unit, with a role or none and the unit's head or not, by a head of the unit or of one above or the platform administrator in his own company.",
    params: vec![integer_path("unit"), string_path("user"), owner_key()],
    body: Some(json!(generator.subschema_for::<PostAsk>())),
    answers: vec![(200, json_answer::<Post>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "home-unit", "other-company", "left", "no-such-role", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "GET",
    "/users/{user}/posts",
    "userPosts",
    "Organisation units",
    "A person's posts, each with its unit, path and role, whether it carries the unit's head, and when and by whom it was given, for anyone of the person's company and a head of their home unit.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Posts>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/companies/{company}/roles",
    "companyRoles",
    "Organisation units",
    "A company's roles, lowest first, for anyone of the company and a head of its own unit.",
    params: vec![integer_path("company"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<CompanyRoles>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/companies/{company}/roles",
    "setCompanyRoles",
    "Organisation units",
    "A company's roles written whole, lowest first, by a head of the company's own unit or the platform administrator in his own company.",
    params: vec![integer_path("company"), owner_key()],
    body: Some(json!(generator.subschema_for::<CompanyRolesAsk>())),
    answers: vec![(200, json_answer::<CompanyRoles>(&mut generator))],
    codes: vec!["bad-request", "bad-catalogue", "unauthorized", "forbidden", "not-found", "role-held", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/companies/{company}/unit-kinds",
    "unitKinds",
    "Organisation units",
    "A company's unit kinds, in its order, for anyone of the company and a head of its own unit.",
    params: vec![integer_path("company"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitKinds>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/companies/{company}/unit-kinds",
    "setUnitKinds",
    "Organisation units",
    "A company's unit kinds written whole, by a head of the company's own unit or the platform administrator in his own company.",
    params: vec![integer_path("company"), owner_key()],
    body: Some(json!(generator.subschema_for::<UnitKindsAsk>())),
    answers: vec![(200, json_answer::<UnitKinds>(&mut generator))],
    codes: vec!["bad-request", "bad-catalogue", "unauthorized", "forbidden", "not-found", "kind-held", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/phones",
    "makePhoneKey",
    "Phone keys",
    "Makes a new key for a user's phone, handed out once, with the hash it is kept by.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<PhoneAsk>())),
    answers: vec![(200, json_answer::<PhoneMade>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/phones/adopt",
    "adoptPhone",
    "Phone keys",
    "Carries a token issued before the model onto a key of the same text.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<PhoneAdoptAsk>())),
    answers: vec![(200, json_answer::<PhoneAdopted>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/phones/who",
    "phoneHolder",
    "Phone keys",
    "Whose a phone's key is, where it is a live key of a user who may sign in.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<PhoneWhoAsk>())),
    answers: vec![(200, json_answer::<PhoneHolder>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
  add!(
    "GET",
    "/users/{user}/secrets",
    "secrets",
    "Secret store",
    "Every secret the user's own space holds, by its name, with its size and when it last changed; never a value. Asked by that user alone.",
    params: vec![string_path("user"), own_space(), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Secrets>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/users/{user}/secrets/{name}",
    "putSecret",
    "Secret store",
    "Writes a value under a name in the user's own space, atomically and with mode 600, keeping the value it replaces as <name>.previous; the value is text, or base64 where encoding says so; answers the name, its size and its time alone. Asked by that user alone.",
    params: vec![string_path("user"), string_path("name"), own_space(), owner_key()],
    body: Some(json!(generator.subschema_for::<SecretAsk>())),
    answers: vec![(200, json_answer::<Secret>(&mut generator)), (201, json_answer::<Secret>(&mut generator))],
    codes: vec!["bad-request", "bad-name", "bad-value", "empty-value", "unauthorized", "forbidden", "not-found", "secret-exists", "not-a-file", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "DELETE",
    "/users/{user}/secrets/{name}",
    "deleteSecret",
    "Secret store",
    "Moves a secret's file in the user's own space to <name>.previous. Asked by that user alone.",
    params: vec![string_path("user"), string_path("name"), own_space(), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-name", "unauthorized", "forbidden", "not-found", "not-a-file", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/units/{unit}/secrets",
    "unitSecrets",
    "Secret store",
    "Every secret an organisation unit's space holds, by its name, with its size and when it last changed; never a value. Asked by a head of the unit while no lock above it withholds its secret.kinds link; a platform administrator only as such a head.",
    params: vec![string_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Secrets>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/units/{unit}/secrets/{name}",
    "putUnitSecret",
    "Secret store",
    "Writes a value under a name in an organisation unit's space, as a person's is written. Asked by a head of the unit while no lock above it withholds its secret.kinds link; a platform administrator only as such a head.",
    params: vec![string_path("unit"), string_path("name"), owner_key()],
    body: Some(json!(generator.subschema_for::<SecretAsk>())),
    answers: vec![(200, json_answer::<Secret>(&mut generator)), (201, json_answer::<Secret>(&mut generator))],
    codes: vec!["bad-request", "bad-name", "bad-value", "empty-value", "unauthorized", "forbidden", "not-found", "secret-exists", "not-a-file", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "DELETE",
    "/units/{unit}/secrets/{name}",
    "deleteUnitSecret",
    "Secret store",
    "Moves a secret's file in an organisation unit's space to <name>.previous. Asked by a head of the unit while no lock above it withholds its secret.kinds link; a platform administrator only as such a head.",
    params: vec![string_path("unit"), string_path("name"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-name", "unauthorized", "forbidden", "not-found", "not-a-file", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/secret-kinds",
    "secretKinds",
    "Secret kinds",
    "Every secret kind, the shapes every person's secret form asks a value in, in the order they were added; read by any caller.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<SecretKinds>(&mut generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/secret-kinds",
    "addSecretKind",
    "Secret kinds",
    "Adds a secret kind after the ones that stand; answers the kind as kept.",
    params: vec![owner_key()],
    body: Some(json!(generator.subschema_for::<SecretKind>())),
    answers: vec![(201, json_answer::<SecretKind>(&mut generator))],
    codes: vec!["bad-request", "bad-kind", "unauthorized", "forbidden", "kind-exists", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/secret-kinds/{key}",
    "putSecretKind",
    "Secret kinds",
    "Changes a secret kind in its place, its key the path's; answers the kind as kept.",
    params: vec![string_path("key"), owner_key()],
    body: Some(json!(generator.subschema_for::<SecretKind>())),
    answers: vec![(200, json_answer::<SecretKind>(&mut generator))],
    codes: vec!["bad-request", "bad-kind", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "DELETE",
    "/secret-kinds/{key}",
    "deleteSecretKind",
    "Secret kinds",
    "Removes a secret kind; no secret written in its shape is touched.",
    params: vec![string_path("key"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/words/render",
    "renderLine",
    "Fixed lines",
    "One fixed line, rendered in the room's language from the server's pack.",
    params: vec![],
    body: render_body(&mut generator),
    answers: vec![(200, json_answer::<Rendered>(&mut generator))],
    codes: vec!["bad-request", "not-found", "unknown-language", "unknown-code", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/chain/kinds",
    "chainKinds",
    "The delegation chain",
    "Every setting kind declared on the delegation chain, by key.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<ChainKinds>(&mut generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/chain/kinds/{key}",
    "chainKind",
    "The delegation chain",
    "One setting kind as its unit declared it.",
    params: vec![string_path("key")],
    body: None,
    answers: vec![(200, json_answer::<ChainKind>(&mut generator))],
    codes: vec!["no-such-kind", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/chain/kinds/{key}",
    "declareChainKind",
    "The delegation chain",
    "Declares a setting kind, or declares it again by the unit that declared it; a shape or mode changed while an entry stands is refused.",
    params: vec![string_path("key")],
    body: Some(json!(generator.subschema_for::<ChainKind>())),
    answers: vec![(200, json_answer::<ChainKind>(&mut generator))],
    codes: vec!["bad-request", "bad-kind", "kind-declared-elsewhere", "kind-in-use", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "GET",
    "/chain/kinds/{key}/resolve",
    "resolveChain",
    "The delegation chain",
    "A setting resolved for a person or a unit: its value, the link and rule it came from, every link's word top first, the lock that cut the chain, and whether a link asked after may change it.",
    params: vec![string_path("key"), parameter("person", "string", false), parameter("unit", "integer", false), parameter("link", "string", false)],
    body: None,
    answers: vec![(200, json_answer::<ChainResolution>(&mut generator))],
    codes: vec!["bad-request", "bad-link", "not-found", "no-such-kind", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/chain/kinds/{key}/links/{link}",
    "chainEntry",
    "The delegation chain",
    "A link's entry of a kind, with the lock above it and whether the caller may change it now; for its writers and the person at their own link.",
    params: vec![string_path("key"), string_path("link"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ChainEntry>(&mut generator))],
    codes: vec!["bad-request", "bad-link", "forbidden", "not-found", "no-such-kind", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/chain/kinds/{key}/links/{link}/value",
    "setChainValue",
    "The delegation chain",
    "A link's value written, null to follow above; a json kind's is its consumer's alone, written by the unit that declared it naming itself in Declared-By.",
    params: vec![string_path("key"), string_path("link"), owner_key(), declared_by()],
    body: Some(json!(generator.subschema_for::<ChainValueAsk>())),
    answers: vec![(200, json_answer::<ChainEntry>(&mut generator))],
    codes: vec!["bad-request", "bad-link", "forbidden", "not-found", "no-such-kind", "locked", "unauthorized", "not-in-force", "database", "failed", "bad-value", "consumer-written"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/chain/kinds/{key}/links/{link}/delegation",
    "setChainDelegation",
    "The delegation chain",
    "A link's delegation written: allow, lock or inherit.",
    params: vec![string_path("key"), string_path("link"), owner_key()],
    body: Some(json!(generator.subschema_for::<ChainDelegationAsk>())),
    answers: vec![(200, json_answer::<ChainEntry>(&mut generator))],
    codes: vec!["bad-request", "bad-link", "forbidden", "not-found", "no-such-kind", "locked", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/chain/kinds/{key}/links/{link}/rules",
    "setChainRules",
    "The delegation chain",
    "A link's rules written whole, each naming a person, a group or a unit under the link.",
    params: vec![string_path("key"), string_path("link"), owner_key()],
    body: Some(json!(generator.subschema_for::<ChainRulesAsk>())),
    answers: vec![(200, json_answer::<ChainEntry>(&mut generator))],
    codes: vec!["bad-request", "bad-link", "forbidden", "not-found", "no-such-kind", "locked", "unauthorized", "not-in-force", "database", "failed", "bad-rule"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "GET",
    "/chain/groups",
    "chainGroups",
    "The delegation chain",
    "The named groups of people a unit keeps; for anyone of its company and a head of the unit.",
    params: vec![parameter("unit", "integer", true), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ChainGroups>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/chain/groups",
    "makeChainGroup",
    "The delegation chain",
    "A named group of people made in a unit, by a head of the unit.",
    params: vec![owner_key()],
    body: Some(json!(generator.subschema_for::<ChainGroupAsk>())),
    answers: vec![(201, json_answer::<ChainGroup>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "group-exists", "other-company", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/chain/groups/{group}",
    "chainGroup",
    "The delegation chain",
    "One group, for its readers.",
    params: vec![integer_path("group"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ChainGroup>(&mut generator))],
    codes: vec!["forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/chain/groups/{group}",
    "changeChainGroup",
    "The delegation chain",
    "A group's name and members written whole, by its keepers.",
    params: vec![integer_path("group"), owner_key()],
    body: Some(json!(generator.subschema_for::<ChainGroupAsk>())),
    answers: vec![(200, json_answer::<ChainGroup>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "group-exists", "other-company", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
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
    "POST",
    "/supply/hook",
    "supplyHook",
    "Supply",
    "The agency's supply ask, answered under `answer`: the order, or a reservation taken, extended, captured or released.",
    params: vec![],
    body: Some(json!(generator.subschema_for::<SupplyHookAsk>())),
    answers: vec![(200, json_answer::<SupplyHookAnswer>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/supply/me",
    "supplyMe",
    "Supply",
    "The reader's own supply: the resolved order, each source's standing and the layer that closed it, and this month's usage.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyView>(&mut generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/supply/org/{unit}",
    "supplyOrg",
    "Supply",
    "A unit's supply: its plan, its wallet and this month's usage per member, each read by the hand that may read it.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyOrgView>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/supply/units",
    "supplyUnits",
    "Supply",
    "The companies whose supply the reader holds a part of, each saying whether they hold its credits and whether they hold its plan; every company for a platform administrator.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyUnits>(&mut generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/supply/org/{unit}/credits",
    "grantSupplyOrgCredits",
    "Supply",
    "Credits into a unit's wallet, answered the wallet as it stands after.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(generator.subschema_for::<SupplyGrantAsk>())),
    answers: vec![(200, json_answer::<SupplyGranted>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "database", "upstream-failed", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/supply/user/{user}",
    "supplyUser",
    "Supply",
    "A person's supply as an administrator reads it: the roads their personal supply serves, and their resolved order.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyUserView>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "no-agency", "upstream-failed", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/supply/platform",
    "supplyPlatform",
    "Supply",
    "The platform's money settings: the credits a US dollar is, the size of one reservation, and whether a spent source refuses a run.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyPlatform>(&mut generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "PUT",
    "/supply/platform",
    "setSupplyPlatform",
    "Supply",
    "Any of the platform's money settings changed.",
    params: vec![owner_key()],
    body: Some(json!(generator.subschema_for::<SupplyPlatformAsk>())),
    answers: vec![(200, json_answer::<SupplyPlatform>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "POST",
    "/supply/credits",
    "grantSupplyCredits",
    "Supply",
    "Credits into anyone's wallet, the platform administrator's act, answered the wallet as it stands after.",
    params: vec![owner_key()],
    body: Some(json!(generator.subschema_for::<SupplyCreditAsk>())),
    answers: vec![(200, json_answer::<SupplyGranted>(&mut generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "database", "upstream-failed", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/supply/credits/ledger",
    "supplyLedger",
    "Supply",
    "The membership wallet ledger, newest first, paged.",
    params: vec![owner_key(), parameter("after", "integer", false), parameter("limit", "integer", false)],
    body: None,
    answers: vec![(200, json_answer::<SupplyLedgerPage>(&mut generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/supply/credits/audit",
    "supplyAudit",
    "Supply",
    "Every supply act an outsider must be able to name, newest first, paged.",
    params: vec![owner_key(), parameter("after", "integer", false), parameter("limit", "integer", false)],
    body: None,
    answers: vec![(200, json_answer::<SupplyAuditPage>(&mut generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );

  // Account security (docs/accounts.md, 「Account security」).
  add!(
    "GET", "/mail", "systemMail", "Account security",
    "The system mail as set, whether it is set up, whether its secret stands, and bmo-mail's outgoing servers; the administrator's.",
    params: vec![owner_key()], body: None,
    answers: vec![(200, json_answer::<SystemMail>(&mut generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"]
  );
  add!(
    "PUT", "/mail", "setSystemMail", "Account security",
    "Writes the system mail whole: bmo-mail's outgoing server, the sender and the secret's name; the administrator's.",
    params: vec![owner_key()], body: Some(json!(generator.subschema_for::<SystemMailAsk>())),
    answers: vec![(200, json_answer::<SystemMail>(&mut generator))],
    codes: vec!["bad-request", "bad-mail", "unauthorized", "forbidden", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/mail/test", "testSystemMail", "Account security",
    "Sends one test mail through the system mail; the administrator's.",
    params: vec![owner_key()], body: Some(json!(generator.subschema_for::<MailTestAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "bad-mail", "unauthorized", "forbidden", "mail-unset", "mail-failed", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/sign-ins", "signIn", "Account security",
    "Signs in with a login and a password: the session cookie in Set-Cookie, or a ticket where the account asks a second factor.",
    params: vec![real_ip(), user_agent()], body: Some(json!(generator.subschema_for::<SignInAsk>())),
    answers: vec![(200, json_answer::<SignedIn>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "wrong-credentials", "account-disabled", "throttled", "locked", "not-in-force", "database", "upstream-failed", "failed"]
  );
  add!(
    "POST", "/sign-ins/second-factor", "signInSecondFactor", "Account security",
    "Finishes a sign-in with a code from the authenticator or a recovery code; the session cookie in Set-Cookie.",
    params: vec![real_ip(), user_agent()], body: Some(json!(generator.subschema_for::<SecondFactorAsk>())),
    answers: vec![(200, json_answer::<SignedIn>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "wrong-code", "ticket-gone", "throttled", "locked", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/password-resets", "askPasswordReset", "Account security",
    "Asks a reset link by a login or an email; the answer is the same whatever was asked.",
    params: vec![real_ip()], body: Some(json!(generator.subschema_for::<ResetAsk>())),
    answers: vec![(202, no_answer())],
    codes: vec!["bad-request", "bad-link-base", "unauthorized", "not-in-force", "database", "failed"]
  );
  add!(
    "GET", "/password-resets/{token}", "passwordReset", "Account security",
    "Whether a reset link stands, and the login it is for.",
    params: vec![string_path("token")], body: None,
    answers: vec![(200, json_answer::<ResetLink>(&mut generator))],
    codes: vec!["unauthorized", "link-gone", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/password-resets/{token}", "setPasswordByLink", "Account security",
    "Sets a new password by a reset link and ends every session of the account.",
    params: vec![string_path("token")], body: Some(json!(generator.subschema_for::<NewPasswordAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "weak-password", "unauthorized", "link-gone", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/users/{user}/password-reset", "resetPassword", "Account security",
    "Makes a reset link for a person, mailed or answered to hand over, and ends their sessions; the administrator's and the person's heads'.",
    params: vec![string_path("user"), owner_key()], body: Some(json!(generator.subschema_for::<LinkAsk>())),
    answers: vec![(200, json_answer::<ResetMade>(&mut generator))],
    codes: vec!["bad-request", "bad-link-base", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/users/{user}/email/verification", "verifyEmail", "Account security",
    "Mails a verification link to the profile's email; the holder's or the administrator's.",
    params: vec![string_path("user"), owner_key()], body: Some(json!(generator.subschema_for::<LinkAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "bad-link-base", "no-email", "unauthorized", "forbidden", "mail-unset", "mail-failed", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/email-verifications/{token}", "emailVerified", "Account security",
    "Uses a verification link: the email it was made for is verified.",
    params: vec![string_path("token")], body: None,
    answers: vec![(200, json_answer::<EmailVerified>(&mut generator))],
    codes: vec!["unauthorized", "link-gone", "not-in-force", "database", "failed"]
  );
  add!(
    "GET", "/users/{user}/security", "accountSecurity", "Account security",
    "What stands of an account's security; the holder's, the administrator's and the person's heads'.",
    params: vec![string_path("user"), owner_key()], body: None,
    answers: vec![(200, json_answer::<AccountSecurity>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/users/{user}/second-factor", "enrolSecondFactor", "Account security",
    "Makes a second factor waiting to be confirmed: its secret, its otpauth address and its QR code; the holder's.",
    params: vec![string_path("user"), owner_key()], body: None,
    answers: vec![(200, json_answer::<Enrolment>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"]
  );
  add!(
    "DELETE", "/users/{user}/second-factor", "resetSecondFactor", "Account security",
    "Takes a person's second factor, recovery codes and remembered browsers away; the administrator's and the person's heads'.",
    params: vec![string_path("user"), owner_key()], body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/users/{user}/second-factor/confirm", "confirmSecondFactor", "Account security",
    "Confirms the waiting second factor with a code, answering ten recovery codes once; the holder's.",
    params: vec![string_path("user"), owner_key()], body: Some(json!(generator.subschema_for::<CodeAsk>())),
    answers: vec![(200, json_answer::<RecoveryCodes>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "wrong-code", "nothing-waiting", "forbidden", "not-found", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/users/{user}/second-factor/off", "turnSecondFactorOff", "Account security",
    "Turns the second factor off with the password; the holder's.",
    params: vec![string_path("user"), owner_key()], body: Some(json!(generator.subschema_for::<PasswordConfirm>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "wrong-password", "second-factor-required", "forbidden", "not-found", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/users/{user}/recovery-codes", "freshRecoveryCodes", "Account security",
    "Makes ten new recovery codes in place of the old; the holder's.",
    params: vec![string_path("user"), owner_key()], body: None,
    answers: vec![(200, json_answer::<RecoveryCodes>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "no-second-factor", "forbidden", "not-in-force", "database", "failed"]
  );
  add!(
    "GET", "/users/{user}/devices", "accountDevices", "Account security",
    "The account's devices standing, the one `Session-Id` names marked; the holder's.",
    params: vec![string_path("user"), owner_key(), session_id(false)], body: None,
    answers: vec![(200, json_answer::<Devices>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"]
  );
  add!(
    "POST", "/users/{user}/devices/others", "endOtherDevices", "Account security",
    "Ends every other session of the account and sets a fresh one for the caller's on the answer; the holder's.",
    params: vec![string_path("user"), owner_key(), session_id(true), real_ip(), user_agent()], body: None,
    answers: vec![(200, json_answer::<Empty>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "no-session", "forbidden", "not-in-force", "database", "failed"]
  );
  add!(
    "DELETE", "/users/{user}/devices/{device}", "endDevice", "Account security",
    "Ends one session of the account; the holder's.",
    params: vec![string_path("user"), integer_path("device"), owner_key()], body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"]
  );
  add!(
    "GET", "/users/{user}/sign-ins", "signInTries", "Account security",
    "The account's newest 50 sign-ins tried; the holder's or the administrator's.",
    params: vec![string_path("user"), owner_key()], body: None,
    answers: vec![(200, json_answer::<SignInTries>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-in-force", "database", "failed"]
  );
  add!(
    "PUT", "/users/{user}/enabled", "setAccountEnabled", "Account security",
    "Disables an account, ending its sessions, or enables it again; the administrator's.",
    params: vec![string_path("user"), owner_key()], body: Some(json!(generator.subschema_for::<EnabledAsk>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "unauthorized", "forbidden", "own-account", "left", "not-found", "not-in-force", "database", "failed"]
  );
  add!(
    "GET",
    "/users/{user}/removal",
    "accountRemoval",
    "Permanent delete",
    "What deleting an account for good would take now, changing nothing: who it is, whether it has left, the refusal that would stop it or none, and the count of each kind of row; for a platform administrator.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<AccountRemoval>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "DELETE",
    "/users/{user}",
    "removeAccount",
    "Permanent delete",
    "An account marked left deleted for good with every row of it and its secret space, the units' results kept in the removal record; for a platform administrator.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(generator.subschema_for::<RemovalAsk>())),
    answers: vec![(200, json_answer::<Removed>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "own-account", "last-administrator", "not-left", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/units/{unit}/removal",
    "unitRemoval",
    "Permanent delete",
    "What deleting a unit and every unit under it for good would take now, changing nothing: the subtree the deepest first, the people standing in it, the refusal that would stop it or none, and the count of each kind of row; for a platform administrator, or a head of an open unit strictly above it.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<UnitRemoval>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "DELETE",
    "/units/{unit}",
    "removeUnit",
    "Permanent delete",
    "A unit and every unit under it deleted for good with every row of them and their secret spaces, the units' results kept in the removal record; for a platform administrator, or a head of an open unit strictly above it where nobody stands in the subtree.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(generator.subschema_for::<RemovalAsk>())),
    answers: vec![(200, json_answer::<Removed>(&mut generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "unit-holds-administrator", "unit-holds-people", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "GET",
    "/removals",
    "removals",
    "Permanent delete",
    "Every removal record, the newest first, at most 200; for a platform administrator.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Removals>(&mut generator))],
    codes: vec!["unauthorized", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    "DELETE",
    "/sumida/auth/session",
    "signOut",
    "Sessions",
    "Ends the session this request arrives on.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<Empty>(&mut generator))],
    codes: vec!["unauthorized"],
    refusal: Refusal::Session,
    security: cookie()
  );
  add!(
    "GET",
    "/sumida/me",
    "me",
    "Sessions",
    "The account behind a session.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<Session>(&mut generator))],
    codes: vec!["unauthorized"],
    refusal: Refusal::Session,
    security: cookie()
  );

  let schemas: Map<String, Value> = generator.take_definitions(true);

  json!({
    "openapi": "3.1.0",
    "info": {
      "title": "bmo-web-server",
      "version": env!("CARGO_PKG_VERSION"),
      "description": DESCRIPTION,
    },
    "x-layer": "downstream",
    "x-stage": 9,
    "paths": paths,
    "components": {
      "schemas": schemas,
      "securitySchemes": {
        "bearerAuth": { "type": "http", "scheme": "bearer" },
        "session": { "type": "apiKey", "in": "cookie", "name": "bmo.sid" },
      },
    },
  })
}

/// The document as `docs/openapi.json` keeps it: pretty, ending in a line break, its object
/// members in name order. The order is written here rather than left to the JSON map, whose entries follow
/// whatever order the building's features give it, so the kept document is one text however the crate is
/// built.
pub fn openapi_json() -> String {
  let mut written = serde_json::to_string_pretty(&sorted(openapi())).expect("the document is JSON");

  written.push('\n');
  written
}

// A document with every object's members in name order, arrays standing as they are.
fn sorted(value: Value) -> Value {
  match value {
    Value::Object(held) => {
      let mut names: Vec<(String, Value)> =
        held.into_iter().map(|(name, member)| (name, sorted(member))).collect();

      names.sort_by(|one, other| one.0.cmp(&other.0));

      Value::Object(names.into_iter().collect())
    }
    Value::Array(members) => Value::Array(members.into_iter().map(sorted).collect()),
    other => other,
  }
}
