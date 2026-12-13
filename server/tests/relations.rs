//! Relations (docs/accounts.md, 「Relations」): a unit writes who owns, edits, views, belongs to or administers an
//! object it keeps and asks whether a person or a unit holds such a relation; owning is also editing and viewing,
//! a grant to a unit reaches the people of the units below it, and the platform administrator's standing is asked
//! on `platform:root` and never written here.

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

const TOKEN: &str = "the server's token";
const AGENT: &str = "agency/agent:agent-a";

async fn unit(scratch: &Scratch, name: &str, parent: Option<i32>) -> i32 {
  one(
    scratch.db(),
    r#"INSERT INTO "organizations" ("name", "parent_id") VALUES ($1, $2) RETURNING "id""#,
    vec![name.into(), parent.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get::<i32>("", "id")
  .unwrap()
}

async fn placed(scratch: &Scratch, name: &str, unit: i32) -> i32 {
  let user = set_sign_in(scratch.db(), name, "the password", false).await.unwrap().user;

  scratch
    .run(
      r#"UPDATE "users" SET "organization_id" = $1 WHERE "id" = $2"#,
      vec![unit.into(), user.into()],
    )
    .await;

  user
}

async fn asked(app: &Router, method: Method, path: &str, token: &str, body: Value) -> (StatusCode, Value) {
  let request = Request::builder()
    .method(method)
    .uri(path)
    .header("x-real-ip", "127.0.0.1")
    .header(header::AUTHORIZATION, format!("Bearer {token}"))
    .header(header::CONTENT_TYPE, "application/json")
    .body(Body::from(body.to_string()))
    .unwrap();
  let answer = app.clone().oneshot(request).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();
  let said = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() };

  (status, said)
}

fn relation(subject: &str, relation: &str, object: &str) -> Value {
  json!({ "subject": subject, "relation": relation, "object": object })
}

async fn holds(app: &Router, subject: &str, name: &str, object: &str) -> bool {
  let (status, said) =
    asked(app, Method::POST, "/relations/check", TOKEN, relation(subject, name, object)).await;
  assert_eq!(status, StatusCode::OK, "{said}");

  said["allowed"].as_bool().unwrap()
}

async fn written(app: &Router, method: Method, subject: &str, name: &str, object: &str) {
  let (status, said) = asked(app, method, "/relations", TOKEN, relation(subject, name, object)).await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
}

#[tokio::test]
async fn a_unit_writes_relations_and_asks_them_through_ownership_and_the_unit_tree() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  let administrator = run_move(scratch.db(), MoveAsk::default()).await.unwrap().administrator.unwrap();

  let company = unit(&scratch, "company-a", None).await;
  let team = unit(&scratch, "team-a", Some(company)).await;
  let other = unit(&scratch, "company-b", None).await;
  let lead = placed(&scratch, "lead-a", company).await;
  let member = placed(&scratch, "member-a", team).await;
  let stranger = placed(&scratch, "member-b", other).await;
  let (lead, member, stranger) =
    (format!("user:{lead}"), format!("user:{member}"), format!("user:{stranger}"));

  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();

  // Nothing holds before anything is written, the platform administrator included.
  assert!(!holds(&app, &format!("user:{administrator}"), "owner", AGENT).await);
  assert!(!holds(&app, &lead, "viewer", AGENT).await);

  // An owner also edits and views; nobody else does.
  written(&app, Method::PUT, &lead, "owner", AGENT).await;
  written(&app, Method::PUT, &lead, "owner", AGENT).await;
  for name in ["owner", "editor", "viewer"] {
    assert!(holds(&app, &lead, name, AGENT).await, "{name}");
  }
  assert!(!holds(&app, &lead, "member", AGENT).await);
  assert!(!holds(&app, &member, "viewer", AGENT).await);

  // A unit's grant reaches the people of the units below it, and no other company's.
  written(&app, Method::PUT, &format!("unit:{company}"), "viewer", AGENT).await;
  assert!(holds(&app, &member, "viewer", AGENT).await);
  assert!(!holds(&app, &member, "editor", AGENT).await);
  assert!(holds(&app, &format!("unit:{team}"), "viewer", AGENT).await);
  assert!(!holds(&app, &stranger, "viewer", AGENT).await);

  // Several are asked at once, answered in order.
  let (status, said) = asked(
    &app,
    Method::POST,
    "/relations/checks",
    TOKEN,
    json!({ "checks": [
      relation(&lead, "editor", AGENT),
      relation(&stranger, "viewer", AGENT),
      relation(&member, "viewer", "agency/model:model-a"),
    ] }),
  )
  .await;
  assert_eq!((status, said), (StatusCode::OK, json!({ "allowed": [true, false, false] })));

  // Who holds a relation is listed as check answers it, owning counted as viewing and the platform administrator
  // viewing every object, users before units; the written owners alone are asked as `owner`.
  let (status, said) = asked(
    &app,
    Method::POST,
    "/relations/subjects",
    TOKEN,
    json!({ "relation": "viewer", "object": AGENT }),
  )
  .await;
  assert_eq!(
    (status, said),
    (
      StatusCode::OK,
      json!({ "subjects": [format!("user:{administrator}"), lead, format!("unit:{company}")] })
    )
  );
  assert!(holds(&app, &format!("user:{administrator}"), "viewer", AGENT).await);
  let (_, said) = asked(
    &app,
    Method::POST,
    "/relations/subjects",
    TOKEN,
    json!({ "relation": "owner", "object": AGENT }),
  )
  .await;
  assert_eq!(said, json!({ "subjects": [lead] }));
  let (_, said) = asked(
    &app,
    Method::POST,
    "/relations/subjects",
    TOKEN,
    json!({ "relation": "admin", "object": "platform:root" }),
  )
  .await;
  assert_eq!(said, json!({ "subjects": [format!("user:{administrator}")] }));

  // A removal takes the one relation it names, and removing it again changes nothing.
  written(&app, Method::DELETE, &format!("unit:{company}"), "viewer", AGENT).await;
  written(&app, Method::DELETE, &format!("unit:{company}"), "viewer", AGENT).await;
  assert!(!holds(&app, &member, "viewer", AGENT).await);
  assert!(holds(&app, &lead, "owner", AGENT).await);

  // The platform administrator's standing is asked on platform:root and is never written here.
  assert!(holds(&app, &format!("user:{administrator}"), "admin", "platform:root").await);
  assert!(!holds(&app, &lead, "admin", "platform:root").await);
  let (status, said) =
    asked(&app, Method::PUT, "/relations", TOKEN, relation(&lead, "admin", "platform:root")).await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
  assert!(!holds(&app, &lead, "admin", "platform:root").await);
}

#[tokio::test]
async fn a_system_subject_owns_an_object_and_the_platform_administrator_governs_it() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  let administrator = run_move(scratch.db(), MoveAsk::default()).await.unwrap().administrator.unwrap();
  let administrator = format!("user:{administrator}");

  let company = unit(&scratch, "company-a", None).await;
  let person = placed(&scratch, "member-a", company).await;
  let person = format!("user:{person}");
  let node = "agency/node:n2";
  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();

  // Nothing owns it before the system's ownership is written.
  assert!(!holds(&app, "system:root", "owner", node).await);

  written(&app, Method::PUT, "system:root", "owner", node).await;
  written(&app, Method::PUT, "system:root", "owner", node).await;

  // The system owns it, and owning is also editing and viewing; it is never a member.
  for name in ["owner", "editor", "viewer"] {
    assert!(holds(&app, "system:root", name, node).await, "{name}");
  }
  assert!(!holds(&app, "system:root", "member", node).await);

  // The written owners alone are listed, the system among them, and the system also counts as viewing it.
  let (status, said) = asked(
    &app,
    Method::POST,
    "/relations/subjects",
    TOKEN,
    json!({ "relation": "owner", "object": node }),
  )
  .await;
  assert_eq!((status, said), (StatusCode::OK, json!({ "subjects": ["system:root"] })));
  let (status, said) = asked(
    &app,
    Method::POST,
    "/relations/subjects",
    TOKEN,
    json!({ "relation": "viewer", "object": node }),
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let mut listed: Vec<String> = said["subjects"]
    .as_array()
    .unwrap()
    .iter()
    .map(|one| one.as_str().unwrap().to_owned())
    .collect();
  listed.sort();
  let mut wanted = vec![administrator.clone(), "system:root".to_owned()];
  wanted.sort();
  assert_eq!(listed, wanted);

  // The platform administrator administers it, and so edits and views it, owning none of it; a person holds nothing.
  for name in ["admin", "editor", "viewer"] {
    assert!(holds(&app, &administrator, name, node).await, "{name}");
  }
  assert!(!holds(&app, &administrator, "owner", node).await);
  assert!(!holds(&app, &person, "viewer", node).await);

  // The system takes `owner` alone, and only `system:root` is a subject.
  for name in ["viewer", "editor", "member", "admin"] {
    let (status, said) =
      asked(&app, Method::PUT, "/relations", TOKEN, relation("system:root", name, node)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{name}: {said}");
  }
  for subject in ["system:other", "system:1"] {
    let (status, said) =
      asked(&app, Method::POST, "/relations/check", TOKEN, relation(subject, "owner", node)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{subject}: {said}");
  }

  // The objects the system owns are listed, and the removal takes its ownership.
  assert_eq!(
    objects(&app, "system:root", "owner", "agency/node").await,
    json!({ "every": false, "objects": [node] })
  );
  written(&app, Method::DELETE, "system:root", "owner", node).await;
  assert!(!holds(&app, "system:root", "owner", node).await);
}

#[tokio::test]
async fn a_relation_out_of_shape_or_without_the_token_is_refused() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  run_move(scratch.db(), MoveAsk::default()).await.unwrap();
  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();

  let (status, _) = asked(
    &app,
    Method::POST,
    "/relations/check",
    "another token",
    relation("user:1", "owner", AGENT),
  )
  .await;
  assert_eq!(status, StatusCode::UNAUTHORIZED);

  for (subject, name, object) in [
    ("person:1", "owner", AGENT),
    ("user:one", "owner", AGENT),
    ("user:1", "reader", AGENT),
    ("user:1", "owner", "agent-a"),
    ("user:1", "owner", "Agency/agent:agent-a"),
    ("user:1", "owner", "agency/agent:"),
    ("user:1", "owner", "platform:root"),
  ] {
    let (status, said) =
      asked(&app, Method::POST, "/relations/check", TOKEN, relation(subject, name, object)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{subject} {name} {object}: {said}");
  }

  // Nobody who does not stand holds anything, and nothing is written for them.
  assert!(!holds(&app, "user:999999", "owner", AGENT).await);
  let (status, said) =
    asked(&app, Method::PUT, "/relations", TOKEN, relation("unit:999999", "owner", AGENT)).await;
  assert_eq!(status, StatusCode::NOT_FOUND, "{said}");
}

#[tokio::test]
async fn a_room_is_administered_by_the_heads_above_its_owner_and_by_the_platform_administrator() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  let administrator = run_move(scratch.db(), MoveAsk::default()).await.unwrap().administrator.unwrap();
  let administrator = format!("user:{administrator}");

  let company = unit(&scratch, "company-a", None).await;
  let centre = unit(&scratch, "centre-a", Some(company)).await;
  let team = unit(&scratch, "team-a", Some(centre)).await;
  let beside = unit(&scratch, "team-b", Some(centre)).await;
  let owner = placed(&scratch, "member-a", team).await;
  let head = placed(&scratch, "head-a", centre).await;
  let other_head = placed(&scratch, "head-b", beside).await;
  let peer = placed(&scratch, "member-b", team).await;

  for (user, unit) in [(head, centre), (other_head, beside)] {
    scratch
      .run(
        r#"INSERT INTO "relation_tuples"
             ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
           VALUES ('organization', $1, 'manager', 'user', $2, '')"#,
        vec![unit.to_string().into(), user.to_string().into()],
      )
      .await;
  }

  let (owner, head, other_head, peer) = (
    format!("user:{owner}"),
    format!("user:{head}"),
    format!("user:{other_head}"),
    format!("user:{peer}"),
  );
  let room = "receiver/room:7";
  let unit_room = "receiver/room:8";
  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();

  written(&app, Method::PUT, &owner, "owner", room).await;
  written(&app, Method::PUT, &format!("unit:{team}"), "owner", unit_room).await;

  for object in [room, unit_room] {
    // A head of the owner's unit, or of a unit above it, administers the room, and so edits and views it.
    for name in ["admin", "editor", "viewer"] {
      assert!(holds(&app, &head, name, object).await, "{name} {object}");
      assert!(holds(&app, &administrator, name, object).await, "{name} {object}");
    }

    // Administering is no owning; a head beside the owner's unit and a peer administer nothing.
    assert!(!holds(&app, &head, "owner", object).await);
    assert!(!holds(&app, &administrator, "owner", object).await);
    assert!(!holds(&app, &other_head, "admin", object).await);
    assert!(!holds(&app, &peer, "admin", object).await);
  }

  // The owner of a room owns it but administers it only where they head a unit above it.
  assert!(holds(&app, &owner, "owner", room).await);
  assert!(!holds(&app, &owner, "admin", room).await);

  // Who holds a relation on a room is listed exactly as check answers it: the platform administrator and the heads
  // above the owner administer it, and so edit and view it beside the owner.
  for (name, mut wanted) in [
    ("admin", vec![administrator.clone(), head.clone()]),
    ("editor", vec![administrator.clone(), head.clone(), owner.clone()]),
    ("viewer", vec![administrator.clone(), head.clone(), owner.clone()]),
    ("owner", vec![owner.clone()]),
  ] {
    let (status, said) = asked(
      &app,
      Method::POST,
      "/relations/subjects",
      TOKEN,
      json!({ "relation": name, "object": room }),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{said}");
    let mut listed: Vec<String> = said["subjects"]
      .as_array()
      .unwrap()
      .iter()
      .map(|one| one.as_str().unwrap().to_owned())
      .collect();
    listed.sort();
    wanted.sort();
    assert_eq!(listed, wanted, "{name}");
  }
}

async fn objects(app: &Router, subject: &str, name: &str, kind: &str) -> Value {
  let (status, said) = asked(
    app,
    Method::POST,
    "/relations/objects",
    TOKEN,
    json!({ "subject": subject, "relation": name, "kind": kind }),
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{said}");

  said
}

#[tokio::test]
async fn the_objects_a_subject_holds_a_relation_on_are_listed_as_the_check_answers() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  let administrator = run_move(scratch.db(), MoveAsk::default()).await.unwrap().administrator.unwrap();
  let administrator = format!("user:{administrator}");

  let company = unit(&scratch, "company-a", None).await;
  let team = unit(&scratch, "team-a", Some(company)).await;
  let owner = placed(&scratch, "member-a", team).await;
  let reader = placed(&scratch, "member-b", team).await;
  let head = placed(&scratch, "head-a", company).await;
  let stranger = placed(&scratch, "member-c", company).await;

  scratch
    .run(
      r#"INSERT INTO "relation_tuples"
           ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
         VALUES ('organization', $1, 'manager', 'user', $2, '')"#,
      vec![company.to_string().into(), head.to_string().into()],
    )
    .await;

  let (owner, reader, head, stranger) = (
    format!("user:{owner}"),
    format!("user:{reader}"),
    format!("user:{head}"),
    format!("user:{stranger}"),
  );
  let kind = "artifact/document";
  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();

  written(&app, Method::PUT, &owner, "owner", "artifact/document:1").await;
  written(&app, Method::PUT, &owner, "owner", "artifact/document:2").await;
  written(&app, Method::PUT, &format!("unit:{team}"), "owner", "artifact/document:3").await;
  written(&app, Method::PUT, &reader, "viewer", "artifact/document:1").await;
  written(&app, Method::PUT, &format!("unit:{team}"), "viewer", "artifact/document:2").await;
  written(&app, Method::PUT, &owner, "owner", "agency/agent:agent-a").await;

  // The owner's own objects of the kind and those of the unit they stand in, owning counted as editing and viewing.
  for name in ["owner", "editor", "viewer"] {
    assert_eq!(
      objects(&app, &owner, name, kind).await,
      json!({
        "every": false,
        "objects": ["artifact/document:1", "artifact/document:2", "artifact/document:3"]
      }),
      "{name}"
    );
  }

  // A member reads what was given to them and to their unit, and edits only what their unit owns.
  assert_eq!(
    objects(&app, &reader, "viewer", kind).await,
    json!({
      "every": false,
      "objects": ["artifact/document:1", "artifact/document:2", "artifact/document:3"]
    })
  );
  assert_eq!(
    objects(&app, &reader, "editor", kind).await,
    json!({ "every": false, "objects": ["artifact/document:3"] })
  );

  // A unit holds what is given to it and owns what it owns.
  assert_eq!(
    objects(&app, &format!("unit:{team}"), "viewer", kind).await,
    json!({ "every": false, "objects": ["artifact/document:2", "artifact/document:3"] })
  );

  // A head above the owners administers, and so edits and views, every object they own, and owns none of it.
  assert_eq!(
    objects(&app, &head, "editor", kind).await,
    json!({
      "every": false,
      "objects": ["artifact/document:1", "artifact/document:2", "artifact/document:3"]
    })
  );
  assert_eq!(objects(&app, &head, "owner", kind).await, json!({ "every": false, "objects": [] }));

  // A platform administrator views and edits every object of the kind, and owns none of it.
  assert_eq!(
    objects(&app, &administrator, "viewer", kind).await,
    json!({ "every": true, "objects": [] })
  );
  assert_eq!(
    objects(&app, &administrator, "owner", kind).await,
    json!({ "every": false, "objects": [] })
  );

  // Somebody holding nothing, or not standing at all, is listed nothing.
  assert_eq!(objects(&app, &stranger, "viewer", kind).await, json!({ "every": false, "objects": [] }));
  assert_eq!(
    objects(&app, "user:999999", "viewer", kind).await,
    json!({ "every": false, "objects": [] })
  );

  // Each object listed is one the check answers yes for.
  for object in ["artifact/document:1", "artifact/document:2", "artifact/document:3"] {
    assert!(holds(&app, &head, "editor", object).await, "{object}");
  }
  assert!(holds(&app, &reader, "editor", "artifact/document:3").await);
  assert!(!holds(&app, &reader, "editor", "artifact/document:1").await);
  assert!(!holds(&app, &stranger, "viewer", "artifact/document:1").await);

  // A kind out of shape is refused.
  for kind in ["artifact", "Artifact/document", "artifact/document:1"] {
    let (status, said) = asked(
      &app,
      Method::POST,
      "/relations/objects",
      TOKEN,
      json!({ "subject": owner, "relation": "viewer", "kind": kind }),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{kind}: {said}");
  }
}

async fn declared_tuple(
  scratch: &Scratch,
  object: &str,
  relation: &str,
  subject_type: &str,
  subject_id: &str,
) {
  scratch
    .run(
      r#"INSERT INTO "relation_tuples"
           ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation", "created_by")
         VALUES ('bmo_object', $1, $2, $3, $4, '', 'designed')"#,
      vec![object.into(), relation.into(), subject_type.into(), subject_id.into()],
    )
    .await;
}

#[tokio::test]
async fn everyone_and_every_person_hold_what_is_given_them_and_nobody_else_does() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  run_move(scratch.db(), MoveAsk::default()).await.unwrap();

  let company = unit(&scratch, "company-a", None).await;
  let person = format!("user:{}", placed(&scratch, "member-a", company).await);
  let team = format!("unit:{company}");
  let link = format!("link:{}", "ab".repeat(32));
  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();

  declared_tuple(&scratch, "svc-a/page:public", "viewer", "bmo_public", "anyone").await;
  declared_tuple(&scratch, "svc-a/page:signed", "viewer", "bmo_signed_in", "any").await;

  // Everyone reads the public page: a person, a unit, a service, a link, an object and the system, but not
  // somebody who does not stand.
  for subject in [
    person.as_str(),
    team.as_str(),
    "system:root",
    "service:svc-b",
    link.as_str(),
    "svc-b/job:1",
    "public:anyone",
  ] {
    assert!(holds(&app, subject, "viewer", "svc-a/page:public").await, "{subject}");
  }
  assert!(!holds(&app, "user:999999", "viewer", "svc-a/page:public").await);
  assert!(!holds(&app, "unit:999999", "viewer", "svc-a/page:public").await);
  assert!(!holds(&app, &person, "editor", "svc-a/page:public").await);

  // Every person signed in reads the other page, and no unit, service, link, object or the system does.
  assert!(holds(&app, &person, "viewer", "svc-a/page:signed").await);
  assert!(holds(&app, "user:*", "viewer", "svc-a/page:signed").await);
  for subject in [
    team.as_str(),
    "system:root",
    "service:svc-b",
    link.as_str(),
    "svc-b/job:1",
    "public:anyone",
  ] {
    assert!(!holds(&app, subject, "viewer", "svc-a/page:signed").await, "{subject}");
  }

  // Each is listed as it is written, after the people and units.
  let (status, said) = asked(
    &app,
    Method::POST,
    "/relations/subjects",
    TOKEN,
    json!({ "relation": "viewer", "object": "svc-a/page:signed" }),
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert!(said["subjects"].as_array().unwrap().iter().any(|one| one == "user:*"), "{said}");
  let (_, said) = asked(
    &app,
    Method::POST,
    "/relations/subjects",
    TOKEN,
    json!({ "relation": "viewer", "object": "svc-a/page:public" }),
  )
  .await;
  assert!(said["subjects"].as_array().unwrap().iter().any(|one| one == "public:anyone"), "{said}");

  // The objects of a kind a subject holds are those the check answers yes for, the public ones among them.
  assert_eq!(
    objects(&app, "service:svc-b", "viewer", "svc-a/page").await,
    json!({ "every": false, "objects": ["svc-a/page:public"] })
  );
  assert_eq!(
    objects(&app, &person, "viewer", "svc-a/page").await,
    json!({ "every": false, "objects": ["svc-a/page:public", "svc-a/page:signed"] })
  );
}

#[tokio::test]
async fn a_service_a_link_and_an_object_hold_what_is_written_for_them_and_a_link_ends() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  let administrator = run_move(scratch.db(), MoveAsk::default()).await.unwrap().administrator.unwrap();

  let live = format!("link:{}", "0f".repeat(32));
  let ended = format!("link:{}", "f0".repeat(32));
  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();
  let in_a_day = chrono::Utc::now().timestamp_millis() + 86_400_000;
  let a_second_ago = chrono::Utc::now().timestamp_millis() - 1_000;

  written(&app, Method::PUT, "service:svc-b", "viewer", "svc-a/doc:1").await;
  written(&app, Method::PUT, "svc-b/job:1", "editor", "svc-a/doc:1").await;
  for (link, expires_at) in [(&live, in_a_day), (&ended, a_second_ago)] {
    let mut ask = relation(link, "viewer", "svc-a/doc:1");
    ask["expiresAt"] = json!(expires_at);
    let (status, said) = asked(&app, Method::PUT, "/relations", TOKEN, ask).await;
    assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  }

  assert!(holds(&app, "service:svc-b", "viewer", "svc-a/doc:1").await);
  assert!(!holds(&app, "service:svc-c", "viewer", "svc-a/doc:1").await);
  assert!(holds(&app, "svc-b/job:1", "editor", "svc-a/doc:1").await);
  assert!(holds(&app, "svc-b/job:1", "viewer", "svc-a/doc:1").await);
  assert!(!holds(&app, "svc-b/job:2", "viewer", "svc-a/doc:1").await);
  assert!(holds(&app, &live, "viewer", "svc-a/doc:1").await);
  assert!(!holds(&app, &ended, "viewer", "svc-a/doc:1").await);

  // A tuple past its time is listed nowhere.
  let (_, said) = asked(
    &app,
    Method::POST,
    "/relations/subjects",
    TOKEN,
    json!({ "relation": "viewer", "object": "svc-a/doc:1" }),
  )
  .await;
  assert_eq!(
    said,
    json!({ "subjects": [format!("user:{administrator}"), "service:svc-b", "svc-b/job:1", live.as_str()] })
  );
  assert_eq!(
    objects(&app, &ended, "viewer", "svc-a/doc").await,
    json!({ "every": false, "objects": [] })
  );
  assert_eq!(
    objects(&app, &live, "viewer", "svc-a/doc").await,
    json!({ "every": false, "objects": ["svc-a/doc:1"] })
  );

  // The removal takes the one tuple it names.
  written(&app, Method::DELETE, "service:svc-b", "viewer", "svc-a/doc:1").await;
  assert!(!holds(&app, "service:svc-b", "viewer", "svc-a/doc:1").await);
  assert!(holds(&app, &live, "viewer", "svc-a/doc:1").await);

  // The tuples a declaration alone gives are refused here, a write and a removal alike, and so are a link and a
  // service out of shape; a relation a holder does not take is refused by the rules where it is written.
  for (subject, name, object) in [
    ("user:*", "viewer", "svc-a/doc:1"),
    ("public:anyone", "viewer", "svc-a/doc:1"),
    ("service:svc-b", "viewer", "svc-a/doc:*"),
    ("link:ABCDEF", "viewer", "svc-a/doc:1"),
    ("service:", "viewer", "svc-a/doc:1"),
    ("link:00", "viewer", "svc-a/doc:1"),
  ] {
    for method in [Method::PUT, Method::DELETE] {
      let (status, said) =
        asked(&app, method.clone(), "/relations", TOKEN, relation(subject, name, object)).await;
      assert_eq!(status, StatusCode::BAD_REQUEST, "{method} {subject} {name} {object}: {said}");
    }
  }
  for (subject, name) in [("service:svc-b", "owner"), ("svc-b/job:1", "owner"), ("svc-b/job:1", "admin")] {
    let (status, said) =
      asked(&app, Method::PUT, "/relations", TOKEN, relation(subject, name, "svc-a/doc:1")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{subject} {name}: {said}");
  }
}

#[tokio::test]
async fn what_is_given_for_every_object_of_a_kind_is_held_on_each_and_counted_whole() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  run_move(scratch.db(), MoveAsk::default()).await.unwrap();

  let company = unit(&scratch, "company-a", None).await;
  let reader = format!("user:{}", placed(&scratch, "member-a", company).await);
  let other = format!("user:{}", placed(&scratch, "member-b", company).await);
  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();

  declared_tuple(&scratch, "svc-a/doc:*", "viewer", "bmo_service", "svc-b").await;
  declared_tuple(&scratch, "svc-a/doc:*", "act_for", "bmo_service", "svc-b").await;
  written(&app, Method::PUT, &other, "viewer", "svc-a/doc:1").await;

  // The service reads every document, and a document of another kind or another service is none of them.
  assert!(holds(&app, "service:svc-b", "viewer", "svc-a/doc:1").await);
  assert!(holds(&app, "service:svc-b", "viewer", "svc-a/doc:2").await);
  assert!(!holds(&app, "service:svc-b", "editor", "svc-a/doc:2").await);
  assert!(!holds(&app, "service:svc-b", "viewer", "svc-a/note:1").await);
  assert!(!holds(&app, "service:svc-b", "viewer", "svc-c/doc:1").await);
  assert!(!holds(&app, &reader, "viewer", "svc-a/doc:1").await);

  // The act of acting is no viewing, and holds only on its own kind.
  assert!(holds(&app, "service:svc-b", "act_for", "svc-a/doc:1").await);
  assert!(holds(&app, "service:svc-b", "viewer", "svc-a/doc:*").await);

  // The four ways to ask answer the same: the subjects of one document name the service beside the person who
  // was given it, and the objects of the kind are every one for the service and only the one for the person.
  let (_, said) = asked(
    &app,
    Method::POST,
    "/relations/subjects",
    TOKEN,
    json!({ "relation": "viewer", "object": "svc-a/doc:1" }),
  )
  .await;
  let mut listed: Vec<&str> =
    said["subjects"].as_array().unwrap().iter().map(|one| one.as_str().unwrap()).collect();
  listed.retain(|one| !one.starts_with("user:") || *one == other);
  assert_eq!(listed, vec![other.as_str(), "service:svc-b"]);
  assert_eq!(
    objects(&app, "service:svc-b", "viewer", "svc-a/doc").await,
    json!({ "every": true, "objects": [] })
  );
  assert_eq!(
    objects(&app, &other, "viewer", "svc-a/doc").await,
    json!({ "every": false, "objects": ["svc-a/doc:1"] })
  );
  assert_eq!(
    objects(&app, "service:svc-b", "editor", "svc-a/doc").await,
    json!({ "every": false, "objects": [] })
  );

  // Checked at once, the answers are the same.
  let (status, said) = asked(
    &app,
    Method::POST,
    "/relations/checks",
    TOKEN,
    json!({ "checks": [
      relation("service:svc-b", "viewer", "svc-a/doc:9"),
      relation(&other, "viewer", "svc-a/doc:9"),
    ] }),
  )
  .await;
  assert_eq!((status, said), (StatusCode::OK, json!({ "allowed": [true, false] })));
}

#[tokio::test]
async fn checks_asked_at_once_are_answered_as_each_asked_alone() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  let administrator = run_move(scratch.db(), MoveAsk::default()).await.unwrap().administrator.unwrap();

  let company = unit(&scratch, "company-a", None).await;
  let team = unit(&scratch, "team-a", Some(company)).await;
  let owner = placed(&scratch, "member-a", team).await;
  let reader = placed(&scratch, "member-b", team).await;
  let head = placed(&scratch, "head-a", company).await;

  scratch
    .run(
      r#"INSERT INTO "relation_tuples"
           ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
         VALUES ('organization', $1, 'manager', 'user', $2, '')"#,
      vec![company.to_string().into(), head.to_string().into()],
    )
    .await;

  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();
  let subjects = [
    format!("user:{administrator}"),
    format!("user:{owner}"),
    format!("user:{reader}"),
    format!("user:{head}"),
    "user:999999".to_owned(),
    format!("unit:{team}"),
    "service:svc-b".to_owned(),
  ];
  let [_, owner, reader, ..] = &subjects;

  written(&app, Method::PUT, owner, "owner", "artifact/document:1").await;
  written(&app, Method::PUT, &format!("unit:{team}"), "owner", "artifact/document:2").await;
  written(&app, Method::PUT, reader, "viewer", "artifact/document:3").await;
  written(&app, Method::PUT, reader, "member", "artifact/document:3").await;
  declared_tuple(&scratch, "artifact/note:*", "viewer", "user", reader.trim_start_matches("user:")).await;
  declared_tuple(&scratch, "artifact/note:*", "editor", "bmo_service", "svc-b").await;

  let objects = [
    "artifact/document:1",
    "artifact/note:1",
    "artifact/document:2",
    "artifact/document:3",
    "artifact/note:2",
    "artifact/document:4",
  ];
  let mut checks = vec![
    relation(&subjects[0], "admin", "platform:root"),
    relation(owner, "owner", "agency/agent:agent-a"),
  ];
  for object in objects {
    for subject in &subjects {
      for name in ["owner", "editor", "viewer", "member", "admin"] {
        checks.push(relation(subject, name, object));
      }
    }
  }

  let mut alone = Vec::new();
  for check in &checks {
    let text = |key: &str| check[key].as_str().unwrap();
    alone.push(holds(&app, text("subject"), text("relation"), text("object")).await);
  }

  let (status, said) =
    asked(&app, Method::POST, "/relations/checks", TOKEN, json!({ "checks": checks })).await;
  assert_eq!((status, said), (StatusCode::OK, json!({ "allowed": alone })));
}
