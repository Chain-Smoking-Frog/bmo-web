//! Tree editing by a unit's heads (docs/accounts.md, 「Companies and organisation units」): a head edits under their
//! unit only where the head above opened it, within it alone, and never deletes people with it; the administrator
//! edits as before.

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

/// A company with a division under it, a team under that and a squad under the team, a person in the squad; the
/// company's head, the division's head and a member who heads nothing, the three placed in the company.
struct World {
  scratch: Scratch,
  app: Router,
  administrator: i32,
  company: i32,
  division: i32,
  team: i32,
  squad: i32,
  company_head: i32,
  division_head: i32,
  bystander: i32,
}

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

async fn world() -> World {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  run_move(scratch.db(), MoveAsk::default()).await.unwrap();
  let administrator = one(scratch.db(), r#"SELECT "id" FROM "users" WHERE "username" = 'boss'"#, vec![])
    .await
    .unwrap()
    .unwrap()
    .try_get::<i32>("", "id")
    .unwrap();
  let company = unit(&scratch, "company-b", None).await;
  let division = unit(&scratch, "division-b", Some(company)).await;
  let team = unit(&scratch, "team-b", Some(division)).await;
  let squad = unit(&scratch, "squad-b", Some(team)).await;
  let company_head = placed(&scratch, "agent-a", company).await;
  let division_head = placed(&scratch, "agent-b", company).await;
  let bystander = placed(&scratch, "member-c", company).await;

  placed(&scratch, "member-squad", squad).await;

  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();
  let world = World {
    scratch,
    app,
    administrator,
    company,
    division,
    team,
    squad,
    company_head,
    division_head,
    bystander,
  };

  for (unit, head) in [(company, company_head), (division, division_head)] {
    let (status, said) = world.admin(Method::PUT, &format!("/units/{unit}/heads/{head}"), None).await;
    assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  }

  world
}

impl World {
  async fn as_role(
    &self,
    method: Method,
    path: &str,
    body: Option<Value>,
    user: i32,
    role: &str,
  ) -> (StatusCode, Value) {
    let request = Request::builder()
      .method(method)
      .uri(path)
      .header("x-real-ip", "127.0.0.1")
      .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
      .header(header::CONTENT_TYPE, "application/json")
      .header("owner-key", user.to_string())
      .header("owner-role", role)
      .body(body.map(|body| Body::from(body.to_string())).unwrap_or_else(Body::empty))
      .unwrap();
    let answer = self.app.clone().oneshot(request).await.unwrap();
    let status = answer.status();
    let bytes = answer.into_body().collect().await.unwrap().to_bytes();
    let said = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() };

    (status, said)
  }

  async fn admin(&self, method: Method, path: &str, body: Option<Value>) -> (StatusCode, Value) {
    self.as_role(method, path, body, self.administrator, "administrator").await
  }

  async fn member(
    &self,
    user: i32,
    method: Method,
    path: &str,
    body: Option<Value>,
  ) -> (StatusCode, Value) {
    self.as_role(method, path, body, user, "member").await
  }

  async fn name_of(&self, unit: i32) -> String {
    one(
      self.scratch.db(),
      r#"SELECT "name" FROM "organizations" WHERE "id" = $1"#,
      vec![unit.into()],
    )
    .await
    .unwrap()
    .unwrap()
    .try_get("", "name")
    .unwrap()
  }

  async fn open(&self, unit: i32, by: i32) {
    let (status, said) = self
      .member(by, Method::PUT, &format!("/units/{unit}/tree-edit"), Some(json!({ "open": true })))
      .await;
    assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  }
}

fn refused(answer: (StatusCode, Value), status: StatusCode, code: &str) {
  assert_eq!((answer.0, answer.1["code"].as_str()), (status, Some(code)), "{}", answer.1);
}

#[tokio::test]
async fn a_head_the_unit_above_did_not_open_is_refused_and_no_head_opens_their_own() {
  let world = world().await;
  let head = world.division_head;
  let (division, team) = (world.division, world.team);

  refused(
    world
      .member(head, Method::POST, "/units", Some(json!({ "name": "new", "parent": division })))
      .await,
    StatusCode::FORBIDDEN,
    "forbidden",
  );
  refused(
    world
      .member(head, Method::PATCH, &format!("/units/{team}"), Some(json!({ "name": "renamed" })))
      .await,
    StatusCode::FORBIDDEN,
    "forbidden",
  );
  refused(
    world.member(head, Method::GET, &format!("/units/{team}/removal"), None).await,
    StatusCode::FORBIDDEN,
    "forbidden",
  );
  refused(
    world
      .member(
        head,
        Method::PUT,
        &format!("/units/{division}/tree-edit"),
        Some(json!({ "open": true })),
      )
      .await,
    StatusCode::FORBIDDEN,
    "forbidden",
  );
  // A company is opened by the administrator alone, its own head included.
  refused(
    world
      .member(
        world.company_head,
        Method::PUT,
        &format!("/units/{}/tree-edit", world.company),
        Some(json!({ "open": true })),
      )
      .await,
    StatusCode::FORBIDDEN,
    "forbidden",
  );
  assert_eq!(world.name_of(team).await, "team-b");
}

#[tokio::test]
async fn a_head_the_unit_above_opened_adds_renames_moves_and_deletes_within_their_unit() {
  let world = world().await;
  let head = world.division_head;
  let (company, division, team) = (world.company, world.division, world.team);

  world.open(division, world.company_head).await;

  let (status, made) = world
    .member(head, Method::POST, "/units", Some(json!({ "name": "new", "parent": division })))
    .await;
  assert_eq!(status, StatusCode::CREATED, "{made}");
  let made = made["id"].as_i64().unwrap();

  let (status, said) = world
    .member(head, Method::PATCH, &format!("/units/{team}"), Some(json!({ "name": "renamed" })))
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(world.name_of(team).await, "renamed");

  let (status, said) = world
    .member(head, Method::PATCH, &format!("/units/{made}"), Some(json!({ "parent": team })))
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["parent"], team);

  let (status, read) = world.member(head, Method::GET, &format!("/units/{made}/removal"), None).await;
  assert_eq!(status, StatusCode::OK, "{read}");
  let (status, said) = world
    .member(head, Method::DELETE, &format!("/units/{made}"), Some(json!({ "units": {} })))
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");

  // The open unit itself is the head above's to edit, and a company is never a head's to make.
  refused(
    world
      .member(head, Method::PATCH, &format!("/units/{division}"), Some(json!({ "name": "x" })))
      .await,
    StatusCode::FORBIDDEN,
    "forbidden",
  );
  refused(
    world.member(head, Method::POST, "/units", Some(json!({ "name": "company-c" }))).await,
    StatusCode::FORBIDDEN,
    "forbidden",
  );
  // A move out of the open unit is refused, and nothing changes.
  refused(
    world
      .member(
        head,
        Method::PATCH,
        &format!("/units/{team}"),
        Some(json!({ "name": "out", "parent": company })),
      )
      .await,
    StatusCode::FORBIDDEN,
    "forbidden",
  );
  assert_eq!(world.name_of(team).await, "renamed");
  // A unit that does not stand is absent before it is refused.
  refused(
    world.member(head, Method::PATCH, "/units/999999", Some(json!({ "name": "x" }))).await,
    StatusCode::NOT_FOUND,
    "not-found",
  );
}

#[tokio::test]
async fn a_head_never_deletes_a_unit_people_stand_in() {
  let world = world().await;
  let head = world.division_head;

  world.open(world.division, world.company_head).await;

  let (status, read) =
    world.member(head, Method::GET, &format!("/units/{}/removal", world.team), None).await;
  assert_eq!(status, StatusCode::OK, "{read}");
  assert_eq!(read["refusal"], "unit-holds-people");
  refused(
    world
      .member(head, Method::DELETE, &format!("/units/{}", world.team), Some(json!({ "units": {} })))
      .await,
    StatusCode::CONFLICT,
    "unit-holds-people",
  );
  assert_eq!(world.name_of(world.squad).await, "squad-b");
}

#[tokio::test]
async fn the_tree_read_says_what_each_reader_may_do() {
  let world = world().await;
  let (company, division, team, squad) = (world.company, world.division, world.team, world.squad);

  world.open(division, world.company_head).await;

  let flags = |said: &Value| -> Vec<(i64, bool, bool, bool, bool)> {
    said["units"]
      .as_array()
      .unwrap()
      .iter()
      .map(|row| {
        let flag = |name: &str| row[name].as_bool().unwrap();
        (
          row["id"].as_i64().unwrap(),
          flag("open"),
          flag("mayOpen"),
          flag("mayEditUnder"),
          flag("mayEdit"),
        )
      })
      .collect()
  };
  let path = format!("/units/tree?company={company}");

  let (status, said) = world.member(world.division_head, Method::GET, &path, None).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["units"][0]["parent"], company, "the reached top unit names its parent");
  assert_eq!(
    flags(&said),
    vec![
      (i64::from(division), true, false, true, false),
      (i64::from(team), false, true, true, true),
      (i64::from(squad), false, true, true, true),
    ]
  );

  let (status, said) = world.member(world.company_head, Method::GET, &path, None).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["units"][0]["parent"], Value::Null);
  assert_eq!(
    flags(&said),
    vec![
      (i64::from(company), false, false, false, false),
      (i64::from(division), true, true, true, false),
      (i64::from(team), false, true, true, true),
      (i64::from(squad), false, true, true, true),
    ]
  );

  let (status, said) = world.admin(Method::GET, &path, None).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert!(flags(&said).iter().all(|(_, _, may_open, under, edit)| *may_open && *under && *edit));
  assert_eq!(flags(&said).len(), 4);

  refused(
    world.member(world.bystander, Method::GET, &path, None).await,
    StatusCode::NOT_FOUND,
    "not-found",
  );
  refused(
    world.admin(Method::GET, "/units/tree", None).await,
    StatusCode::BAD_REQUEST,
    "bad-request",
  );
}

#[tokio::test]
async fn the_administrator_edits_as_before_and_closes_what_a_head_opened() {
  let world = world().await;
  let (company, division, team) = (world.company, world.division, world.team);

  let (status, made) = world
    .admin(Method::POST, "/units", Some(json!({ "name": "new", "parent": company })))
    .await;
  assert_eq!(status, StatusCode::CREATED, "{made}");
  let made = made["id"].as_i64().unwrap();
  let (status, said) = world
    .admin(Method::PATCH, &format!("/units/{team}"), Some(json!({ "parent": made })))
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let (status, said) = world
    .admin(Method::PATCH, &format!("/units/{team}"), Some(json!({ "parent": division })))
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let (status, said) = world
    .admin(Method::DELETE, &format!("/units/{made}"), Some(json!({ "units": {} })))
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");

  world.open(division, world.company_head).await;
  // The platform administrator opens and closes any unit, a company among them, in whatever role he calls.
  world.open(company, world.administrator).await;
  let (status, said) = world
    .admin(Method::PUT, &format!("/units/{division}/tree-edit"), Some(json!({ "open": false })))
    .await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  refused(
    world
      .member(
        world.division_head,
        Method::PATCH,
        &format!("/units/{team}"),
        Some(json!({ "name": "x" })),
      )
      .await,
    StatusCode::FORBIDDEN,
    "forbidden",
  );
}
