//! The delegation chain (docs/accounts.md, 「The delegation chain」 and 「Tests」): resolution over a chain held in
//! memory, by each mode, under a lock and through rules; the routes on a scratch database — declaring a kind, who
//! writes which link, a lock withholding the links below it, rules and groups.

use std::collections::HashMap;
use std::sync::Arc;

use crate::support::{Scratch, console_hash, ready};
use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bmo_web_client::{ChainDelegation, ChainKind, ChainLevel, ChainMode, ChainPersonWriter, ChainShape};
use bmo_web_server::agency::PersonNode;
use bmo_web_server::chain::{Entry, Link, Path, Who, resolve_on};
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::routes::in_force;
use bmo_web_server::users::set_sign_in;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

const TOKEN: &str = "the server's token";

// ---------------------------------------------------------------------------------------------------------
// Resolution over a chain held in memory

/// A kind of the shape and mode, held at every level.
fn kind(shape: ChainShape, mode: ChainMode, rules: bool, default: Option<Value>) -> ChainKind {
  ChainKind {
    key: "test.setting".to_owned(),
    declared_by: "unit-a".to_owned(),
    description: String::new(),
    shape,
    choices: vec!["a".to_owned(), "b".to_owned(), "c".to_owned()],
    mode,
    default,
    rules,
    levels: vec![ChainLevel::Platform, ChainLevel::Unit, ChainLevel::Person],
    unit_permission: "manage".to_owned(),
    person_writer: ChainPersonWriter::Heads,
    person_raises: false,
    titles: Default::default(),
  }
}

fn said(value: Value) -> Entry {
  Entry {
    value: Some(value),
    ..Entry::default()
  }
}

fn locked(value: Option<Value>) -> Entry {
  Entry {
    value,
    delegation: ChainDelegation::Lock,
    ..Entry::default()
  }
}

fn ruled(value: Option<Value>, rules: Vec<(Who, Value)>) -> Entry {
  Entry {
    value,
    rules,
    ..Entry::default()
  }
}

/// A person, 9, standing in unit 3, under unit 2, under the company, 1.
fn person_path() -> Path {
  Path::of_person(vec![1, 2, 3], 9)
}

fn held(entries: Vec<(Link, Entry)>) -> HashMap<Link, Entry> {
  entries.into_iter().collect()
}

#[test]
fn the_nearest_value_stands_and_the_default_where_none_is_said() {
  let text = kind(ChainShape::Text, ChainMode::Nearest, false, Some(json!("default")));
  let path = person_path();

  let none = resolve_on(&text, &path, &HashMap::new(), &[]);
  assert_eq!((none.value, none.from), (Some(json!("default")), None));

  let entries =
    held(vec![(Link::Platform, said(json!("platform"))), (Link::Unit(2), said(json!("centre")))]);
  let resolved = resolve_on(&text, &path, &entries, &[]);
  assert_eq!(resolved.value, Some(json!("centre")));
  assert_eq!(resolved.from, Some(Link::Unit(2)));
  assert_eq!(resolved.layers.len(), 2);

  let mut entries = entries;
  entries.insert(Link::Person(9), said(json!("own")));
  let resolved = resolve_on(&text, &path, &entries, &[]);
  assert_eq!((resolved.value, resolved.from), (Some(json!("own")), Some(Link::Person(9))));
}

#[test]
fn a_person_raises_a_kind_that_raises_at_their_link_and_never_lowers_what_a_link_above_said() {
  let path = person_path();
  let mut raises = kind(ChainShape::Flag, ChainMode::Nearest, false, Some(json!(false)));
  raises.person_raises = true;

  // The company said `true`: what stands is its word, and the link the value came from is its own.
  let entries = held(vec![(Link::Unit(1), said(json!(true)))]);
  let resolved = resolve_on(&raises, &path, &entries, &[]);
  assert_eq!((resolved.value, resolved.from), (Some(json!(true)), Some(Link::Unit(1))));

  // The person said `false` under it: kept, unread, and the company's word stands over it.
  let mut entries = entries;
  entries.insert(Link::Person(9), said(json!(false)));
  let shadowed = resolve_on(&raises, &path, &entries, &[]);
  assert_eq!((shadowed.value.clone(), shadowed.from), (Some(json!(true)), Some(Link::Unit(1))));
  assert_eq!(
    shadowed
      .layers
      .iter()
      .map(|layer| (layer.link, layer.value.clone()))
      .collect::<Vec<_>>(),
    [(Link::Unit(1), json!(true)), (Link::Person(9), json!(false))],
    "the person's own word stays among the layers"
  );

  // Their own `true` under the company's is no more theirs than their `false` is.
  let mut theirs = entries.clone();
  theirs.insert(Link::Person(9), said(json!(true)));
  let resolved = resolve_on(&raises, &path, &theirs, &[]);
  assert_eq!((resolved.value, resolved.from), (Some(json!(true)), Some(Link::Unit(1))));

  // The nearest word below their own link is what binds them: a head of the centre took the company's word down,
  // which the rule leaves a unit's link free to do, and the person's own word stands again.
  let entries = held(vec![
    (Link::Unit(1), said(json!(true))),
    (Link::Unit(2), said(json!(false))),
    (Link::Person(9), said(json!(false))),
  ]);
  let resolved = resolve_on(&raises, &path, &entries, &[]);
  assert_eq!((resolved.value, resolved.from), (Some(json!(false)), Some(Link::Person(9))));

  // The company lets go: what the person said stands of itself.
  let entries = held(vec![(Link::Person(9), said(json!(false)))]);
  let resolved = resolve_on(&raises, &path, &entries, &[]);
  assert_eq!((resolved.value, resolved.from), (Some(json!(false)), Some(Link::Person(9))));

  // An app standing on only because its publisher declared it so is the person's own: the default is nothing they
  // take down from, so their word, said or kept, stands.
  let mut by_default = kind(ChainShape::Flag, ChainMode::Nearest, false, Some(json!(true)));
  by_default.person_raises = true;
  let resolved = resolve_on(&by_default, &path, &HashMap::new(), &[]);
  assert_eq!((resolved.value, resolved.from), (Some(json!(true)), None));
  let entries = held(vec![(Link::Person(9), said(json!(false)))]);
  let resolved = resolve_on(&by_default, &path, &entries, &[]);
  assert_eq!((resolved.value, resolved.from), (Some(json!(false)), Some(Link::Person(9))));

  // A unit as the subject is bound by nothing here.
  let unit = Path::of_units(vec![1, 2]);
  let entries = held(vec![(Link::Unit(1), said(json!(true))), (Link::Unit(2), said(json!(false)))]);
  let resolved = resolve_on(&raises, &unit, &entries, &[]);
  assert_eq!((resolved.value, resolved.from), (Some(json!(false)), Some(Link::Unit(2))));

  // Without the declaration the nearest word stands as it always did.
  let plain = kind(ChainShape::Flag, ChainMode::Nearest, false, Some(json!(false)));
  let entries = held(vec![(Link::Unit(1), said(json!(true))), (Link::Person(9), said(json!(false)))]);
  let resolved = resolve_on(&plain, &path, &entries, &[]);
  assert_eq!((resolved.value, resolved.from), (Some(json!(false)), Some(Link::Person(9))));
}

#[test]
fn a_lock_above_cuts_what_the_links_below_it_say() {
  let text = kind(ChainShape::Text, ChainMode::Nearest, false, None);
  let path = person_path();

  // The company locks its value: the centre's and the person's own are kept and not read.
  let entries = held(vec![
    (Link::Platform, said(json!("platform"))),
    (Link::Unit(1), locked(Some(json!("company")))),
    (Link::Unit(2), said(json!("centre"))),
    (Link::Person(9), said(json!("own"))),
  ]);
  let resolved = resolve_on(&text, &path, &entries, &[]);
  assert_eq!(resolved.value, Some(json!("company")));
  assert_eq!(resolved.locked_by, Some(Link::Unit(1)));
  assert_eq!(
    resolved.layers.iter().map(|layer| layer.link).collect::<Vec<_>>(),
    [Link::Platform, Link::Unit(1)]
  );

  // A lock holding no value of its own stands for what is above it, and the farthest of two locks cuts.
  let entries = held(vec![
    (Link::Platform, said(json!("platform"))),
    (Link::Unit(1), locked(None)),
    (Link::Unit(2), locked(Some(json!("centre")))),
  ]);
  let resolved = resolve_on(&text, &path, &entries, &[]);
  assert_eq!((resolved.value, resolved.locked_by), (Some(json!("platform")), Some(Link::Unit(1))));

  // A lock on the subject's own link binds nothing below it, there being nothing below.
  let unit = Path::of_units(vec![1, 2]);
  let entries = held(vec![
    (Link::Platform, said(json!("platform"))),
    (Link::Unit(2), locked(Some(json!("own")))),
  ]);
  let resolved = resolve_on(&text, &unit, &entries, &[]);
  assert_eq!((resolved.value, resolved.locked_by), (Some(json!("own")), None));
}

#[test]
fn a_narrowing_kind_takes_the_narrowest_and_no_link_widens_it() {
  let path = person_path();

  let amount = kind(ChainShape::Amount, ChainMode::Narrowing, false, Some(json!("unlimited")));
  assert_eq!(resolve_on(&amount, &path, &HashMap::new(), &[]).value, Some(json!("unlimited")));
  let entries = held(vec![
    (Link::Platform, said(json!("unlimited"))),
    (Link::Unit(1), said(json!(500))),
    (Link::Unit(3), said(json!(900))),
  ]);
  assert_eq!(resolve_on(&amount, &path, &entries, &[]).value, Some(json!(500)));

  let keys = kind(ChainShape::Keys, ChainMode::Narrowing, false, None);
  let entries = held(vec![
    (Link::Platform, said(json!(["a", "b", "c"]))),
    (Link::Unit(2), said(json!(["c", "a"]))),
  ]);
  assert_eq!(resolve_on(&keys, &path, &entries, &[]).value, Some(json!(["c", "a"])));
  let mut entries = entries;
  entries.insert(Link::Person(9), said(json!(["b", "a"])));
  assert_eq!(resolve_on(&keys, &path, &entries, &[]).value, Some(json!(["a"])));

  let flag = kind(ChainShape::Flag, ChainMode::Narrowing, false, None);
  let entries = held(vec![(Link::Unit(1), said(json!(false))), (Link::Person(9), said(json!(true)))]);
  assert_eq!(resolve_on(&flag, &path, &entries, &[]).value, Some(json!(false)));
}

#[test]
fn a_layered_kind_answers_every_link_top_first() {
  let layered = kind(ChainShape::Json, ChainMode::Layered, false, None);
  let entries = held(vec![
    (Link::Person(9), said(json!({ "at": "person" }))),
    (Link::Platform, said(json!({ "at": "platform" }))),
    (Link::Unit(2), said(json!({ "at": "centre" }))),
  ]);
  let resolved = resolve_on(&layered, &person_path(), &entries, &[]);

  assert_eq!(resolved.value, None);
  assert_eq!(
    resolved.layers.iter().map(|layer| layer.link).collect::<Vec<_>>(),
    [Link::Platform, Link::Unit(2), Link::Person(9)]
  );
}

#[test]
fn a_person_s_rule_comes_before_a_group_s_before_a_unit_s_before_the_link_s_own() {
  let text = kind(ChainShape::Text, ChainMode::Nearest, true, None);
  let path = person_path();
  let rules = |with: Vec<(Who, Value)>| held(vec![(Link::Unit(1), ruled(Some(json!("company")), with))]);
  let answer = |entries: &HashMap<Link, Entry>, groups: &[i64]| {
    let resolved = resolve_on(&text, &path, entries, groups);

    (resolved.value.unwrap(), resolved.rule)
  };

  let all = vec![
    (Who::Unit(2), json!("centre's people")),
    (Who::Unit(3), json!("team's people")),
    (Who::Group(7), json!("group")),
    (Who::Person(9), json!("person")),
  ];
  assert_eq!(answer(&rules(all.clone()), &[7]), (json!("person"), Some(Who::Person(9))));
  assert_eq!(answer(&rules(all[..3].to_vec()), &[7]), (json!("group"), Some(Who::Group(7))));
  // Not in the group: the rule of the unit nearest the person stands.
  assert_eq!(answer(&rules(all[..3].to_vec()), &[]), (json!("team's people"), Some(Who::Unit(3))));
  assert_eq!(
    answer(&rules(vec![(Who::Person(8), json!("someone else"))]), &[]),
    (json!("company"), None)
  );

  // Of two groups, the one made first stands; under a narrowing kind, the narrowest.
  let two = rules(vec![(Who::Group(5), json!("first")), (Who::Group(7), json!("second"))]);
  assert_eq!(answer(&two, &[5, 7]), (json!("first"), Some(Who::Group(5))));
  let amount = kind(ChainShape::Amount, ChainMode::Narrowing, true, None);
  let two = held(vec![(
    Link::Unit(1),
    ruled(None, vec![(Who::Group(5), json!(300)), (Who::Group(7), json!(100))]),
  )]);
  let resolved = resolve_on(&amount, &path, &two, &[5, 7]);
  assert_eq!((resolved.value, resolved.layers[0].rule), (Some(json!(100)), Some(Who::Group(7))));
}

#[test]
fn the_nearer_link_comes_before_a_rule_of_a_farther_one() {
  let text = kind(ChainShape::Text, ChainMode::Nearest, true, None);
  let entries = held(vec![
    (
      Link::Unit(1),
      ruled(None, vec![(Who::Person(9), json!("company's word for the person"))]),
    ),
    (Link::Unit(3), said(json!("team"))),
  ]);
  let resolved = resolve_on(&text, &person_path(), &entries, &[]);

  assert_eq!(
    (resolved.value, resolved.from, resolved.rule),
    (Some(json!("team")), Some(Link::Unit(3)), None)
  );

  // A unit as the subject is answered by the rules naming a unit on its path alone.
  let entries = held(vec![(
    Link::Unit(1),
    ruled(
      Some(json!("company")),
      vec![(Who::Person(9), json!("person")), (Who::Unit(2), json!("centre"))],
    ),
  )]);
  let resolved = resolve_on(&text, &Path::of_units(vec![1, 2]), &entries, &[]);
  assert_eq!(resolved.value, Some(json!("centre")));
}

// ---------------------------------------------------------------------------------------------------------
// The routes

/// A login a call is made for: its user and its role.
#[derive(Clone, Copy)]
struct Login(i32, &'static str);

/// A JSON request as the login, and the status and body it is answered with.
async fn asked(
  app: &Router,
  method: Method,
  path: &str,
  body: Option<Value>,
  login: Login,
) -> (StatusCode, Value) {
  let request = Request::builder()
    .method(method)
    .uri(path)
    .header("x-real-ip", "127.0.0.1")
    .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
    .header("owner-key", login.0.to_string())
    .header("owner-role", login.1);
  let request = match body {
    Some(body) => request
      .header(header::CONTENT_TYPE, "application/json")
      .body(Body::from(body.to_string())),
    None => request.body(Body::empty()),
  };
  let answer = app.clone().oneshot(request.unwrap()).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();
  let said = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() };

  (status, said)
}

/// A company with a centre under it and a team under the centre, a person standing in the team, one who heads the
/// centre, one who heads the company, and one standing in another company.
struct Tree {
  app: Router,
  admin: Login,
  company: i64,
  centre: i64,
  team: i64,
  person: Login,
  centre_head: Login,
  company_head: Login,
  outsider: Login,
  // The tree's database, standing as long as the tree does.
  _scratch: Scratch,
}

async fn unit(app: &Router, admin: Login, name: &str, parent: Option<i64>) -> i64 {
  let (status, made) =
    asked(app, Method::POST, "/units", Some(json!({ "name": name, "parent": parent })), admin).await;

  assert_eq!(status, StatusCode::CREATED, "{made}");

  made["id"].as_i64().unwrap()
}

async fn person(scratch: &Scratch, app: &Router, admin: Login, name: &str, unit: i64, head: bool) -> Login {
  let user = set_sign_in(scratch.db(), name, "the password", false).await.unwrap().user;
  let (status, said) =
    asked(app, Method::PUT, &format!("/users/{user}/unit"), Some(json!({ "unit": unit })), admin).await;

  assert_eq!(status, StatusCode::OK, "{said}");

  if head {
    let (status, said) = asked(app, Method::PUT, &format!("/units/{unit}/heads/{user}"), None, admin).await;

    assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  }

  Login(user, "member")
}

async fn tree() -> Tree {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;

  let moved = run_move(scratch.db(), MoveAsk::default()).await.unwrap();
  let admin = Login(moved.administrator.expect("the move names the administrator"), "administrator");
  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();
  let company = unit(&app, admin, "company-a", None).await;
  let centre = unit(&app, admin, "centre-a", Some(company)).await;
  let team = unit(&app, admin, "team-a", Some(centre)).await;
  let other = unit(&app, admin, "company-b", None).await;

  Tree {
    person: person(&scratch, &app, admin, "agent-a", team, false).await,
    centre_head: person(&scratch, &app, admin, "agent-b", centre, true).await,
    company_head: person(&scratch, &app, admin, "agent-c", company, true).await,
    outsider: person(&scratch, &app, admin, "agent-d", other, false).await,
    app,
    admin,
    company,
    centre,
    team,
    _scratch: scratch,
  }
}

impl Tree {
  async fn ask(
    &self,
    method: Method,
    path: &str,
    body: Option<Value>,
    login: Login,
  ) -> (StatusCode, Value) {
    asked(&self.app, method, path, body, login).await
  }

  async fn declare(&self, declaration: Value) -> (StatusCode, Value) {
    let key = declaration["key"].as_str().unwrap().to_owned();

    self
      .ask(Method::PUT, &format!("/chain/kinds/{key}"), Some(declaration), self.admin)
      .await
  }

  /// A link's value written by a login, answered by its status.
  async fn value(&self, key: &str, link: &str, value: Value, login: Login) -> StatusCode {
    let path = format!("/chain/kinds/{key}/links/{link}/value");
    let (status, said) = self.ask(Method::PUT, &path, Some(json!({ "value": value })), login).await;

    if status != StatusCode::OK {
      assert!(said["code"].is_string(), "{said}");
    }

    status
  }

  /// A login made a head of a unit below the company, by sumida's `manager` on it, as the company's head names
  /// them, the administrator among them.
  async fn head(&self, unit: i64, login: Login) {
    let (status, said) = self
      .ask(Method::PUT, &format!("/units/{unit}/heads/{}", login.0), None, self.company_head)
      .await;

    assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  }

  async fn resolve(&self, key: &str, query: &str) -> Value {
    let (status, said) = self
      .ask(Method::GET, &format!("/chain/kinds/{key}/resolve?{query}"), None, self.admin)
      .await;

    assert_eq!(status, StatusCode::OK, "{said}");

    said
  }
}

#[tokio::test]
async fn a_kind_is_declared_by_its_unit_and_held_to_its_shape() {
  let tree = tree().await;
  let declaration = json!({
    "key": "test.limit", "declaredBy": "unit-a", "shape": "amount", "mode": "narrowing",
    "default": "unlimited", "rules": true, "levels": ["platform", "unit", "person"],
  });

  let (status, said) = tree.declare(declaration.clone()).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(
    (said["unitPermission"].clone(), said["personWriter"].clone()),
    (json!("manage"), json!("heads"))
  );

  // The service's own consumers declared theirs as it stood; every kind is listed by its key.
  let (_, said) = tree.ask(Method::GET, "/chain/kinds", None, tree.person).await;
  let keys: Vec<&str> = said["kinds"]
    .as_array()
    .unwrap()
    .iter()
    .map(|kind| kind["key"].as_str().unwrap())
    .collect();
  assert_eq!(
    keys,
    [
      "account.second-factor-required",
      "agent-profile.call-names",
      "agent-profile.given",
      "agent-profile.name",
      "agent-profile.personalize",
      "agent-profile.picture",
      "mail.system",
      "secret.kinds",
      "supply.accounts",
      "supply.credit-allowance",
      "supply.organisation",
      "supply.own",
      "supply.policy",
      "test.limit"
    ]
  );

  // Declared again by its own unit it changes; by another it is refused, and so is a shape out of its rules.
  let mut again = declaration.clone();
  again["description"] = json!("a limit");
  assert_eq!(tree.declare(again).await.0, StatusCode::OK);
  let mut elsewhere = declaration.clone();
  elsewhere["declaredBy"] = json!("unit-b");
  let (status, said) = tree.declare(elsewhere).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("kind-declared-elsewhere")));
  let (status, said) = tree
    .declare(json!({ "key": "test.words", "declaredBy": "unit-a", "shape": "text", "mode": "narrowing", "levels": ["unit"] }))
    .await;
  assert_eq!((status, said["code"].clone()), (StatusCode::BAD_REQUEST, json!("bad-kind")));

  // A kind that raises at a person's link alone is a flag under `nearest`.
  for (shape, mode) in [("text", "nearest"), ("flag", "narrowing")] {
    let (status, said) = tree
      .declare(json!({
        "key": "test.raises", "declaredBy": "unit-a", "shape": shape, "mode": mode,
        "levels": ["unit", "person"], "personRaises": true,
      }))
      .await;
    assert_eq!(
      (status, said["code"].clone()),
      (StatusCode::BAD_REQUEST, json!("bad-kind")),
      "{shape} {mode}"
    );
  }
  let (status, said) = tree
    .ask(Method::GET, "/chain/kinds/test.nothing/resolve?unit=1", None, tree.admin)
    .await;
  assert_eq!((status, said["code"].clone()), (StatusCode::NOT_FOUND, json!("no-such-kind")));

  // Once a link holds an entry, its shape and mode stand.
  assert_eq!(tree.value("test.limit", "platform", json!(500), tree.admin).await, StatusCode::OK);
  let mut reshaped = declaration;
  reshaped["mode"] = json!("nearest");
  let (status, said) = tree.declare(reshaped).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("kind-in-use")));
}

// "A json kind's value is written by its consumer alone": the chain's own write refuses it, but for the unit that
// declared the kind naming itself, which judged the value; and a resolution names every link of the subject's chain,
// whether or not it says anything.
#[tokio::test]
async fn a_json_value_is_written_by_its_declarer_and_a_resolution_names_the_subject_s_whole_path() {
  let tree = tree().await;
  let declaration = json!({
    "key": "test.shape", "declaredBy": "unit-a", "shape": "json", "mode": "nearest",
    "rules": false, "levels": ["platform", "unit", "person"],
  });

  assert_eq!(tree.declare(declaration).await.0, StatusCode::OK);

  let link = format!("unit:{}", tree.centre);
  let write = |declarer: Option<&'static str>| {
    let mut request = Request::builder()
      .method(Method::PUT)
      .uri(format!("/chain/kinds/test.shape/links/{link}/value"))
      .header("x-real-ip", "127.0.0.1")
      .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
      .header("owner-key", tree.centre_head.0.to_string())
      .header("owner-role", tree.centre_head.1)
      .header(header::CONTENT_TYPE, "application/json");

    if let Some(declarer) = declarer {
      request = request.header("declared-by", declarer);
    }

    request.body(Body::from(json!({ "value": { "roles": {} } }).to_string())).unwrap()
  };

  for (declarer, status) in [
    (None, StatusCode::CONFLICT),
    (Some("unit-b"), StatusCode::CONFLICT),
    (Some("unit-a"), StatusCode::OK),
  ] {
    let answer = tree.app.clone().oneshot(write(declarer)).await.unwrap();

    assert_eq!(answer.status(), status, "{declarer:?}");
  }

  let said = tree.resolve("test.shape", &format!("person={}", tree.person.0)).await;

  assert_eq!(said["value"], json!({ "roles": {} }));
  assert_eq!(
    said["path"],
    json!([
      "platform",
      format!("unit:{}", tree.company),
      format!("unit:{}", tree.centre),
      format!("unit:{}", tree.team),
      format!("person:{}", tree.person.0)
    ])
  );
}

#[tokio::test]
async fn who_writes_which_link_and_a_lock_withholds_every_link_below_it_from_everyone() {
  let tree = tree().await;
  let (person, centre_head, company_head) = (tree.person, tree.centre_head, tree.company_head);
  let (status, said) = tree
    .declare(json!({
      "key": "test.mode", "declaredBy": "unit-a", "shape": "text", "mode": "nearest",
      "levels": ["platform", "unit", "person"], "personWriter": "both",
    }))
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let company = format!("unit:{}", tree.company);
  let centre = format!("unit:{}", tree.centre);
  let own = format!("person:{}", person.0);

  // Each link is written by those who head it or a unit above it, a person's by them as well.
  assert_eq!(
    tree.value("test.mode", "platform", json!("platform"), company_head).await,
    StatusCode::FORBIDDEN
  );
  assert_eq!(tree.value("test.mode", "platform", json!("platform"), tree.admin).await, StatusCode::OK);
  assert_eq!(tree.value("test.mode", &company, json!("company"), company_head).await, StatusCode::OK);
  assert_eq!(
    tree.value("test.mode", &company, json!("company"), centre_head).await,
    StatusCode::FORBIDDEN
  );
  assert_eq!(
    tree.value("test.mode", &company, json!("company"), tree.outsider).await,
    StatusCode::FORBIDDEN
  );
  assert_eq!(tree.value("test.mode", &centre, json!("centre"), centre_head).await, StatusCode::OK);
  assert_eq!(
    tree.value("test.mode", &format!("unit:{}", tree.team), json!("team"), person).await,
    StatusCode::FORBIDDEN
  );
  assert_eq!(tree.value("test.mode", &own, json!("own"), person).await, StatusCode::OK);
  assert_eq!(
    tree
      .value("test.mode", &format!("person:{}", centre_head.0), json!("theirs"), person)
      .await,
    StatusCode::FORBIDDEN
  );
  assert_eq!(tree.value("test.mode", &own, json!(7), person).await, StatusCode::BAD_REQUEST);
  let (status, said) = tree
    .ask(
      Method::PUT,
      &format!("/chain/kinds/test.mode/links/{own}/delegation"),
      Some(json!({ "delegation": "allow" })),
      person,
    )
    .await;
  assert_eq!((status, said["code"].clone()), (StatusCode::BAD_REQUEST, json!("bad-link")));

  let said = tree.resolve("test.mode", &format!("person={}&link={centre}", person.0)).await;
  assert_eq!((said["value"].clone(), said["from"].clone()), (json!("own"), json!(own)));
  assert_eq!(said["link"]["mayChange"], true, "{said}");

  // The administrator made a head of the centre writes its link as any head does, before the lock.
  tree.head(tree.centre, tree.admin).await;
  let path = format!("/chain/kinds/test.mode/links/{centre}/value");
  let (status, said) = tree
    .ask(Method::PUT, &path, Some(json!({ "value": "administrator's" })), tree.admin)
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");

  // The company locks it: nobody below changes it, the administrator heading the centre among them, and the
  // company's value stands.
  let (status, said) = tree
    .ask(
      Method::PUT,
      &format!("/chain/kinds/test.mode/links/{company}/delegation"),
      Some(json!({ "delegation": "lock" })),
      company_head,
    )
    .await;
  assert_eq!((status, said["delegation"].clone()), (StatusCode::OK, json!("lock")));
  let (status, said) = tree.ask(Method::PUT, &path, Some(json!({ "value": "again" })), centre_head).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("locked")));
  assert_eq!(tree.value("test.mode", &own, json!("again"), person).await, StatusCode::CONFLICT);
  assert_eq!(tree.value("test.mode", &centre, json!("again"), tree.admin).await, StatusCode::CONFLICT);
  let (status, said) = tree
    .ask(Method::GET, &format!("/chain/kinds/test.mode/links/{centre}"), None, tree.admin)
    .await;
  assert_eq!((status, said["writable"].clone()), (StatusCode::OK, json!(false)), "{said}");
  assert_eq!(
    tree.value("test.mode", &company, json!("company again"), company_head).await,
    StatusCode::OK
  );

  let said = tree.resolve("test.mode", &format!("person={}&link={centre}", person.0)).await;
  assert_eq!((said["value"].clone(), said["from"].clone()), (json!("company again"), json!(company)));
  assert_eq!(said["lockedBy"], json!(company), "{said}");
  assert_eq!(
    (said["link"]["mayChange"].clone(), said["link"]["lockedBy"].clone()),
    (json!(false), json!(company))
  );
  let said = tree.resolve("test.mode", &format!("unit={}&link={company}", tree.team)).await;
  assert_eq!(said["link"]["mayChange"], true, "{said}");

  let (status, said) = tree
    .ask(Method::GET, &format!("/chain/kinds/test.mode/links/{centre}"), None, centre_head)
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(
    (said["value"].clone(), said["writable"].clone()),
    (json!("administrator's"), json!(false))
  );
  assert_eq!(said["lockedBy"], json!(company), "{said}");
  let (status, _) = tree
    .ask(Method::GET, &format!("/chain/kinds/test.mode/links/{centre}"), None, person)
    .await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, said) = tree
    .ask(Method::GET, &format!("/chain/kinds/test.mode/links/{own}"), None, person)
    .await;
  assert_eq!((status, said["value"].clone()), (StatusCode::OK, json!("own")));

  // The lock lifted, what stood below it stands again.
  let (status, _) = tree
    .ask(
      Method::PUT,
      &format!("/chain/kinds/test.mode/links/{company}/delegation"),
      Some(json!({ "delegation": "inherit" })),
      company_head,
    )
    .await;
  assert_eq!(status, StatusCode::OK);
  let said = tree.resolve("test.mode", &format!("person={}", person.0)).await;
  assert_eq!(said["value"], json!("own"), "{said}");

  // A json kind's value is its consumer's alone; its delegation is the chain's.
  let path = "/chain/kinds/supply.policy/links/platform";
  let (status, said) = tree
    .ask(Method::PUT, &format!("{path}/value"), Some(json!({ "value": {} })), tree.admin)
    .await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("consumer-written")));
  let (status, said) = tree
    .ask(
      Method::PUT,
      &format!("{path}/delegation"),
      Some(json!({ "delegation": "allow" })),
      tree.admin,
    )
    .await;
  assert_eq!((status, said["delegation"].clone()), (StatusCode::OK, json!("allow")));
}

// "A platform administrator every link" (docs/accounts.md, 「Who changes a link」): he writes, reads and clears his
// own link, every unit's and every other person's, heading none of them.
#[tokio::test]
async fn the_administrator_writes_every_unit_s_and_person_s_link_without_heading_it() {
  let tree = tree().await;
  let admin = tree.admin;
  let (status, said) = tree
    .declare(json!({
      "key": "test.head", "declaredBy": "unit-a", "shape": "text", "mode": "nearest",
      "levels": ["platform", "unit", "person"], "personWriter": "both",
    }))
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let company = format!("unit:{}", tree.company);
  let centre = format!("unit:{}", tree.centre);
  let theirs = format!("person:{}", tree.person.0);
  let entry = |link: &str| format!("/chain/kinds/test.head/links/{link}");

  assert_eq!(
    tree.value("test.head", &format!("person:{}", admin.0), json!("his"), admin).await,
    StatusCode::OK
  );
  for link in [&company, &centre, &theirs] {
    assert_eq!(tree.value("test.head", link, json!("x"), admin).await, StatusCode::OK, "{link}");

    let (status, said) = tree.ask(Method::GET, &entry(link), None, admin).await;

    assert_eq!((status, said["writable"].clone()), (StatusCode::OK, json!(true)), "{link}: {said}");
    assert_eq!(
      tree.ask(Method::DELETE, &entry(link), None, admin).await.0,
      StatusCode::NO_CONTENT,
      "{link}"
    );
  }
}

// "Where a kind `personRaises`, a person's own link raises the value and never lowers it" (docs/accounts.md,
// 「Resolution」, 「An app's two settings」): an app a company switched on for its people stands on for them whatever
// they say of it, what they said is kept and never refused, and it stands again as the links above let go. A head
// below the company keeps their unit's own word.
#[tokio::test]
async fn an_app_a_link_above_switched_on_stands_on_for_the_person_whose_own_link_only_raises_it() {
  let tree = tree().await;
  let (person, centre_head, company_head) = (tree.person, tree.centre_head, tree.company_head);
  let key = "app.screen.on";

  let (status, said) = tree
    .declare(json!({
      "key": key, "declaredBy": "unit-a", "shape": "flag", "mode": "nearest", "default": false,
      "levels": ["platform", "unit", "person"], "personWriter": "both", "personRaises": true,
    }))
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["personRaises"], json!(true));

  let company = format!("unit:{}", tree.company);
  let centre = format!("unit:{}", tree.centre);
  let own = format!("person:{}", person.0);
  let stands = |said: &Value| (said["value"].clone(), said["from"].clone());

  // Switched on by the person alone: their word stands and names their own link.
  assert_eq!(tree.value(key, &own, json!(true), person).await, StatusCode::OK);
  let said = tree.resolve(key, &format!("person={}", person.0)).await;
  assert_eq!(stands(&said), (json!(true), json!(own)));

  // The company switched it on above them: the row is no longer theirs, and the answer names the company.
  assert_eq!(tree.value(key, &company, json!(true), company_head).await, StatusCode::OK);
  let said = tree.resolve(key, &format!("person={}", person.0)).await;
  assert_eq!(stands(&said), (json!(true), json!(company)));

  // Their own `false` is written and kept: the service refuses nothing, and the company's word still stands.
  assert_eq!(tree.value(key, &own, json!(false), person).await, StatusCode::OK);
  let said = tree.resolve(key, &format!("person={}", person.0)).await;
  assert_eq!(stands(&said), (json!(true), json!(company)));

  // A head of the centre takes the company's word down for their unit, which the rule leaves them.
  assert_eq!(tree.value(key, &centre, json!(false), centre_head).await, StatusCode::OK);
  let said = tree.resolve(key, &format!("unit={}", tree.centre)).await;
  assert_eq!(stands(&said), (json!(false), json!(centre)));

  // Their unit's word being down, the person's own `false` stands again.
  let said = tree.resolve(key, &format!("person={}", person.0)).await;
  assert_eq!(stands(&said), (json!(false), json!(own)));

  // The centre follows the company again: the app is on for the person and the company owns it.
  assert_eq!(tree.value(key, &centre, Value::Null, centre_head).await, StatusCode::OK);
  let said = tree.resolve(key, &format!("person={}", person.0)).await;
  assert_eq!(stands(&said), (json!(true), json!(company)));

  // The company lets go: what the person kept stands, and the row is theirs again.
  assert_eq!(tree.value(key, &company, Value::Null, company_head).await, StatusCode::OK);
  let said = tree.resolve(key, &format!("person={}", person.0)).await;
  assert_eq!(stands(&said), (json!(false), json!(own)));
}

#[tokio::test]
async fn rules_name_people_groups_and_units_and_a_group_is_kept_by_its_unit() {
  let tree = tree().await;
  let (person, company_head) = (tree.person, tree.company_head);
  tree
    .declare(json!({
      "key": "test.pick", "declaredBy": "unit-a", "shape": "text", "mode": "nearest", "rules": true,
      "levels": ["platform", "unit", "person"],
    }))
    .await;
  let company = format!("unit:{}", tree.company);
  let centre = format!("unit:{}", tree.centre);

  // A group is made by a head of its unit, of people of its company alone, no two of one unit alike.
  let make = |name: &str, members: Vec<String>, login: Login| {
    tree.ask(
      Method::POST,
      "/chain/groups",
      Some(json!({ "unit": tree.company, "name": name, "members": members })),
      login,
    )
  };
  let (status, group) = make("group-a", vec![person.0.to_string()], company_head).await;
  assert_eq!(status, StatusCode::CREATED, "{group}");
  let group_id = group["id"].as_i64().unwrap();
  assert_eq!(make("group-b", vec![], person).await.0, StatusCode::FORBIDDEN);
  let (status, said) = make("group-b", vec![tree.outsider.0.to_string()], company_head).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("other-company")));
  let (status, said) = make("GROUP-A", vec![], company_head).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("group-exists")));
  let (status, said) = tree
    .ask(Method::GET, &format!("/chain/groups?unit={}", tree.company), None, person)
    .await;
  assert_eq!((status, said["groups"][0]["name"].clone()), (StatusCode::OK, json!("group-a")));
  let (status, _) = tree.ask(Method::GET, &format!("/chain/groups/{group_id}"), None, tree.outsider).await;
  assert_eq!(status, StatusCode::NOT_FOUND);

  // The company's rules: the person's own before the group's before the unit's before the company's value.
  let rules_path = format!("/chain/kinds/test.pick/links/{company}/rules");
  let rules =
    |rules: Value| tree.ask(Method::PUT, &rules_path, Some(json!({ "rules": rules })), company_head);
  assert_eq!(tree.value("test.pick", &company, json!("company"), company_head).await, StatusCode::OK);
  let unit_rule = json!({ "who": format!("unit:{}", tree.team), "value": "team's people" });
  let group_rule = json!({ "who": format!("group:{group_id}"), "value": "group" });
  let person_rule = json!({ "who": format!("person:{}", person.0), "value": "person" });
  let subject = format!("person={}", person.0);
  let (status, said) = rules(json!([unit_rule, group_rule, person_rule])).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let said = tree.resolve("test.pick", &subject).await;
  assert_eq!(
    (said["value"].clone(), said["rule"].clone()),
    (json!("person"), json!(format!("person:{}", person.0)))
  );
  rules(json!([unit_rule, group_rule])).await;
  assert_eq!(tree.resolve("test.pick", &subject).await["value"], json!("group"));
  rules(json!([unit_rule])).await;
  assert_eq!(tree.resolve("test.pick", &subject).await["value"], json!("team's people"));
  let said = tree.resolve("test.pick", &format!("person={}", tree.centre_head.0)).await;
  assert_eq!(said["value"], json!("company"), "{said}");

  // A nearer link's own value comes before a farther link's rule.
  rules(json!([person_rule])).await;
  assert_eq!(
    tree.value("test.pick", &centre, json!("centre"), tree.centre_head).await,
    StatusCode::OK
  );
  let said = tree.resolve("test.pick", &subject).await;
  assert_eq!((said["value"].clone(), said["from"].clone()), (json!("centre"), json!(centre)));

  // A rule names nobody beyond its link's reach, and a person's link holds none.
  let path = format!("/chain/kinds/test.pick/links/{centre}/rules");
  for who in [format!("person:{}", tree.outsider.0), company.clone()] {
    let (status, said) = tree
      .ask(
        Method::PUT,
        &path,
        Some(json!({ "rules": [{ "who": who, "value": "x" }] })),
        tree.centre_head,
      )
      .await;
    assert_eq!((status, said["code"].clone()), (StatusCode::BAD_REQUEST, json!("bad-rule")), "{who}");
  }

  // A group a rule names stays; once no rule names it, it goes.
  rules(json!([group_rule])).await;
  let (status, said) =
    tree.ask(Method::DELETE, &format!("/chain/groups/{group_id}"), None, company_head).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("group-in-use")));
  let (status, _) = tree
    .ask(Method::DELETE, &format!("/chain/kinds/test.pick/links/{company}"), None, company_head)
    .await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let (status, _) =
    tree.ask(Method::DELETE, &format!("/chain/groups/{group_id}"), None, company_head).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
}

// A unit's groups are kept by its heads alone (docs/accounts.md, 「Rules and groups」): the administrator, of no
// company the unit stands in and heading none of it, reads none of its groups and keeps none; made a head of a unit,
// he keeps that unit's and still no other's.
#[tokio::test]
async fn the_administrator_keeps_a_unit_s_groups_only_where_he_heads_it() {
  let tree = tree().await;
  let admin = tree.admin;
  let made = |unit: i64, name: &str, login: Login| {
    tree.ask(
      Method::POST,
      "/chain/groups",
      Some(json!({ "unit": unit, "name": name, "members": [tree.person.0.to_string()] })),
      login,
    )
  };
  let (status, group) = made(tree.company, "group-a", tree.company_head).await;
  assert_eq!(status, StatusCode::CREATED, "{group}");
  let path = format!("/chain/groups/{}", group["id"]);
  let renamed = json!({ "name": "group-z", "members": [] });

  let listed = format!("/chain/groups?unit={}", tree.company);
  assert_eq!(tree.ask(Method::GET, &listed, None, admin).await.0, StatusCode::NOT_FOUND);
  assert_eq!(tree.ask(Method::GET, &path, None, admin).await.0, StatusCode::NOT_FOUND);
  assert_eq!(made(tree.company, "group-b", admin).await.0, StatusCode::NOT_FOUND);
  assert_eq!(
    tree.ask(Method::PUT, &path, Some(renamed.clone()), admin).await.0,
    StatusCode::NOT_FOUND
  );
  assert_eq!(tree.ask(Method::DELETE, &path, None, admin).await.0, StatusCode::NOT_FOUND);

  tree.head(tree.centre, admin).await;

  let (status, kept) = made(tree.centre, "group-c", admin).await;
  assert_eq!(status, StatusCode::CREATED, "{kept}");
  let kept = format!("/chain/groups/{}", kept["id"]);
  assert_eq!(tree.ask(Method::PUT, &kept, Some(renamed.clone()), admin).await.0, StatusCode::OK);
  assert_eq!(tree.ask(Method::DELETE, &kept, None, admin).await.0, StatusCode::NO_CONTENT);
  assert_eq!(tree.ask(Method::PUT, &path, Some(renamed), admin).await.0, StatusCode::NOT_FOUND);
}

// A person's messenger accounts (docs/accounts.md, 「A person's messenger accounts」): every chat service the
// receiver lists is let to everyone until a link narrows it, a person sets their own account on a service they are
// let use and is refused one they are not, and no one else reads or sets them.
#[tokio::test]
async fn a_person_sets_a_messenger_account_on_the_chat_services_their_organisation_lets_them_use() {
  let tree = tree().await;
  let person = tree.person;
  let path = format!("/users/{}/messengers", person.0);

  // The receiver lists its own record road beside the chat services; nobody holds a messenger account on it.
  *tree._scratch.rooms.chat_services.lock().unwrap() = vec![
    bmo_web_server::receiver::ChatService {
      key: bmo_web_server::messengers::RECORD_ROAD.to_owned(),
      registration: None,
      node_probe: None,
      sign_in: None,
      account_ways: Vec::new(),
    },
    bmo_web_server::receiver::ChatService {
      key: "telegram".to_owned(),
      registration: Some(bmo_web_client::MessengerRegistration {
        url: "https://my.telegram.org".to_owned(),
        fields: vec!["api_id".to_owned(), "api_hash".to_owned()],
      }),
      node_probe: None,
      sign_in: None,
      account_ways: Vec::new(),
    },
    bmo_web_server::receiver::ChatService {
      key: "teams".to_owned(),
      registration: None,
      node_probe: None,
      sign_in: None,
      account_ways: Vec::new(),
    },
  ];

  let (status, listed) = asked(&tree.app, Method::GET, &path, None, person).await;

  assert_eq!(status, StatusCode::OK, "{listed}");
  assert_eq!(
    listed["items"],
    json!([
      {
        "service": "telegram", "offered": true, "account": null,
        "registration": { "url": "https://my.telegram.org", "fields": ["api_id", "api_hash"] },
      },
      { "service": "teams", "offered": true, "account": null },
    ])
  );

  // The company's head lets its people use Teams alone.
  let (status, said) = asked(
    &tree.app,
    Method::PUT,
    &format!("/chain/kinds/chat.services/links/unit:{}/value", tree.company),
    Some(json!({ "value": ["teams"] })),
    tree.company_head,
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");

  let (status, refused) = asked(
    &tree.app,
    Method::PUT,
    &format!("{path}/telegram"),
    Some(json!({ "mode": "own" })),
    person,
  )
  .await;

  assert_eq!((status, &refused["code"]), (StatusCode::FORBIDDEN, &json!("not-offered")), "{refused}");

  // An account read through a node needs a node agency's records say the person reaches, a node of another account
  // being none of theirs, and takes the one they reach where it names none.
  let agency = NodeRecords::labelled(&[("pc-a", "PC A")]);
  let app = in_force(tree._scratch.service.clone().calling_agency(Arc::new(agency.clone())), TOKEN.into())
    .await
    .unwrap();

  agency.hold(vec![record(tree.outsider, "pc-z", true, false, true)]);

  let (status, refused) =
    asked(&app, Method::PUT, &format!("{path}/teams"), Some(json!({ "mode": "node" })), person).await;

  assert_eq!((status, &refused["code"]), (StatusCode::CONFLICT, &json!("no-node")), "{refused}");

  agency.hold(vec![
    record(tree.outsider, "pc-z", true, false, true),
    record(person, "pc-a", false, true, false),
  ]);

  let (status, said) =
    asked(&app, Method::PUT, &format!("{path}/teams"), Some(json!({ "mode": "node" })), person).await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["account"], json!({ "mode": "node", "node": "pc-a" }));

  let (_, listed) = asked(&app, Method::GET, &path, None, person).await;

  assert_eq!(
    listed["items"],
    json!([
      {
        "service": "telegram", "offered": false, "account": null,
        "registration": { "url": "https://my.telegram.org", "fields": ["api_id", "api_hash"] },
        "startsOn": "pc-a",
      },
      { "service": "teams", "offered": true, "account": { "mode": "node", "node": "pc-a" }, "startsOn": "pc-a" },
    ])
  );
  assert_eq!(listed["nodes"], json!([{ "node": "pc-a", "label": "PC A", "default": false }]));

  // Nobody else reads or sets them: neither a person of another company, nor the platform administrator while
  // the person's company made him no head of its own unit.
  for who in [tree.outsider, tree.admin] {
    let (status, _) = asked(&tree.app, Method::GET, &path, None, who).await;

    assert_eq!(status, StatusCode::FORBIDDEN);
  }

  let (status, refused) =
    asked(&tree.app, Method::PUT, &format!("{path}/kakao"), Some(json!({ "mode": "own" })), person).await;

  assert_eq!(
    (status, &refused["code"]),
    (StatusCode::BAD_REQUEST, &json!("unknown-service")),
    "{refused}"
  );

  let (status, _) = asked(&tree.app, Method::DELETE, &format!("{path}/teams"), None, person).await;

  assert_eq!(status, StatusCode::NO_CONTENT);

  let (_, listed) = asked(&tree.app, Method::GET, &path, None, person).await;

  assert_eq!(listed["items"][1]["account"], json!(null));
}

// A node the probe finds without the service's app is refused, naming what to install; one that holds it is set.
// Each node it was asked of is kept, in order.
struct Holds(bool, std::sync::Arc<std::sync::Mutex<Vec<String>>>);

#[async_trait::async_trait]
impl bmo_web_server::node_probe::NodeProbe for Holds {
  async fn holds(&self, node: &str, _account: i32, _probe: &bmo_web_client::ChatNodeProbe) -> Option<bool> {
    self.1.lock().unwrap().push(node.to_owned());

    Some(self.0)
  }
}

/// Each account's records of the nodes it reaches, by its account; none while agency refuses.
type HeldRecords = Option<Vec<(String, PersonNode)>>;

/// A stand-in agency holding the records of the nodes each account reaches, which it refuses to read where it holds
/// none, and the label of each node it labels.
#[derive(Clone)]
struct NodeRecords {
  records: Arc<std::sync::Mutex<HeldRecords>>,
  labels: Vec<(&'static str, &'static str)>,
}

impl NodeRecords {
  /// One holding no records yet, which reads as none for every account, and these labels.
  fn labelled(labels: &[(&'static str, &'static str)]) -> Self {
    Self {
      records: Arc::new(std::sync::Mutex::new(Some(Vec::new()))),
      labels: labels.to_vec(),
    }
  }

  fn hold(&self, records: Vec<(String, PersonNode)>) {
    *self.records.lock().unwrap() = Some(records);
  }

  /// Its records refused from now on, as an agency that does not answer.
  fn refuse(&self) {
    *self.records.lock().unwrap() = None;
  }
}

/// One record of agency's: the node `node` that `account` reaches, its own machine, a node it co-owns, or designated
/// to it where neither, and whether it is the account's default.
fn record(account: Login, node: &str, own: bool, co_owned: bool, default: bool) -> (String, PersonNode) {
  (
    account.0.to_string(),
    PersonNode {
      node: node.to_owned(),
      own,
      co_owned,
      default,
    },
  )
}

#[async_trait::async_trait]
impl bmo_web_server::agency::Agency for NodeRecords {
  async fn register_supply(&self, _url: &str, _token: &str) -> Result<(), bmo_web_server::Refusal> {
    Ok(())
  }

  async fn supply_roads(&self, _user: &str) -> Result<Vec<String>, bmo_web_server::Refusal> {
    Ok(Vec::new())
  }

  async fn person_nodes(&self, account: &str) -> Result<Vec<PersonNode>, bmo_web_server::Refusal> {
    let records = self.records.lock().unwrap().clone().ok_or_else(|| {
      bmo_web_server::Refusal::new(
        StatusCode::BAD_GATEWAY,
        "the agency did not answer the nodes a person reaches",
      )
    })?;

    Ok(
      records
        .into_iter()
        .filter(|(owner, _)| owner == account)
        .map(|(_, record)| record)
        .collect(),
    )
  }

  async fn node_labels(&self) -> Option<HashMap<String, String>> {
    Some(
      self
        .labels
        .iter()
        .map(|(node, label)| ((*node).to_owned(), (*label).to_owned()))
        .collect(),
    )
  }
}

// The platform administrator reads and sets another person's messenger accounts for anyone of his own company
// and, in another company, only where it made him a head of its own unit (docs/accounts.md,
// 「A person's messenger accounts」).
#[tokio::test]
async fn the_administrator_reaches_another_person_s_messengers_only_where_he_heads_their_company() {
  let tree = tree().await;
  let (person, admin) = (tree.person, tree.admin);

  *tree._scratch.rooms.chat_services.lock().unwrap() = vec![bmo_web_server::receiver::ChatService {
    key: "teams".to_owned(),
    registration: None,
    node_probe: None,
    sign_in: None,
    account_ways: Vec::new(),
  }];

  let path = format!("/users/{}/messengers", person.0);

  // He stands in a company of his own and heads nothing of the person's: read, set and take away are every one
  // refused him, and a head of the person's own company is refused the same, the accounts being the person's own.
  for (method, at, body) in [
    (Method::GET, path.clone(), None),
    (Method::PUT, format!("{path}/teams"), Some(json!({ "mode": "own" }))),
    (Method::DELETE, format!("{path}/teams"), None),
  ] {
    let (status, said) = tree.ask(method, &at, body, admin).await;

    assert_eq!(
      (status, said["code"].clone()),
      (StatusCode::FORBIDDEN, json!("forbidden")),
      "{at}: {said}"
    );
  }

  assert_eq!(tree.ask(Method::GET, &path, None, tree.company_head).await.0, StatusCode::FORBIDDEN);

  // His own accounts he reads and sets by the standing alone.
  assert_eq!(
    tree.ask(Method::GET, &format!("/users/{}/messengers", admin.0), None, admin).await.0,
    StatusCode::OK
  );

  // A company's own unit has its heads from the platform administrator alone: he names himself one, which is
  // that company making him a head of it.
  let named = tree
    .ask(Method::PUT, &format!("/units/{}/heads/{}", tree.company, admin.0), None, admin)
    .await;

  assert_eq!(named.0, StatusCode::NO_CONTENT, "{:?}", named.1);

  let (status, said) = tree.ask(Method::GET, &path, None, admin).await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["items"][0]["service"], "teams", "{said}");

  let (status, said) = tree
    .ask(Method::PUT, &format!("{path}/teams"), Some(json!({ "mode": "own" })), admin)
    .await;

  assert_eq!(status, StatusCode::OK, "{said}");

  let (status, said) = tree.ask(Method::GET, &path, None, person).await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["items"][0]["account"], json!({ "mode": "own" }), "{said}");

  // The grant reaches the company that made it: a person of a third company is answered as before.
  assert_eq!(
    tree
      .ask(Method::GET, &format!("/users/{}/messengers", tree.outsider.0), None, admin)
      .await
      .0,
    StatusCode::FORBIDDEN
  );

  // Taken away, the read is refused again, as the standing alone reaches nobody of the company.
  let (status, said) = tree
    .ask(Method::DELETE, &format!("/units/{}/heads/{}", tree.company, admin.0), None, admin)
    .await;

  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  assert_eq!(tree.ask(Method::GET, &path, None, admin).await.0, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn an_account_read_through_the_node_asks_that_the_node_holds_the_service_s_app() {
  let tree = tree().await;
  let person = tree.person;
  let scratch = &tree._scratch;

  *scratch.rooms.chat_services.lock().unwrap() = vec![bmo_web_server::receiver::ChatService {
    key: "teams".to_owned(),
    registration: None,
    node_probe: Some(bmo_web_client::ChatNodeProbe {
      powershell: Some("exit 0".to_owned()),
      linux: None,
      missing: "Microsoft Edge".to_owned(),
    }),
    sign_in: None,
    account_ways: Vec::new(),
  }];

  let agency = NodeRecords::labelled(&[]);

  agency.hold(vec![record(person, "pc-a", true, false, true)]);

  let path = format!("/users/{}/messengers/teams", person.0);

  for (held, status, code) in [
    (false, StatusCode::CONFLICT, json!("not-installed")),
    (true, StatusCode::OK, Value::Null),
  ] {
    let probed = Arc::default();
    let app = in_force(
      scratch
        .service
        .clone()
        .calling_agency(Arc::new(agency.clone()))
        .probing_nodes(Arc::new(Holds(held, probed))),
      TOKEN.into(),
    )
    .await
    .unwrap();
    let (answered, said) = asked(&app, Method::PUT, &path, Some(json!({ "mode": "node" })), person).await;

    assert_eq!((answered, said.get("code").cloned().unwrap_or(Value::Null)), (status, code), "{said}");
  }
}

// An account keeps the node it names, a hub-added node's name among them, while agency's records name it; once they
// no longer do, the list still answers the account's node beside nodes that leave it out, and a set naming it is
// refused; where those records cannot be read, the list answers no nodes at all and a set through a node is refused,
// keeping what stands (docs/accounts.md, 「A person's messenger accounts」).
#[tokio::test]
async fn an_account_keeps_its_node_and_is_told_apart_from_nodes_that_could_not_be_read() {
  let tree = tree().await;
  let person = tree.person;
  let scratch = &tree._scratch;

  *scratch.rooms.chat_services.lock().unwrap() = vec![bmo_web_server::receiver::ChatService {
    key: "teams".to_owned(),
    registration: None,
    node_probe: None,
    sign_in: None,
    account_ways: vec!["node".to_owned()],
  }];

  let agency = NodeRecords::labelled(&[("pc-wsl", "pc_wsl")]);
  let app = in_force(scratch.service.clone().calling_agency(Arc::new(agency.clone())), TOKEN.into())
    .await
    .unwrap();
  let path = format!("/users/{}/messengers", person.0);
  let set = json!({ "mode": "node", "node": "pc-wsl" });
  let kept = json!({ "mode": "node", "node": "pc-wsl" });

  agency.hold(vec![
    record(person, "pc-wsl", false, true, false),
    record(person, "pc-a", true, false, true),
  ]);

  let (status, said) = asked(&app, Method::PUT, &format!("{path}/teams"), Some(set.clone()), person).await;

  assert_eq!((status, &said["account"]), (StatusCode::OK, &kept), "{said}");

  agency.hold(vec![record(person, "pc-a", true, false, true)]);

  let (status, listed) = asked(&app, Method::GET, &path, None, person).await;

  assert_eq!(status, StatusCode::OK, "{listed}");
  assert_eq!(listed["items"][0]["account"], kept);
  assert_eq!(listed["nodes"], json!([{ "node": "pc-a", "label": "pc-a", "default": true }]));

  let (status, refused) =
    asked(&app, Method::PUT, &format!("{path}/teams"), Some(set.clone()), person).await;

  assert_eq!((status, &refused["code"]), (StatusCode::CONFLICT, &json!("not-your-node")), "{refused}");

  agency.refuse();

  let (status, listed) = asked(&app, Method::GET, &path, None, person).await;

  assert_eq!(status, StatusCode::OK, "{listed}");
  assert_eq!((&listed["items"][0]["account"], &listed["nodes"]), (&kept, &Value::Null));

  let (status, refused) = asked(&app, Method::PUT, &format!("{path}/teams"), Some(set), person).await;

  assert_eq!(
    (status, &refused["code"]),
    (StatusCode::BAD_GATEWAY, &json!("upstream-failed")),
    "{refused}"
  );
  assert_eq!(asked(&app, Method::GET, &path, None, person).await.1["items"][0]["account"], kept);
}

// An account read through a node connects from the node it names among those the person reaches, their default
// where it names none, and the probe asks that node (docs/accounts.md, 「A person's messenger accounts」).
#[tokio::test]
async fn an_account_read_through_a_node_connects_from_a_node_its_person_reaches_and_their_default_by_itself()
 {
  let tree = tree().await;
  let person = tree.person;
  let scratch = &tree._scratch;

  *scratch.rooms.chat_services.lock().unwrap() = vec![bmo_web_server::receiver::ChatService {
    key: "teams".to_owned(),
    registration: None,
    node_probe: Some(bmo_web_client::ChatNodeProbe {
      powershell: Some("exit 0".to_owned()),
      linux: None,
      missing: "Microsoft Edge".to_owned(),
    }),
    sign_in: None,
    account_ways: Vec::new(),
  }];

  let agency = NodeRecords::labelled(&[("pc-a", "Desk")]);

  agency.hold(vec![
    record(person, "pc-b", false, false, true),
    record(person, "pc-a", false, true, false),
    record(person, "pc-c", true, false, false),
  ]);

  let probed = Arc::default();
  let app = in_force(
    scratch
      .service
      .clone()
      .calling_agency(Arc::new(agency))
      .probing_nodes(Arc::new(Holds(true, Arc::clone(&probed)))),
    TOKEN.into(),
  )
  .await
  .unwrap();
  let path = format!("/users/{}/messengers", person.0);
  let set = |node: Value| json!({ "mode": "node", "node": node });

  let (status, listed) = asked(&app, Method::GET, &path, None, person).await;

  assert_eq!(status, StatusCode::OK, "{listed}");
  assert_eq!(
    listed["nodes"],
    json!([
      { "node": "pc-c", "label": "pc-c", "default": false },
      { "node": "pc-a", "label": "Desk", "default": false },
      { "node": "pc-b", "label": "pc-b", "default": true },
    ])
  );

  let (status, said) =
    asked(&app, Method::PUT, &format!("{path}/teams"), Some(set(Value::Null)), person).await;

  assert_eq!((status, &said["account"]["node"]), (StatusCode::OK, &json!("pc-b")), "{said}");

  let (status, said) =
    asked(&app, Method::PUT, &format!("{path}/teams"), Some(set(json!("pc-a"))), person).await;

  assert_eq!((status, &said["account"]["node"]), (StatusCode::OK, &json!("pc-a")), "{said}");

  let (status, refused) =
    asked(&app, Method::PUT, &format!("{path}/teams"), Some(set(json!("pc-z"))), person).await;

  assert_eq!((status, &refused["code"]), (StatusCode::CONFLICT, &json!("not-your-node")), "{refused}");
  assert_eq!(
    *probed.lock().unwrap(),
    ["pc-b", "pc-a"],
    "the probe asks the node the account connects from"
  );

  let (_, listed) = asked(&app, Method::GET, &path, None, person).await;

  assert_eq!(listed["items"][0]["account"], json!({ "mode": "node", "node": "pc-a" }));
}

// The chat services' setting stands as the service starts once the receiver lists a service, so a unit's head may
// narrow it before anyone reads their messenger accounts; a receiver listing none declares nothing
// (docs/accounts.md, 「A person's messenger accounts」).
#[tokio::test]
async fn the_chat_services_setting_is_declared_as_the_service_stands_where_the_receiver_lists_a_service() {
  let tree = tree().await;
  let scratch = &tree._scratch;
  let admin = tree.admin;

  bmo_web_server::messengers::declare_at_start(&scratch.service.db, &scratch.rooms).await;

  let (status, _) = tree.ask(Method::GET, "/chain/kinds/chat.services", None, admin).await;

  assert_eq!(status, StatusCode::NOT_FOUND, "a receiver listing no service declares nothing");

  *scratch.rooms.chat_services.lock().unwrap() = vec![bmo_web_server::receiver::ChatService {
    key: "teams".to_owned(),
    registration: None,
    node_probe: None,
    sign_in: None,
    account_ways: Vec::new(),
  }];
  bmo_web_server::messengers::declare_at_start(&scratch.service.db, &scratch.rooms).await;

  let (status, kind) = tree.ask(Method::GET, "/chain/kinds/chat.services", None, admin).await;

  assert_eq!((status, &kind["choices"]), (StatusCode::OK, &json!(["teams"])), "{kind}");
}

#[tokio::test]
async fn a_kind_names_its_subject_by_language_and_is_taken_away_by_its_unit_alone() {
  let tree = tree().await;
  let declaration = json!({
    "key": "test.gone", "declaredBy": "unit-a", "shape": "flag", "mode": "nearest",
    "default": false, "rules": true, "levels": ["platform", "unit", "person"],
    "titles": { "ja": "Gone app", "en": "An app to go" },
  });

  let (status, said) = tree.declare(declaration.clone()).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["titles"], json!({ "en": "An app to go", "ja": "Gone app" }));

  for titles in [json!({ "xx": "name" }), json!({ "ko": " " })] {
    let mut bad = declaration.clone();
    bad["titles"] = titles.clone();
    let (status, said) = tree.declare(bad).await;
    assert_eq!((status, said["code"].clone()), (StatusCode::BAD_REQUEST, json!("bad-kind")), "{titles}");
  }

  let link = format!("unit:{}", tree.centre);
  let (status, said) = tree
    .ask(
      Method::PUT,
      &format!("/chain/kinds/test.gone/links/{link}/value"),
      Some(json!({ "value": true })),
      tree.centre_head,
    )
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");

  let withdraw = |declarer: Option<&'static str>| {
    let mut request = Request::builder()
      .method(Method::DELETE)
      .uri("/chain/kinds/test.gone")
      .header("x-real-ip", "127.0.0.1")
      .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"));

    if let Some(declarer) = declarer {
      request = request.header("declared-by", declarer);
    }

    request.body(Body::empty()).unwrap()
  };

  for (declarer, status) in [
    (None, StatusCode::BAD_REQUEST),
    (Some("unit-b"), StatusCode::FORBIDDEN),
    (Some("unit-a"), StatusCode::NO_CONTENT),
    (Some("unit-a"), StatusCode::NOT_FOUND),
  ] {
    let answer = tree.app.clone().oneshot(withdraw(declarer)).await.unwrap();

    assert_eq!(answer.status(), status, "{declarer:?}");
  }

  let (status, said) = tree.ask(Method::GET, "/chain/kinds/test.gone", None, tree.person).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::NOT_FOUND, json!("no-such-kind")));

  // Declared again, it starts with no entry of what was taken away.
  assert_eq!(tree.declare(declaration).await.0, StatusCode::OK);
  let said = tree.resolve("test.gone", &format!("unit={}", tree.centre)).await;
  assert_eq!(said["value"], json!(false));
}

#[tokio::test]
async fn a_messenger_account_is_set_by_a_way_its_service_reads_and_names_its_sign_in() {
  let tree = tree().await;
  let person = tree.person;
  let path = format!("/users/{}/messengers", person.0);

  *tree._scratch.rooms.chat_services.lock().unwrap() = vec![bmo_web_server::receiver::ChatService {
    key: "teams".to_owned(),
    registration: None,
    node_probe: None,
    sign_in: Some(bmo_web_client::MessengerSignIn {
      secret: "teams-sign-in".to_owned(),
      fields: vec!["login".to_owned(), "password".to_owned()],
    }),
    account_ways: vec!["node".to_owned()],
  }];

  let (status, listed) = asked(&tree.app, Method::GET, &path, None, person).await;

  assert_eq!(status, StatusCode::OK, "{listed}");
  assert_eq!(listed["items"][0]["accountWays"], json!(["node"]));
  assert_eq!(
    listed["items"][0]["signIn"],
    json!({ "secret": "teams-sign-in", "fields": ["login", "password"] })
  );

  let (status, said) =
    asked(&tree.app, Method::PUT, &format!("{path}/teams"), Some(json!({ "mode": "own" })), person).await;

  assert_eq!((status, said["code"].clone()), (StatusCode::BAD_REQUEST, json!("bad-mode")), "{said}");
}

#[tokio::test]
async fn a_node_service_a_unit_declares_stands_among_the_messengers_read_through_a_node_alone() {
  let tree = tree().await;
  let person = tree.person;
  let path = format!("/users/{}/messengers", person.0);

  *tree._scratch.rooms.chat_services.lock().unwrap() = vec![bmo_web_server::receiver::ChatService {
    key: "teams".to_owned(),
    registration: None,
    node_probe: None,
    sign_in: None,
    account_ways: Vec::new(),
  }];

  let declaration = json!({
    "key": "desk-mail",
    "label": "Desk Mail",
    "nodeProbe": { "powershell": "exit 0", "missing": "Desk Mail" },
  });
  let (status, said) =
    asked(&tree.app, Method::PUT, "/node-services/desk-mail", Some(declaration.clone()), person).await;

  assert_eq!(status, StatusCode::OK, "{said}");

  // A second unit reading the same service declares it alike.
  let (status, said) = asked(
    &tree.app,
    Method::PUT,
    "/node-services/desk-mail",
    Some(json!({ "key": "desk-mail", "label": " Desk Mail " })),
    person,
  )
  .await;

  assert_eq!((status, &said["label"]), (StatusCode::OK, &json!("Desk Mail")), "{said}");

  let (status, refused) = asked(
    &tree.app,
    Method::PUT,
    "/node-services/Desk",
    Some(json!({ "key": "Desk", "label": "Desk" })),
    person,
  )
  .await;

  assert_eq!(
    (status, &refused["code"]),
    (StatusCode::BAD_REQUEST, &json!("bad-node-service")),
    "{refused}"
  );

  let (_, listed) = asked(&tree.app, Method::GET, "/node-services", None, person).await;

  assert_eq!(listed["items"], json!([{ "key": "desk-mail", "label": "Desk Mail" }]));

  let agency = NodeRecords::labelled(&[("pc-a", "PC A")]);
  let app = in_force(tree._scratch.service.clone().calling_agency(Arc::new(agency.clone())), TOKEN.into())
    .await
    .unwrap();

  // The person's own machine is not the node their runs are placed on by default.
  agency.hold(vec![
    record(person, "pc-a", true, false, false),
    record(person, "pc-b", false, true, true),
  ]);

  let (status, listed) = asked(&app, Method::GET, &path, None, person).await;

  assert_eq!(status, StatusCode::OK, "{listed}");
  assert_eq!(
    listed["items"],
    json!([
      { "service": "teams", "offered": true, "account": null, "startsOn": "pc-b" },
      {
        "service": "desk-mail", "offered": true, "account": null, "accountWays": ["node"],
        "label": "Desk Mail", "readsRooms": false, "startsOn": "pc-a",
      },
    ]),
    "a chat service starts on the default node, a node service on the person's own machine"
  );

  let (status, refused) =
    asked(&app, Method::PUT, &format!("{path}/desk-mail"), Some(json!({ "mode": "own" })), person).await;

  assert_eq!((status, &refused["code"]), (StatusCode::BAD_REQUEST, &json!("bad-mode")), "{refused}");

  // Set naming no node, a node service takes the person's own machine, never their default node.
  let (status, said) =
    asked(&app, Method::PUT, &format!("{path}/desk-mail"), Some(json!({ "mode": "node" })), person).await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["account"], json!({ "mode": "node", "node": "pc-a" }));

  // The person picks another node; the choice is kept as named.
  let (status, said) = asked(
    &app,
    Method::PUT,
    &format!("{path}/desk-mail"),
    Some(json!({ "mode": "node", "node": "pc-b" })),
    person,
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["account"], json!({ "mode": "node", "node": "pc-b" }));

  let (status, resolved) = asked(
    &app,
    Method::GET,
    &format!("/chain/kinds/chat.desk-mail.account/resolve?person={}", person.0),
    None,
    person,
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{resolved}");
  assert_eq!(resolved["value"], json!({ "mode": "node", "node": "pc-b" }), "{resolved}");

  // A person with no machine of their own is started on no node, and naming none takes none: their default node
  // is never taken for it.
  agency.hold(vec![record(person, "pc-b", false, true, true)]);

  let (_, listed) = asked(&app, Method::GET, &path, None, person).await;

  assert_eq!(
    (&listed["items"][0]["startsOn"], &listed["items"][1]["startsOn"]),
    (&json!("pc-b"), &Value::Null)
  );

  let (status, refused) =
    asked(&app, Method::PUT, &format!("{path}/desk-mail"), Some(json!({ "mode": "node" })), person).await;

  assert_eq!((status, &refused["code"]), (StatusCode::CONFLICT, &json!("no-node")), "{refused}");
}
