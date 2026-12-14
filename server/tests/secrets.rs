//! The secret store (docs/accounts.md, 「The secret store」; docs/boundary.md, 「The secret store」) as the front of
//! bmo-secret, which stands in on loopback for the tests: whose space a call reaches, and the key that space is
//! asked under; the names and bodies refused before the store is asked, and what the store refuses answered in its
//! place; the kind read off the keys the store reports, and no key reported to the console; a base64 value written as
//! the bytes it decodes to; and that no answer and no refusal carries a value.

use crate::support;

use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use bmo_web_client::ChainDelegation;
use bmo_web_server::chain::Link;
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::secrets::{self, Space, named};
use bmo_web_server::users::{set_sign_in, user_for_sender};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sumida::api::authz::Authz;
use sumida::api::authz::write::{SubjectKey, TupleFilter};
use support::secret_store::{KEY, Secrets};
use support::{Scratch, console_hash};
use tower::ServiceExt;

const VALUE: &str = "the value itself, never answered";
const OTHER_VALUE: &str = "the next value, never answered either";
/// The sender a member's user is made for.
const MEMBER: i64 = 777;

/// A database the move has run on, with the console's one account, the platform administrator, and a member
/// linked to a sender.
async fn moved() -> (Scratch, i32, i32) {
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;

  let moved = run_move(scratch.db(), MoveAsk::default()).await.unwrap();
  let boss = moved.administrator.expect("the move names the platform administrator");
  let member = user_for_sender(scratch.db(), MEMBER).await.unwrap();

  (scratch, boss, member)
}

/// The store's routes as the server mounts them, on a database the move has run on and on a store standing in,
/// with the administrator's user and a member's. The token and the model's gate in front of them are the server's
/// own, held by the routes' tests.
struct Stood {
  scratch: Scratch,
  store: Secrets,
  app: Router,
  boss: i32,
  member: i32,
}

async fn stood() -> Stood {
  let (scratch, boss, member) = moved().await;
  let store = Secrets::standing().await;
  let app = secrets::routes().with_state(scratch.service.clone().calling_secrets(store.client()));

  Stood {
    scratch,
    store,
    app,
    boss,
    member,
  }
}

/// A request with the token and, where one is given, the user the console hands on, and the status and the body's
/// text it is answered with.
async fn asked(
  app: &Router,
  method: Method,
  path: &str,
  body: Option<String>,
  key: Option<i32>,
) -> (StatusCode, String) {
  let mut request = Request::builder().method(method).uri(path).header("x-real-ip", "127.0.0.1");

  if let Some(key) = key {
    request = request.header("owner-key", key.to_string());
  }

  let request = match body {
    Some(body) => request.header(header::CONTENT_TYPE, "application/json").body(Body::from(body)).unwrap(),
    None => request.body(Body::empty()).unwrap(),
  };
  let answer = app.clone().oneshot(request).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();

  (status, String::from_utf8(bytes.to_vec()).unwrap())
}

fn read(text: &str) -> Value {
  serde_json::from_str(text).unwrap()
}

/// The names of the listed secrets, in the order they are answered.
fn names(listed: &str) -> Vec<String> {
  read(listed)["secrets"]
    .as_array()
    .unwrap()
    .iter()
    .map(|secret| secret["name"].as_str().unwrap().to_owned())
    .collect()
}

/// Every call the store stood-in answered: its method and the path it arrived on.
fn called(store: &Secrets) -> Vec<String> {
  store.calls().into_iter().map(|(method, path)| format!("{method} {path}")).collect()
}

/// The field names one answer object carries, in their own order.
fn fields(said: &Value) -> String {
  let mut keys: Vec<&String> = said.as_object().unwrap().keys().collect();

  keys.sort();
  keys.into_iter().map(String::as_str).collect::<Vec<_>>().join(",")
}

#[test]
fn a_name_other_than_a_plain_file_name_is_refused_without_repeating_it() {
  for name in [
    "",
    ".hidden",
    "..",
    "a/b",
    "../web.toml",
    "with space",
    "a.previous",
    "caf\u{e9}",
    &"x".repeat(201),
  ] {
    let refused = named(name).unwrap_err();

    assert_eq!(refused.status, StatusCode::BAD_REQUEST, "{name}");
    assert_eq!(refused.code, "bad-name", "{name}");
    assert!(name.is_empty() || !refused.detail.contains(name), "{name}: {}", refused.detail);
  }

  for name in ["web.toml", "OPENROUTER_API_KEY", "a-b_c.d", &"x".repeat(200)] {
    named(name).unwrap();
  }
}

#[tokio::test]
async fn the_routes_write_list_and_delete_and_no_answer_carries_a_value() {
  let stood = stood().await;
  let ask = json!({ "value": VALUE }).to_string();
  let named = format!("/users/{}/secrets/agent-a.token", stood.boss);

  let (status, made) = asked(&stood.app, Method::PUT, &named, Some(ask.clone()), Some(stood.boss)).await;

  assert_eq!(status, StatusCode::CREATED, "{made}");
  assert!(!made.contains(VALUE));

  let made = read(&made);
  // The answer's fields, by their names in their own order, not by the order the map happens to write them.
  assert_eq!(fields(&made), "bytes,changedAt,name");
  assert_eq!(made["name"], "agent-a.token");
  assert_eq!(made["bytes"], VALUE.len());
  assert_eq!(stood.store.text_held("root", "agent-a.token").as_deref(), Some(VALUE));

  let (status, again) = asked(&stood.app, Method::PUT, &named, Some(ask), Some(stood.boss)).await;

  assert_eq!(status, StatusCode::CONFLICT);
  assert_eq!(read(&again)["code"], "secret-exists");
  assert!(!again.contains(VALUE));

  let replace = json!({ "value": OTHER_VALUE, "replace": true }).to_string();
  let (status, replaced) = asked(&stood.app, Method::PUT, &named, Some(replace), Some(stood.boss)).await;

  assert_eq!(status, StatusCode::OK, "{replaced}");
  assert!(!replaced.contains(OTHER_VALUE));
  assert_eq!(read(&replaced)["bytes"], OTHER_VALUE.len());
  // The value the name held stays behind at the store, under the name with its suffix.
  assert_eq!(stood.store.text_held("root", "agent-a.token.previous").as_deref(), Some(VALUE));

  let (status, listed) = asked(
    &stood.app,
    Method::GET,
    &format!("/users/{}/secrets", stood.boss),
    None,
    Some(stood.boss),
  )
  .await;

  assert_eq!(status, StatusCode::OK);
  assert!(!listed.contains(VALUE) && !listed.contains(OTHER_VALUE));
  assert_eq!(
    read(&listed),
    json!({ "secrets": [{ "name": "agent-a.token", "bytes": OTHER_VALUE.len(), "changedAt": read(&replaced)["changedAt"] }] })
  );

  let (status, _) = asked(&stood.app, Method::DELETE, &named, None, Some(stood.boss)).await;

  assert_eq!(status, StatusCode::NO_CONTENT);
  assert_eq!(stood.store.text_held("root", "agent-a.token.previous").as_deref(), Some(OTHER_VALUE));

  let (status, gone) = asked(&stood.app, Method::DELETE, &named, None, Some(stood.boss)).await;

  assert_eq!(status, StatusCode::NOT_FOUND);
  assert_eq!(read(&gone)["code"], "not-found");
}

// Each space is the store's own space, asked under the key this service chooses for it: the store's folder for the
// platform's, `users/<user>` for a person's and `units/<unit>` for a unit's, the `/` between the parts of a key
// travelling as `%2F` (docs/accounts.md, 「The secret store」; bmo-secret's `docs/api.md`, 「Wire format」).
#[tokio::test]
async fn each_space_is_asked_under_its_own_key_with_the_parts_percent_encoded() {
  let stood = stood().await;
  let (_, team, head) = company(&stood.scratch, "k").await;
  let ask = json!({ "value": VALUE }).to_string();
  let member = stood.member.to_string();

  for (path, key) in [
    (format!("/users/{}/secrets/platform.key", stood.boss), stood.boss),
    (format!("/users/{member}/secrets/own.key"), stood.member),
    (format!("/units/{team}/secrets/unit.key"), head),
  ] {
    let (status, said) = asked(&stood.app, Method::PUT, &path, Some(ask.clone()), Some(key)).await;

    assert_eq!(status, StatusCode::CREATED, "{path}: {said}");
  }

  let called = called(&stood.store);

  assert!(called.contains(&"PUT /spaces/root/secrets/platform.key".to_string()), "{called:#?}");
  assert!(
    called.contains(&format!("PUT /spaces/users%2F{member}/secrets/own.key")),
    "a person's key travels as one segment: {called:#?}"
  );
  assert!(
    called.contains(&format!("PUT /spaces/units%2F{team}/secrets/unit.key")),
    "a unit's key travels as one segment: {called:#?}"
  );

  // And each key opened the space it names, no other.
  assert_eq!(stood.store.text_held("root", "platform.key").as_deref(), Some(VALUE));
  assert_eq!(stood.store.text_held(&format!("users/{member}"), "own.key").as_deref(), Some(VALUE));
  assert_eq!(stood.store.text_held(&format!("units/{team}"), "unit.key").as_deref(), Some(VALUE));
  assert_eq!(stood.store.holds("users/1"), 0);

  let (_, listed) = asked(
    &stood.app,
    Method::GET,
    &format!("/users/{}/secrets", stood.member),
    None,
    Some(stood.member),
  )
  .await;

  assert_eq!(names(&listed), ["own.key"], "a person lists their own space alone");
}

#[tokio::test]
async fn the_list_names_the_kind_each_file_reads_as_and_answers_no_key_or_value() {
  let stood = stood().await;
  let card = "CARD_NUMBER=4111111111111111\nCARD_EXPIRY=12/30\nCARD_CVC=123\nCARD_HOLDER_NAME=tester\n";
  let files = [
    ("card", card.to_owned()),
    (
      "card-reordered",
      "CARD_CVC=123\nCARD_HOLDER_NAME=tester\nCARD_EXPIRY=12/30\nCARD_NUMBER=4111\n".to_owned(),
    ),
    (
      "delivery",
      "RECIPIENT=tester\nPHONE=010\nPOSTAL_CODE=12345\nADDRESS=one street\n".to_owned(),
    ),
    (
      "card-lacking",
      "CARD_NUMBER=4111\nCARD_EXPIRY=12/30\nCARD_HOLDER_NAME=tester\n".to_owned(),
    ),
    ("card-and-more", format!("{card}EXTRA=1\n")),
    ("card-twice", format!("{card}CARD_CVC=456\n")),
    ("one-value", "CARD_NUMBER=4111".to_owned()),
    ("not-lines", format!("{card}a line with no equals\n")),
    (
      "too-large",
      format!(
        "CARD_NUMBER=4111\nCARD_EXPIRY=12/30\nCARD_CVC=123\nCARD_HOLDER_NAME={}\n",
        "n".repeat(16 * 1024)
      ),
    ),
  ];

  for (name, value) in &files {
    let ask = json!({ "value": value }).to_string();
    let (status, said) = asked(
      &stood.app,
      Method::PUT,
      &format!("/users/{}/secrets/{name}", stood.boss),
      Some(ask),
      Some(stood.boss),
    )
    .await;

    assert_eq!(status, StatusCode::CREATED, "{name}: {said}");
  }

  let (status, listed) = asked(
    &stood.app,
    Method::GET,
    &format!("/users/{}/secrets", stood.boss),
    None,
    Some(stood.boss),
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{listed}");
  assert!(!listed.contains("4111") && !listed.contains("tester"), "{listed}");

  let secrets = read(&listed)["secrets"].as_array().unwrap().clone();
  let kind = |name: &str| {
    secrets
      .iter()
      .find(|secret| secret["name"] == name)
      .unwrap()
      .get("kind")
      .cloned()
      .unwrap_or(Value::Null)
  };

  assert_eq!(kind("card"), "card");
  assert_eq!(kind("card-reordered"), "card");
  assert_eq!(kind("delivery"), "delivery-address");

  for name in ["card-lacking", "card-and-more", "card-twice", "one-value", "not-lines", "too-large"] {
    assert_eq!(kind(name), Value::Null, "{name}");
  }

  // The keys the store reported are read a kind off and never answered: a secret stands as its name, its size, its
  // time and, where one is read, its kind.
  for secret in &secrets {
    assert!(
      ["bytes,changedAt,name", "bytes,changedAt,kind,name"].contains(&fields(secret).as_str()),
      "{secret}"
    );
  }
}

#[tokio::test]
async fn a_member_writes_into_their_own_space_and_neither_lists_the_other_s() {
  let stood = stood().await;
  let ask = json!({ "value": VALUE }).to_string();
  let member = stood.member.to_string();
  let (status, made) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{}/secrets/own.token", stood.member),
    Some(ask),
    Some(stood.member),
  )
  .await;

  assert_eq!(status, StatusCode::CREATED, "{made}");
  assert_eq!(stood.store.text_held(&format!("users/{member}"), "own.token").as_deref(), Some(VALUE));
  assert!(!stood.store.stands("root"), "the platform's space holds nothing of a member's write");

  let (_, theirs) = asked(
    &stood.app,
    Method::GET,
    &format!("/users/{}/secrets", stood.member),
    None,
    Some(stood.member),
  )
  .await;
  let (_, deployment) = asked(
    &stood.app,
    Method::GET,
    &format!("/users/{}/secrets", stood.boss),
    None,
    Some(stood.boss),
  )
  .await;

  assert_eq!(read(&theirs)["secrets"][0]["name"], "own.token");
  assert_eq!(read(&deployment), json!({ "secrets": [] }));
}

// "A call that says `own` takes the person's own folder whatever their standing" (docs/accounts.md, 「The secret
// store」): a platform administrator's messenger sign-in stands in `users/<user>/`, where a chat service reads it, and
// the platform's space neither holds nor lists it.
#[tokio::test]
async fn own_takes_an_administrator_s_own_folder_and_the_platform_s_space_holds_none_of_it() {
  let stood = stood().await;
  let boss = stood.boss.to_string();
  let ask = json!({ "value": "login=someone\n", "fields": true }).to_string();
  let named = format!("/users/{boss}/secrets/chat-sign-in?own=true");
  let (status, made) = asked(&stood.app, Method::PUT, &named, Some(ask), Some(stood.boss)).await;

  assert_eq!(status, StatusCode::CREATED, "{made}");
  assert_eq!(
    stood.store.text_held(&format!("users/{boss}"), "chat-sign-in").as_deref(),
    Some("login=someone\n")
  );
  assert!(called(&stood.store).contains(&format!("PUT /spaces/users%2F{boss}/secrets/chat-sign-in")));
  assert!(!stood.store.stands("root"));

  let (_, own) = asked(
    &stood.app,
    Method::GET,
    &format!("/users/{boss}/secrets?own=true"),
    None,
    Some(stood.boss),
  )
  .await;
  let (_, platform) =
    asked(&stood.app, Method::GET, &format!("/users/{boss}/secrets"), None, Some(stood.boss)).await;

  assert_eq!(read(&own)["secrets"][0]["name"], "chat-sign-in");
  assert_eq!(read(&platform), json!({ "secrets": [] }));

  let (status, _) = asked(&stood.app, Method::DELETE, &named, None, Some(stood.boss)).await;

  assert_eq!(status, StatusCode::NO_CONTENT);
  assert_eq!(stood.store.text_held(&format!("users/{boss}"), "chat-sign-in"), None);

  let (status, _) = asked(
    &stood.app,
    Method::GET,
    &format!("/users/{boss}/secrets?own=maybe"),
    None,
    Some(stood.boss),
  )
  .await;

  assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn every_platform_administrator_holds_the_platform_s_space_while_they_are_one() {
  let stood = stood().await;
  let second = set_sign_in(stood.scratch.db(), "second-administrator", "the password", true)
    .await
    .unwrap()
    .user;
  let ask = json!({ "value": VALUE }).to_string();

  // The move's administrator writes; the administrator the account command made reads the same names and writes
  // beside them, into the folder every unit reads.
  let (status, _) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{}/secrets/agent-a.token", stood.boss),
    Some(ask.clone()),
    Some(stood.boss),
  )
  .await;

  assert_eq!(status, StatusCode::CREATED);

  let (status, made) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{second}/secrets/agent-b.token"),
    Some(ask.clone()),
    Some(second),
  )
  .await;

  assert_eq!(status, StatusCode::CREATED, "{made}");
  assert_eq!(stood.store.text_held("root", "agent-b.token").as_deref(), Some(VALUE));
  assert!(!stood.store.stands(&format!("users/{second}")));

  let (_, theirs) =
    asked(&stood.app, Method::GET, &format!("/users/{second}/secrets"), None, Some(second)).await;
  let (_, moved) = asked(
    &stood.app,
    Method::GET,
    &format!("/users/{}/secrets", stood.boss),
    None,
    Some(stood.boss),
  )
  .await;

  assert_eq!(names(&theirs), ["agent-a.token", "agent-b.token"]);
  assert_eq!(names(&moved), names(&theirs));

  // Each still names only themselves.
  let (status, _) =
    asked(&stood.app, Method::GET, &format!("/users/{}/secrets", stood.boss), None, Some(second)).await;

  assert_eq!(status, StatusCode::FORBIDDEN);

  // The standing taken away, the next call writes into their own folder, and the platform's names are no longer theirs.
  Authz::revoke_unchecked(
    TupleFilter::object("platform", "root")
      .relations(&["admin"])
      .subject(SubjectKey::user(second)),
    stood.scratch.db(),
  )
  .await
  .unwrap();

  let (status, _) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{second}/secrets/own.token"),
    Some(ask),
    Some(second),
  )
  .await;

  assert_eq!(status, StatusCode::CREATED);
  assert_eq!(stood.store.text_held(&format!("users/{second}"), "own.token").as_deref(), Some(VALUE));
  assert_eq!(stood.store.text_held("root", "own.token"), None);

  let (_, own) =
    asked(&stood.app, Method::GET, &format!("/users/{second}/secrets"), None, Some(second)).await;

  assert_eq!(names(&own), ["own.token"]);
}

#[tokio::test]
async fn a_key_other_than_the_space_s_user_is_refused_before_the_store_is_asked() {
  let stood = stood().await;
  let ask = json!({ "value": VALUE }).to_string();

  // The administrator into a member's space, a member into the administrator's, and a call naming nobody.
  for (space, key) in
    [(stood.member, Some(stood.boss)), (stood.boss, Some(stood.member)), (stood.boss, None)]
  {
    for (method, path, body) in [
      (Method::GET, format!("/users/{space}/secrets"), None),
      (Method::PUT, format!("/users/{space}/secrets/agent-a.token"), Some(ask.clone())),
      (Method::DELETE, format!("/users/{space}/secrets/agent-a.token"), None),
    ] {
      let (status, said) = asked(&stood.app, method.clone(), &path, body, key).await;

      assert_eq!(status, StatusCode::FORBIDDEN, "{method} {path} as {key:?}");
      assert_eq!(read(&said)["code"], "forbidden");
    }
  }

  let (status, _) = asked(&stood.app, Method::GET, "/users/987654/secrets", None, Some(987_654)).await;

  assert_eq!(status, StatusCode::NOT_FOUND);
  // Nothing was read or written anywhere: every call was refused before the store was reached.
  assert!(stood.store.calls().is_empty(), "{:#?}", called(&stood.store));
}

#[tokio::test]
async fn a_body_or_a_name_that_does_not_read_is_refused_without_repeating_what_was_sent() {
  let stood = stood().await;
  let named = format!("/users/{}/secrets/agent-a.token", stood.boss);

  for body in [
    json!({ "value": 9_876_543_210_u64 }).to_string(),
    json!({ "value": [VALUE] }).to_string(),
    json!({ "secret": VALUE }).to_string(),
    format!("{{\"value\": \"{VALUE}"),
  ] {
    let (status, said) = asked(&stood.app, Method::PUT, &named, Some(body), Some(stood.boss)).await;

    assert_eq!(status, StatusCode::BAD_REQUEST, "{said}");
    assert_eq!(read(&said)["code"], "bad-request");
    assert!(!said.contains(VALUE) && !said.contains("9876543210"), "{said}");
  }

  let ask = json!({ "value": VALUE }).to_string();

  for name in [".hidden", "a.previous", "a%2Fb", "..%2Fweb.toml", "users"] {
    let path = format!("/users/{}/secrets/{name}", stood.boss);
    let (status, said) = asked(&stood.app, Method::PUT, &path, Some(ask.clone()), Some(stood.boss)).await;

    assert_eq!(status, StatusCode::BAD_REQUEST, "{path}: {said}");
    assert_eq!(read(&said)["code"], "bad-name");
  }

  let (status, said) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{}/secrets/empty", stood.boss),
    Some(json!({ "value": "" }).to_string()),
    Some(stood.boss),
  )
  .await;

  assert_eq!(status, StatusCode::BAD_REQUEST);
  assert_eq!(read(&said)["code"], "empty-value");

  // None of those names ever reached the store: each was refused here, before a call was made.
  for call in called(&stood.store) {
    assert!(!call.ends_with("/.hidden") && !call.ends_with("/a.previous"), "{call}");
    assert!(!call.ends_with("/users") && !call.ends_with("/agent-a.token"), "{call}");
    assert!(!call.contains("%2E") && !call.contains("%2F"), "{call}");
  }

  // The empty value alone got as far as the store, which is what refuses it.
  assert!(
    called(&stood.store).contains(&"PUT /spaces/root/secrets/empty".to_string()),
    "{:#?}",
    called(&stood.store)
  );
  assert_eq!(stood.store.text_held("root", "empty"), None);
}

#[tokio::test]
async fn a_base64_value_is_written_as_the_bytes_it_decodes_to_and_one_that_does_not_decode_is_refused() {
  let stood = stood().await;
  // Bytes no UTF-8 text holds, as a key file or an archive carries them.
  let bytes = [0x00, 0xff, 0xfe, 0x80, b'\n', 0xc3];
  let ask = json!({ "value": STANDARD.encode(bytes), "encoding": "base64" }).to_string();
  let (status, made) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{}/secrets/agent-a.key", stood.boss),
    Some(ask),
    Some(stood.boss),
  )
  .await;

  assert_eq!(status, StatusCode::CREATED, "{made}");
  assert_eq!(read(&made)["bytes"], bytes.len());
  assert_eq!(stood.store.bytes_held("root", "agent-a.key").as_deref(), Some(&bytes[..]));

  let undecodable = "not base64, and never answered!";
  let ask = json!({ "value": undecodable, "encoding": "base64" }).to_string();
  let (status, said) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{}/secrets/agent-b.key", stood.boss),
    Some(ask),
    Some(stood.boss),
  )
  .await;

  assert_eq!(status, StatusCode::BAD_REQUEST);
  assert_eq!(read(&said)["code"], "bad-value");
  assert!(!said.contains(undecodable), "{said}");
  assert_eq!(stood.store.bytes_held("root", "agent-b.key"), None);
}

/// A server whose settings name no secret service, on a database the move has run on.
async fn no_store() -> (Scratch, Router, i32) {
  let (scratch, boss, _) = moved().await;
  let app = secrets::routes().with_state(scratch.service.clone());

  (scratch, app, boss)
}

#[tokio::test]
async fn a_server_whose_settings_name_no_secret_service_says_so() {
  let (scratch, app, boss) = no_store().await;

  for (method, path, body) in [
    (Method::GET, format!("/users/{boss}/secrets"), None),
    (
      Method::PUT,
      format!("/users/{boss}/secrets/agent-a.token"),
      Some(json!({ "value": VALUE }).to_string()),
    ),
    (Method::DELETE, format!("/users/{boss}/secrets/agent-a.token"), None),
  ] {
    let (status, said) = asked(&app, method.clone(), &path, body, Some(boss)).await;

    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE, "{method} {path}: {said}");
    assert_eq!(read(&said)["code"], "no-secret-store", "{said}");
    assert!(!said.contains(VALUE), "{said}");
  }

  // A unit's routes answer the same, once its holder has been let through the guard.
  let (_, team, head) = company(&scratch, "n").await;
  let (status, said) = asked(&app, Method::GET, &format!("/units/{team}/secrets"), None, Some(head)).await;

  assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE, "{said}");
  assert_eq!(read(&said)["code"], "no-secret-store");
}

// What the store refuses for the call is answered to the caller under the store's own code and status, and what it
// refuses for its own bearer is this service's failure to reach it, never the caller's (`docs/boundary.md`,
// 「The secret store」).
#[tokio::test]
async fn what_the_store_refuses_is_answered_in_its_place_and_its_own_failure_is_the_call_s() {
  let stood = stood().await;
  // A `fields` write of bytes that are no text is refused by the store, which lays the lines over what stands.
  let bytes = [0x00, 0xff, 0xfe, 0x80];
  let ask = json!({ "value": STANDARD.encode(bytes), "encoding": "base64", "fields": true }).to_string();
  let (status, said) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{}/secrets/chat-sign-in", stood.boss),
    Some(ask),
    Some(stood.boss),
  )
  .await;

  assert_eq!(status, StatusCode::BAD_REQUEST, "{said}");
  assert_eq!(read(&said)["code"], "not-text");

  // A store that takes another bearer answers the call nothing, and that is no caller's refusal.
  let (scratch, boss, _) = moved().await;
  let refused = Secrets::standing().await;
  let app = secrets::routes().with_state(scratch.service.clone().calling_secrets(refused.refused_client()));
  let (status, said) = asked(&app, Method::GET, &format!("/users/{boss}/secrets"), None, Some(boss)).await;

  assert_eq!(status, StatusCode::BAD_GATEWAY, "{said}");
  assert_eq!(read(&said)["code"], "upstream-failed");
}

// The platform's space is the store's own folder, which no removal takes: the front refuses it before the store is
// asked, so the store's own refusal of its root never reaches a caller (docs/accounts.md, 「Deleting an account for
// good」).
#[tokio::test]
async fn the_platform_s_space_is_neither_counted_nor_removed_at_the_store() {
  let store = Secrets::standing().await;
  let client = store.client();

  for refused in [
    client.files_in(Space::Administrator).await,
    client.remove_space(Space::Administrator).await,
  ] {
    let refused = refused.expect_err("the platform's space is no space a removal reaches");

    assert_eq!(refused.status, StatusCode::FORBIDDEN);
    assert_eq!(refused.code, "forbidden");
  }

  assert!(store.calls().is_empty());
}

/// A company with a team under it, in the database the move has run on, and a person standing in the team who heads
/// the company, by sumida's `manager` on it.
async fn company(scratch: &Scratch, name: &str) -> (i32, i32, i32) {
  let unit = |name: String, parent: Option<i32>| async move {
    bmo_web_server::one(
      scratch.db(),
      r#"INSERT INTO "organizations" ("name", "parent_id") VALUES ($1, $2) RETURNING "id"::integer AS "id""#,
      vec![name.into(), parent.into()],
    )
    .await
    .unwrap()
    .unwrap()
    .try_get::<i32>("", "id")
    .unwrap()
  };
  let company = unit(format!("{name}-company"), None).await;
  let team = unit(format!("{name}-team"), Some(company)).await;
  let head = set_sign_in(scratch.db(), &format!("{name}-head"), "the password", false)
    .await
    .unwrap()
    .user;

  scratch
    .run(
      r#"UPDATE "users" SET "organization_id" = $1 WHERE "id" = $2"#,
      vec![team.into(), head.into()],
    )
    .await;
  bmo_web_server::units::grant_head(scratch.db(), company, head, None).await.unwrap();

  (company, team, head)
}

// A unit's space is its heads' (docs/accounts.md, 「The secret store」): a head of the unit or of one above it lists,
// writes and empties it, and a member of its company who heads none of it is refused before anything is written.
#[tokio::test]
async fn a_unit_s_space_is_its_heads_and_refused_to_a_member_of_its_company() {
  let stood = stood().await;
  let (_, team, head) = company(&stood.scratch, "a").await;
  let member = set_sign_in(stood.scratch.db(), "a-member", "the password", false).await.unwrap().user;

  stood
    .scratch
    .run(
      r#"UPDATE "users" SET "organization_id" = $1 WHERE "id" = $2"#,
      vec![team.into(), member.into()],
    )
    .await;

  let ask = json!({ "value": VALUE }).to_string();
  let named = format!("/units/{team}/secrets/team.key");
  let (refused, said) = asked(&stood.app, Method::PUT, &named, Some(ask.clone()), Some(member)).await;

  assert_eq!(refused, StatusCode::FORBIDDEN, "{said}");
  assert!(!stood.store.stands("root"));

  let (status, made) = asked(&stood.app, Method::PUT, &named, Some(ask), Some(head)).await;

  assert_eq!(status, StatusCode::CREATED, "{made}");
  assert!(!made.contains(VALUE));
  assert_eq!(stood.store.text_held(&format!("units/{team}"), "team.key").as_deref(), Some(VALUE));

  let (_, listed) =
    asked(&stood.app, Method::GET, &format!("/units/{team}/secrets"), None, Some(head)).await;

  assert_eq!(read(&listed)["secrets"][0]["name"], "team.key");
  assert_eq!(
    asked(&stood.app, Method::DELETE, &named, None, Some(head)).await.0,
    StatusCode::NO_CONTENT
  );
  assert_eq!(stood.store.text_held(&format!("units/{team}"), "team.key"), None);
}

// "A platform administrator holds every unit's" (docs/accounts.md, 「The secret store」): another company's unit's
// space is listed, written and emptied by him, heading none of it.
#[tokio::test]
async fn the_administrator_reaches_another_company_s_unit_space_without_heading_it() {
  let stood = stood().await;
  let (_, team, head) = company(&stood.scratch, "b").await;
  let listed = format!("/units/{team}/secrets");
  let named = format!("{listed}/team.key");
  let kept = format!("units/{team}");
  let ask = |value: &str, replace: bool| Some(json!({ "value": value, "replace": replace }).to_string());

  assert_eq!(
    asked(&stood.app, Method::PUT, &named, ask(VALUE, false), Some(head)).await.0,
    StatusCode::CREATED
  );

  let (status, said) = asked(&stood.app, Method::GET, &listed, None, Some(stood.boss)).await;

  assert_eq!((status, read(&said)["secrets"][0]["name"].clone()), (StatusCode::OK, json!("team.key")));
  assert_eq!(
    asked(&stood.app, Method::PUT, &named, ask(OTHER_VALUE, true), Some(stood.boss)).await.0,
    StatusCode::OK
  );
  assert_eq!(stood.store.text_held(&kept, "team.key").as_deref(), Some(OTHER_VALUE));
  assert_eq!(
    asked(&stood.app, Method::DELETE, &named, None, Some(stood.boss)).await.0,
    StatusCode::NO_CONTENT
  );
}

// A unit's space is held by the chain's own rule for `secret.kinds` (docs/accounts.md, 「Who changes a link」): a
// company locking the kind withholds every unit below it from their heads, and lifting the lock gives it back.
#[tokio::test]
async fn a_lock_on_secret_kinds_above_a_unit_withholds_its_space_from_its_heads() {
  let stood = stood().await;
  let (company, team, head) = company(&stood.scratch, "c").await;
  let listed = format!("/units/{team}/secrets");
  let kind = bmo_web_server::secret_kinds::chain_kind(Vec::new());
  let delegate = |delegation: ChainDelegation| {
    bmo_web_server::chain::put_delegation(
      stood.scratch.db(),
      &kind,
      Link::Unit(company),
      delegation,
      Some(head),
    )
  };

  delegate(ChainDelegation::Lock).await.unwrap();

  let (status, said) = asked(&stood.app, Method::GET, &listed, None, Some(head)).await;

  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");

  delegate(ChainDelegation::Inherit).await.unwrap();

  assert_eq!(asked(&stood.app, Method::GET, &listed, None, Some(head)).await.0, StatusCode::OK);
}

// A value that reads as a kind the chain does not offer is refused before the store is asked, and the platform's own
// space is exempt from the judgement (docs/accounts.md, 「Secret kinds」).
#[tokio::test]
async fn a_write_of_a_value_that_reads_as_an_unoffered_kind_is_refused_before_the_store_is_asked() {
  let stood = stood().await;
  let card = "CARD_NUMBER=4111111111111111\nCARD_EXPIRY=12/30\nCARD_CVC=123\nCARD_HOLDER_NAME=tester\n";
  let ask = json!({ "value": card }).to_string();
  // The kind as the registry stands: who writes a link reads the choices it offers.
  let kind = bmo_web_server::secret_kinds::chain_kind(
    bmo_web_server::secret_kinds::registry_keys(stood.scratch.db()).await.unwrap(),
  );

  // The platform offers the API key alone, so a card is offered to nobody below it.
  bmo_web_server::chain::put_value(
    stood.scratch.db(),
    &kind,
    Link::Platform,
    Some(&json!(["api-key"])),
    Some(stood.boss),
  )
  .await
  .unwrap();

  let (status, said) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{}/secrets/card", stood.member),
    Some(ask.clone()),
    Some(stood.member),
  )
  .await;

  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
  assert_eq!(read(&said)["code"], "kind-not-offered");
  assert!(!said.contains("4111111111111111"), "{said}");

  // A value that reads as no kind at all stands, and the platform's own space is exempt.
  let plain = json!({ "value": VALUE }).to_string();

  assert_eq!(
    asked(
      &stood.app,
      Method::PUT,
      &format!("/users/{}/secrets/plain", stood.member),
      Some(plain),
      Some(stood.member),
    )
    .await
    .0,
    StatusCode::CREATED
  );
  assert_eq!(
    asked(
      &stood.app,
      Method::PUT,
      &format!("/users/{}/secrets/card", stood.boss),
      Some(ask),
      Some(stood.boss),
    )
    .await
    .0,
    StatusCode::CREATED
  );
  // The refused value never reached the store, and no name of it stands.
  for call in called(&stood.store) {
    assert!(!call.ends_with("/card") || call.starts_with("PUT /spaces/root"), "{call}");
  }

  assert_eq!(stood.store.text_held(&format!("users/{}", stood.member), "card"), None);
}

#[tokio::test]
async fn a_write_of_fields_lays_each_line_over_its_own_and_keeps_the_rest() {
  let stood = stood().await;
  let named = format!("/users/{}/secrets/chat-sign-in", stood.boss);
  let fields = |value: &str| Some(json!({ "value": value, "fields": true }).to_string());

  let (status, made) =
    asked(&stood.app, Method::PUT, &named, fields("phone=+100\npassword=a=b\n"), Some(stood.boss)).await;

  assert_eq!(status, StatusCode::CREATED, "{made}");

  // A later write of one field replaces that line alone, whatever `replace` says, and adds a field not held.
  let (status, laid) =
    asked(&stood.app, Method::PUT, &named, fields("code=12345\npassword=c\n"), Some(stood.boss)).await;

  assert_eq!(status, StatusCode::OK, "{laid}");
  assert!(!laid.contains("12345"));
  assert_eq!(
    stood.store.text_held("root", "chat-sign-in").as_deref(),
    Some("phone=+100\npassword=c\ncode=12345\n")
  );
  assert_eq!(
    stood.store.text_held("root", "chat-sign-in.previous").as_deref(),
    Some("phone=+100\npassword=a=b\n")
  );
}

#[tokio::test]
async fn the_store_is_asked_under_the_key_first_and_under_the_token_once_where_the_key_is_refused() {
  let store = Secrets::standing().await;

  for key in [Some(KEY), Some("a key with no line"), None] {
    let client = store.client().keyed(key.map(str::to_owned));

    assert!(!client.name_stands(Space::Administrator, "a-name").await.unwrap(), "{key:?}");
  }

  let token = store.token.as_str();

  assert_eq!(store.bearers(), [KEY, "a key with no line", token, token]);
}
