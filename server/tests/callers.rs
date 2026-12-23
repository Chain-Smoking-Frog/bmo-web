//! The units that call under a key of their own and the relations each declares (docs/accounts.md, 「Where it
//! answers」 and 「Relations」): a key kept in `env/identity/<namespace>.token` makes the call `service:<namespace>`,
//! a unit asks what a caller may do by the key it was handed, and a service's declaration is written as tuples.

use std::path::Path;

use crate::support::{Scratch, console_hash, ready};
use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::one;
use bmo_web_server::routes::in_force;
use bmo_web_server::users::set_sign_in;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

pub(crate) const TOKEN: &str = "the server's token";
pub(crate) const KEY_A: &str = "key of svc-a";
pub(crate) const KEY_B: &str = "key of svc-b";

pub(crate) fn kept(folder: &Path, namespace: &str, key: &str) {
  std::fs::write(folder.join(format!("{namespace}.token")), format!("{key}\n")).unwrap();
}

pub(crate) async fn standing(scratch: &Scratch, folder: &Path) -> Router {
  ready();
  scratch.console_account("boss", &console_hash("the password")).await;
  run_move(scratch.db(), MoveAsk::default()).await.unwrap();

  in_force(scratch.service.clone().reading_identities(folder.to_owned()), TOKEN.into())
    .await
    .unwrap()
}

async fn person(scratch: &Scratch, name: &str) -> i32 {
  let unit = one(
    scratch.db(),
    r#"INSERT INTO "organizations" ("name") VALUES ($1) RETURNING "id""#,
    vec![format!("company-{name}").into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get::<i32>("", "id")
  .unwrap();
  let user = set_sign_in(scratch.db(), name, "the password", false).await.unwrap().user;

  scratch
    .run(
      r#"UPDATE "users" SET "organization_id" = $1 WHERE "id" = $2"#,
      vec![unit.into(), user.into()],
    )
    .await;

  user
}

pub(crate) async fn call(
  app: &Router,
  method: Method,
  path: &str,
  key: Option<&str>,
  body: Value,
) -> (StatusCode, Value) {
  let mut request = Request::builder()
    .method(method)
    .uri(path)
    .header("x-real-ip", "127.0.0.1")
    .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
    .header(header::CONTENT_TYPE, "application/json");

  if let Some(key) = key {
    request = request.header("caller-key", key);
  }

  let answer = app.clone().oneshot(request.body(Body::from(body.to_string())).unwrap()).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();
  let said = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() };

  (status, said)
}

pub(crate) fn line(subject: &str, relation: &str, object: &str) -> Value {
  json!({ "subject": subject, "relation": relation, "object": object, "why": "the design needs it" })
}

pub(crate) async fn declared(app: &Router, key: &str, lines: Vec<Value>) -> (StatusCode, Value) {
  call(app, Method::PUT, "/relations/designed", Some(key), json!({ "relations": lines })).await
}

pub(crate) async fn holds(app: &Router, subject: &str, relation: &str, object: &str) -> bool {
  let (status, said) = call(
    app,
    Method::POST,
    "/relations/check",
    None,
    json!({ "subject": subject, "relation": relation, "object": object }),
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{said}");

  said["allowed"].as_bool().unwrap()
}

pub(crate) async fn asked_as(
  app: &Router,
  key: &str,
  relation: &str,
  object: &str,
  acting_for: Option<&str>,
) -> Value {
  let mut body = json!({ "key": key, "relation": relation, "object": object });

  if let Some(person) = acting_for {
    body["for"] = json!(person);
  }

  let (status, said) = call(app, Method::POST, "/callers/check", None, body).await;
  assert_eq!(status, StatusCode::OK, "{said}");

  said
}

async fn tuple_given_by(
  scratch: &Scratch,
  object: &str,
  relation: &str,
  subject_key: &str,
) -> Option<String> {
  one(
    scratch.db(),
    r#"SELECT "created_by" FROM "relation_tuples"
       WHERE "resource_type" = 'bmo_object' AND "resource_id" = $1 AND "relation" = $2 AND "subject_key" = $3"#,
    vec![object.into(), relation.into(), subject_key.into()],
  )
  .await
  .unwrap()
  .map(|row| row.try_get("", "created_by").unwrap())
}

#[tokio::test]
async fn a_key_kept_in_the_identity_folder_names_its_service_and_one_added_later_is_read() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  let app = standing(&scratch, folder.path()).await;

  // The key is the service's, and the service holds what an object gave it.
  let (status, _) = call(
    &app,
    Method::PUT,
    "/relations",
    None,
    json!({ "subject": "service:svc-a", "relation": "viewer", "object": "svc-b/doc:1" }),
  )
  .await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  assert_eq!(
    asked_as(&app, KEY_A, "viewer", "svc-b/doc:1", None).await,
    json!({ "caller": "svc-a", "holds": true })
  );
  assert_eq!(
    asked_as(&app, KEY_A, "editor", "svc-b/doc:1", None).await,
    json!({ "caller": "svc-a", "holds": false })
  );

  // A key put in the folder after the service stood is read at its first use; a key not in it is no one's.
  assert_eq!(
    asked_as(&app, KEY_B, "viewer", "svc-b/doc:1", None).await,
    json!({ "caller": null, "holds": false })
  );
  kept(folder.path(), "svc-b", KEY_B);
  assert_eq!(
    asked_as(&app, KEY_B, "viewer", "svc-b/doc:1", None).await,
    json!({ "caller": "svc-b", "holds": false })
  );

  // An empty file, and a file whose name is no namespace, name no one.
  kept(folder.path(), "svc-c", "");
  kept(folder.path(), "Svc-D", "key of svc-d");
  for key in ["", "key of svc-d"] {
    assert_eq!(
      asked_as(&app, key, "viewer", "svc-b/doc:1", None).await["caller"],
      Value::Null,
      "{key:?}"
    );
  }
}

#[tokio::test]
async fn a_call_with_an_unknown_key_is_refused_and_one_with_none_goes_through_as_before() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  let app = standing(&scratch, folder.path()).await;
  let ask = json!({ "subject": "user:1", "relation": "owner", "object": "svc-a/doc:1" });

  let (status, _) =
    call(&app, Method::POST, "/relations/check", Some("a key nobody holds"), ask.clone()).await;
  assert_eq!(status, StatusCode::UNAUTHORIZED);

  let (status, said) = call(&app, Method::POST, "/relations/check", Some(KEY_A), ask.clone()).await;
  assert_eq!((status, said), (StatusCode::OK, json!({ "allowed": false })));
  let (status, said) = call(&app, Method::POST, "/relations/check", None, ask).await;
  assert_eq!((status, said), (StatusCode::OK, json!({ "allowed": false })));
}

#[tokio::test]
async fn a_write_under_a_key_stays_in_its_service_s_namespace_and_one_without_a_key_is_taken() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  let app = standing(&scratch, folder.path()).await;
  let own = json!({ "subject": "service:svc-b", "relation": "viewer", "object": "svc-a/doc:1" });
  let other = json!({ "subject": "service:svc-b", "relation": "viewer", "object": "svc-b/doc:1" });

  let (status, said) = call(&app, Method::PUT, "/relations", Some(KEY_A), own.clone()).await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  let (status, said) = call(&app, Method::PUT, "/relations", Some(KEY_A), other.clone()).await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
  let (status, said) = call(&app, Method::DELETE, "/relations", Some(KEY_A), other.clone()).await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
  assert!(!holds(&app, "service:svc-b", "viewer", "svc-b/doc:1").await);

  // Where the call names no key, the object may be any, as every unit's call stood before keys.
  let (status, said) = call(&app, Method::PUT, "/relations", None, other).await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  assert!(holds(&app, "service:svc-b", "viewer", "svc-b/doc:1").await);
}

#[tokio::test]
async fn a_caller_acting_for_a_person_needs_the_right_to_act_and_the_person_the_relation() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  kept(folder.path(), "svc-b", KEY_B);
  let app = standing(&scratch, folder.path()).await;
  let reader = person(&scratch, "member-a").await;
  let stranger = person(&scratch, "member-b").await;
  let (reader, stranger) = (format!("user:{reader}"), format!("user:{stranger}"));
  let doc = "svc-b/doc:1";

  let (status, said) = call(
    &app,
    Method::PUT,
    "/relations",
    Some(KEY_B),
    json!({ "subject": reader, "relation": "viewer", "object": doc }),
  )
  .await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");

  // Without the right to act for svc-b's people, svc-a is refused for a person who does hold the relation.
  assert_eq!(
    asked_as(&app, KEY_A, "viewer", doc, Some(&reader)).await,
    json!({ "caller": "svc-a", "holds": false })
  );

  // svc-b declares svc-a may act for its people; the right is the kind-wide `svc-b/user:*`.
  let (status, said) = declared(&app, KEY_B, vec![line("service:svc-a", "act_for", "svc-b/user:*")]).await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  assert_eq!(
    asked_as(&app, KEY_A, "viewer", doc, Some(&reader)).await,
    json!({ "caller": "svc-a", "holds": true })
  );
  // The person must hold the relation too, and the right to act is no relation of svc-a's own.
  assert_eq!(
    asked_as(&app, KEY_A, "viewer", doc, Some(&stranger)).await,
    json!({ "caller": "svc-a", "holds": false })
  );
  assert_eq!(
    asked_as(&app, KEY_A, "editor", doc, Some(&reader)).await,
    json!({ "caller": "svc-a", "holds": false })
  );
  assert_eq!(
    asked_as(&app, KEY_A, "viewer", doc, None).await,
    json!({ "caller": "svc-a", "holds": false })
  );

  // The right is svc-a's alone, and `for` names a person.
  assert_eq!(
    asked_as(&app, KEY_B, "viewer", doc, Some(&reader)).await,
    json!({ "caller": "svc-b", "holds": false })
  );
  let (status, _) = call(
    &app,
    Method::POST,
    "/callers/check",
    None,
    json!({ "key": KEY_A, "relation": "viewer", "object": doc, "for": "unit:1" }),
  )
  .await;
  assert_eq!(status, StatusCode::BAD_REQUEST);

  // Taking the declaration away takes the right.
  declared(&app, KEY_B, vec![]).await;
  assert_eq!(
    asked_as(&app, KEY_A, "viewer", doc, Some(&reader)).await,
    json!({ "caller": "svc-a", "holds": false })
  );
}

#[tokio::test]
async fn a_declaration_is_written_replaced_and_listed_under_the_key_of_its_service() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  let app = standing(&scratch, folder.path()).await;
  let person = person(&scratch, "member-a").await;
  let person = format!("user:{person}");

  let (status, said) = declared(
    &app,
    KEY_A,
    vec![
      line("public:anyone", "viewer", "svc-a/page:home"),
      line("user:*", "member", "svc-a/room:*"),
      line("service:svc-b", "viewer", "svc-a/doc:*"),
      line("svc-a/job:*", "editor", "svc-a/doc:1"),
    ],
  )
  .await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");

  // Everyone reads the public page: a person, a unit and a service; a person signed in is a member of every room.
  assert!(holds(&app, &person, "viewer", "svc-a/page:home").await);
  assert!(holds(&app, "service:svc-c", "viewer", "svc-a/page:home").await);
  assert!(holds(&app, &person, "member", "svc-a/room:7").await);
  assert!(!holds(&app, "service:svc-c", "member", "svc-a/room:7").await);
  assert!(holds(&app, "service:svc-b", "viewer", "svc-a/doc:5").await);
  assert!(holds(&app, "svc-a/job:9", "editor", "svc-a/doc:1").await);
  assert_eq!(
    tuple_given_by(&scratch, "svc-a/doc:*", "viewer", "bmo_service:svc-b").await.as_deref(),
    Some("designed")
  );

  // Declaring again writes nothing new; a list that leaves a line out takes its tuple away.
  let (status, _) = declared(&app, KEY_A, vec![line("public:anyone", "viewer", "svc-a/page:home")]).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  assert!(holds(&app, &person, "viewer", "svc-a/page:home").await);
  assert!(!holds(&app, &person, "member", "svc-a/room:7").await);
  assert!(!holds(&app, "service:svc-b", "viewer", "svc-a/doc:5").await);
  assert!(!holds(&app, "svc-a/job:9", "editor", "svc-a/doc:1").await);

  // What is declared is listed with its why.
  let (status, said) = call(&app, Method::GET, "/relations/designed", None, Value::Null).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(
    said,
    json!({ "services": [{
      "service": "svc-a",
      "relations": [{
        "subject": "public:anyone", "relation": "viewer", "object": "svc-a/page:home",
        "why": "the design needs it", "actsForPeople": false,
      }],
    }] })
  );
}

#[tokio::test]
async fn a_declaration_outside_its_namespace_or_its_shape_or_with_no_key_is_refused() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  let app = standing(&scratch, folder.path()).await;

  let (status, _) = call(
    &app,
    Method::PUT,
    "/relations/designed",
    None,
    json!({ "relations": [line("public:anyone", "viewer", "svc-a/page:home")] }),
  )
  .await;
  assert_eq!(status, StatusCode::UNAUTHORIZED);
  let (status, _) = call(
    &app,
    Method::PUT,
    "/relations/designed",
    Some("a key nobody holds"),
    json!({ "relations": [] }),
  )
  .await;
  assert_eq!(status, StatusCode::UNAUTHORIZED);

  for (subject, relation, object) in [
    ("public:anyone", "viewer", "svc-b/page:home"),
    ("service:svc-b", "viewer", "svc-b/page:home"),
    ("service:svc-a", "owner", "svc-b/page:home"),
    ("public:anyone", "viewer", "platform:root"),
    ("public:anyone", "owner", "svc-a/page:home"),
    ("public:anyone", "editor", "svc-a/room:*"),
    ("user:*", "owner", "svc-a/room:*"),
    ("user:*", "admin", "svc-a/room:*"),
    ("user:7", "viewer", "svc-a/page:home"),
    ("unit:7", "viewer", "svc-a/page:home"),
    (&format!("link:{}", "a".repeat(64)), "viewer", "svc-a/page:home"),
    ("system:root", "viewer", "svc-a/page:home"),
    ("service:Svc", "viewer", "svc-a/page:home"),
    ("public:anyone", "reader", "svc-a/page:home"),
  ] {
    let (status, said) = declared(&app, KEY_A, vec![line(subject, relation, object)]).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{subject} {relation} {object}: {said}");
  }

  // A line with no why, and a list where one line is out of shape, change nothing.
  let mut mute = line("public:anyone", "viewer", "svc-a/page:home");
  mute["why"] = json!("  ");
  assert_eq!(declared(&app, KEY_A, vec![mute]).await.0, StatusCode::BAD_REQUEST);
  let (status, _) = declared(
    &app,
    KEY_A,
    vec![
      line("public:anyone", "viewer", "svc-a/page:home"),
      line("user:7", "viewer", "svc-a/page:home"),
    ],
  )
  .await;
  assert_eq!(status, StatusCode::BAD_REQUEST);
  assert!(!holds(&app, "service:svc-c", "viewer", "svc-a/page:home").await);
}

#[tokio::test]
async fn a_tuple_given_at_run_time_is_never_taken_by_a_declaration() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  let app = standing(&scratch, folder.path()).await;
  let kind = "svc-a/doc:*";

  // The tuple a call wrote at run time keeps its giver when a declaration names it, and a later list without the
  // line leaves it.
  let (status, said) = call(
    &app,
    Method::PUT,
    "/relations",
    None,
    json!({ "subject": "service:svc-b", "relation": "viewer", "object": "svc-a/doc:1" }),
  )
  .await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  declared(&app, KEY_A, vec![line("service:svc-b", "viewer", "svc-a/doc:1")]).await;
  assert_eq!(
    tuple_given_by(&scratch, "svc-a/doc:1", "viewer", "bmo_service:svc-b").await.as_deref(),
    Some("relations")
  );
  declared(&app, KEY_A, vec![]).await;
  assert!(holds(&app, "service:svc-b", "viewer", "svc-a/doc:1").await);

  // A tuple written for the kind at run time is refused, so only a declaration gives one.
  let (status, _) = call(
    &app,
    Method::PUT,
    "/relations",
    None,
    json!({ "subject": "service:svc-b", "relation": "viewer", "object": kind }),
  )
  .await;
  assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn service_star_opens_to_every_registered_service_and_to_no_one_else() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  kept(folder.path(), "svc-b", KEY_B);
  let app = standing(&scratch, folder.path()).await;
  let person = format!("user:{}", person(&scratch, "reader").await);

  let (status, said) =
    declared(&app, KEY_A, vec![line("service:*", "viewer", "svc-a/link-read:root")]).await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  assert_eq!(
    asked_as(&app, KEY_B, "viewer", "svc-a/link-read:root", None).await,
    json!({ "caller": "svc-b", "holds": true })
  );
  assert_eq!(
    asked_as(&app, "unknown", "viewer", "svc-a/link-read:root", None).await,
    json!({ "caller": null, "holds": false })
  );
  assert!(!holds(&app, &person, "viewer", "svc-a/link-read:root").await);

  for relation in ["act_for", "member", "owner"] {
    let (status, _) = declared(&app, KEY_A, vec![line("service:*", relation, "svc-a/user:*")]).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{relation}");
  }
  let (status, _) = call(
    &app,
    Method::PUT,
    "/relations",
    Some(KEY_A),
    json!({ "subject": "service:*", "relation": "viewer", "object": "svc-a/doc:1" }),
  )
  .await;
  assert_eq!(status, StatusCode::BAD_REQUEST);
}

const KEY_WEB: &str = "key of web";
const DOOR: &str = "web/account-service:root";

async fn listed(app: &Router, service: &str, object: &str) -> Value {
  let (status, said) = call(app, Method::GET, "/relations/designed", None, Value::Null).await;
  assert_eq!(status, StatusCode::OK, "{said}");

  said["services"]
    .as_array()
    .unwrap()
    .iter()
    .filter(|one| one["service"] == service)
    .flat_map(|one| one["relations"].as_array().unwrap().clone())
    .find(|line| line["object"] == object)
    .unwrap_or_else(|| panic!("{service} lists no line on {object}: {said}"))
}

/// A call under a key alone, as the bearer, for the person `acting_for` where one is named.
async fn keyed_call(
  app: &Router,
  method: Method,
  path: &str,
  key: &str,
  acting_for: Option<i32>,
  body: Value,
) -> (StatusCode, Value) {
  let mut request = Request::builder()
    .method(method)
    .uri(path)
    .header("x-real-ip", "127.0.0.1")
    .header(header::AUTHORIZATION, format!("Bearer {key}"))
    .header(header::CONTENT_TYPE, "application/json");

  if let Some(person) = acting_for {
    request = request.header("owner-key", person.to_string());
  }

  let answer = app.clone().oneshot(request.body(Body::from(body.to_string())).unwrap()).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();

  (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

#[tokio::test]
async fn a_right_stands_on_a_named_line_or_an_open_request_and_an_unopened_one_gives_nothing() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  kept(folder.path(), "svc-b", KEY_B);
  let app = standing(&scratch, folder.path()).await;
  let doc = "svc-a/doc:*";
  let named = line("service:svc-b", "viewer", doc);
  let open = line("service:?", "viewer", doc);
  let asked = line("service:svc-b", "viewer", doc);
  let held = || holds(&app, "service:svc-b", "viewer", doc);

  declared(&app, KEY_A, vec![named.clone()]).await;
  assert!(held().await);

  declared(&app, KEY_A, vec![open.clone()]).await;
  assert!(!held().await);
  let own = line("public:anyone", "viewer", "svc-b/page:home");
  let (status, said) =
    declared(&app, KEY_B, vec![asked.clone(), line("service:svc-b", "editor", doc), own]).await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  assert!(held().await);
  assert!(!holds(&app, "service:svc-b", "editor", doc).await, "not opened");
  assert!(holds(&app, "service:svc-c", "viewer", "svc-b/page:home").await);
  assert!(!holds(&app, "service:svc-c", "viewer", doc).await, "asked by nobody else");

  declared(&app, KEY_A, vec![open.clone(), named.clone()]).await;
  declared(&app, KEY_B, vec![]).await;
  assert!(held().await, "the named line alone");
  declared(&app, KEY_B, vec![asked.clone()]).await;
  declared(&app, KEY_A, vec![open.clone()]).await;
  assert!(held().await, "the request alone");
  declared(&app, KEY_A, vec![]).await;
  assert!(!held().await);
  let shown = listed(&app, "svc-b", doc).await;
  assert_eq!(shown["request"]["open"], false, "{shown}");
  assert_eq!(shown["request"]["state"], "closed", "{shown}");

  // Another's name, a relation no request takes and a right never opened are refused.
  for (subject, relation, object) in [("service:svc-a", "viewer", doc), ("service:svc-b", "owner", doc)] {
    let (status, said) = declared(&app, KEY_B, vec![line(subject, relation, object)]).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{said}");
  }
  let (status, said) = declared(&app, KEY_A, vec![line("service:?", "owner", "svc-a/doc:1")]).await;
  assert_eq!(status, StatusCode::BAD_REQUEST, "{said}");
  kept(folder.path(), "web", KEY_WEB);
  let (status, said) =
    declared(&app, KEY_WEB, vec![line("service:?", "editor", "web/right-decisions:root")]).await;
  assert_eq!(status, StatusCode::BAD_REQUEST, "{said}");
}

#[tokio::test]
async fn a_slot_s_right_takes_both_sides_and_a_name_s_own_object_is_all_it_reaches() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  kept(folder.path(), "svc-b", KEY_B);
  kept(folder.path(), "common", "key of common");
  let app = standing(&scratch, folder.path()).await;
  let slot = "common/agenda:source";

  declared(&app, KEY_B, vec![line("service:svc-b", "editor", slot)]).await;
  assert!(!holds(&app, "service:svc-b", "editor", "svc-a/source:svc-b").await);

  declared(&app, KEY_A, vec![line(slot, "editor", "svc-a/source:?")]).await;
  assert!(holds(&app, "service:svc-b", "editor", "svc-a/source:svc-b").await);
  assert!(!holds(&app, "service:svc-b", "editor", "svc-a/source:svc-a").await);
  assert!(!holds(&app, "service:svc-b", "viewer", "svc-a/source:svc-a").await);

  declared(&app, KEY_A, vec![line(slot, "viewer", "svc-a/source:?")]).await;
  assert!(!holds(&app, "service:svc-b", "editor", "svc-a/source:svc-b").await, "another relation");

  let (status, _) = keyed_call(
    &app,
    Method::PUT,
    "/relations/designed",
    "key of common",
    None,
    json!({ "relations": [] }),
  )
  .await;
  assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn an_administrator_allows_a_strong_right_and_one_taken_back_stays_off() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  kept(folder.path(), "svc-b", KEY_B);
  kept(folder.path(), "svc-c", "key of svc-c");
  let app = standing(&scratch, folder.path()).await;
  let boss = set_sign_in(scratch.db(), "chief", "the password", true).await.unwrap().user;
  let member = person(&scratch, "member-b").await;
  let node = "svc-a/node:*";
  let slot = "agency/machines:run";
  let opening = line(&format!("approved:{slot}"), "editor", node);

  // svc-c holds the right by a named line, and keeps it as that line gives way to an opening it asks.
  declared(&app, KEY_A, vec![line("service:svc-c", "editor", node)]).await;
  declared(&app, "key of svc-c", vec![line("service:svc-c", "editor", slot)]).await;
  declared(&app, KEY_A, vec![opening.clone()]).await;
  assert!(holds(&app, "service:svc-c", "editor", node).await);

  declared(&app, KEY_B, vec![line("service:svc-b", "editor", slot)]).await;
  assert!(!holds(&app, "service:svc-b", "editor", node).await);
  assert_eq!(listed(&app, "svc-b", slot).await["request"]["state"], "waiting");

  let decision =
    |allowed| json!({ "service": "svc-b", "relation": "editor", "object": slot, "allowed": allowed });
  let path = "/relations/designed/decisions";
  let put = |key, person, body| keyed_call(&app, Method::PUT, path, key, person, body);

  assert_eq!(put(TOKEN, Some(member), decision(true)).await.0, StatusCode::FORBIDDEN);
  assert_eq!(put(TOKEN, None, decision(true)).await.0, StatusCode::FORBIDDEN);
  assert_eq!(put(KEY_B, Some(boss), decision(true)).await.0, StatusCode::FORBIDDEN);
  assert!(!holds(&app, "service:svc-b", "editor", node).await);
  assert_eq!(put(TOKEN, Some(boss), decision(true)).await.0, StatusCode::NO_CONTENT);
  assert!(holds(&app, "service:svc-b", "editor", node).await);

  assert_eq!(put(TOKEN, Some(boss), decision(false)).await.0, StatusCode::NO_CONTENT);
  assert!(!holds(&app, "service:svc-b", "editor", node).await);
  declared(&app, KEY_B, vec![]).await;
  declared(&app, KEY_B, vec![line("service:svc-b", "editor", slot)]).await;
  assert!(!holds(&app, "service:svc-b", "editor", node).await);
  assert_eq!(listed(&app, "svc-b", slot).await["request"]["state"], "refused");
}

#[tokio::test]
async fn a_request_a_later_release_adds_is_listed_as_new() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-b", KEY_B);
  let app = standing(&scratch, folder.path()).await;
  let first = line("service:svc-b", "viewer", "svc-a/doc:*");
  let later = line("service:svc-b", "act_for", "svc-a/user:*");

  declared(&app, KEY_B, vec![first.clone()]).await;
  scratch.run(r#"UPDATE "designed_requests" SET "first_at" = 1000"#, vec![]).await;
  declared(&app, KEY_B, vec![first, later]).await;

  let (old, new) =
    (listed(&app, "svc-b", "svc-a/doc:*").await, listed(&app, "svc-b", "svc-a/user:*").await);
  assert_eq!((&old["request"]["added"], &old["request"]["firstAt"]), (&json!(false), &json!(1000)));
  assert_eq!(new["request"]["added"], true, "{new}");
  assert_eq!(new["actsForPeople"], true);
}

#[tokio::test]
async fn a_door_held_by_request_alone_opens_no_road_that_changes_accounts() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "web", KEY_WEB);
  kept(folder.path(), "svc-a", KEY_A);
  let app = standing(&scratch, folder.path()).await;
  let user = person(&scratch, "member-c").await;
  let rename = format!("/users/{user}/name");
  let open = line("service:?", "member", DOOR);
  let ask = || {
    keyed_call(
      &app,
      Method::POST,
      "/relations/check",
      KEY_A,
      None,
      json!({ "subject": "service:svc-a", "relation": "member", "object": DOOR }),
    )
  };
  let renamed = || keyed_call(&app, Method::POST, &rename, KEY_A, None, json!({ "name": "other" }));

  declared(&app, KEY_WEB, vec![open.clone()]).await;
  declared(&app, KEY_A, vec![line("service:svc-a", "member", DOOR)]).await;
  assert_eq!(ask().await.0, StatusCode::OK);
  assert_eq!(renamed().await.0, StatusCode::FORBIDDEN);

  declared(&app, KEY_WEB, vec![open, line("service:svc-a", "member", DOOR)]).await;
  assert_eq!(renamed().await.0, StatusCode::NO_CONTENT);
}
