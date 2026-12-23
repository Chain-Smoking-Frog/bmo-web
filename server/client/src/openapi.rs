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

/// What the routes are written into: the schemas they name, the two refusal shapes and the paths.
struct Document {
  generator: SchemaGenerator,
  wire: Schema,
  session: Schema,
  paths: BTreeMap<String, Value>,
}

impl Document {
  fn put(&mut self, path: &str, method: &str, route: Route) {
    let operation = route.operation(&self.wire, &self.session);
    let entry = self.paths.entry(path.to_owned()).or_insert_with(|| json!({}));
    entry[method.to_lowercase()] = operation;
  }
}

fn bearer() -> Value {
  json!([{ "bearerAuth": [] }])
}

fn cookie() -> Value {
  json!([{ "session": [] }])
}

fn open() -> Value {
  json!([])
}

macro_rules! add {
  (
    $document:ident, $method:literal, $path:literal, $id:literal, $tag:literal, $summary:literal,
    params: $params:expr, body: $body:expr, answers: $answers:expr, codes: $codes:expr
  ) => {{
    add!(
      $document, $method, $path, $id, $tag, $summary,
      params: $params, body: $body, answers: $answers, codes: $codes,
      refusal: Refusal::Wire, security: Value::Null
    )
  }};
  (
    $document:ident, $method:literal, $path:literal, $id:literal, $tag:literal, $summary:literal,
    params: $params:expr, body: $body:expr, answers: $answers:expr, codes: $codes:expr,
    refusal: $refusal:expr, security: $security:expr
  ) => {{
    add!(
      $document, $method, $path, $id, $tag, $summary,
      params: $params, body: $body, media: "application/json", answers: $answers, codes: $codes,
      refusal: $refusal, security: $security
    )
  }};
  (
    $document:ident, $method:literal, $path:literal, $id:literal, $tag:literal, $summary:literal,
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
    $document.put($path, $method, route);
  }};
}

mod invitations;
mod organisation;
mod people;
mod secrets;
mod security;
mod supply;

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
  let mut document = Document {
    generator,
    wire,
    session,
    paths: BTreeMap::new(),
  };

  add!(
    document,
    "GET",
    "/health",
    "health",
    "Health",
    "Whether the service is up, its version, and whether the account model is in force.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<Health>(&mut document.generator))],
    codes: vec![],
    refusal: Refusal::Wire,
    security: open()
  );
  add!(
    document,
    "POST",
    "/words/render",
    "renderLine",
    "Fixed lines",
    "One fixed line, rendered in the room's language from the server's pack.",
    params: vec![],
    body: render_body(&mut document.generator),
    answers: vec![(200, json_answer::<Rendered>(&mut document.generator))],
    codes: vec!["bad-request", "not-found", "unknown-language", "unknown-code", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  invitations::add(&mut document);
  organisation::add(&mut document);
  people::add(&mut document);
  secrets::add(&mut document);
  security::add(&mut document);
  supply::add(&mut document);

  let schemas: Map<String, Value> = document.generator.take_definitions(true);

  json!({
    "openapi": "3.1.0",
    "info": {
      "title": "bmo-web-server",
      "version": env!("CARGO_PKG_VERSION"),
      "description": DESCRIPTION,
    },
    "x-layer": "downstream",
    "x-stage": 9,
    "paths": document.paths,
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
