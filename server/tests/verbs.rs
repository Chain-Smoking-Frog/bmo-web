//! The agent verbs (docs/verbs.md): the command's nouns and the tool's manifest held to the code, the tool's
//! refusals before the service is called, and every noun's steps run against the service stood on a scratch
//! database, acting as the move's administrator.

use std::sync::Arc;

use crate::support::secret_store::Secrets;
use crate::support::{Scratch, console_hash, ready};
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::designed::declare_own;
use bmo_web_server::routes::in_force;
use bmo_web_server::users::set_sign_in;
use bmo_web_server::verbs::command::{asked, command, noun_lines};
use bmo_web_server::verbs::tool::{Handed, answer};
use bmo_web_server::verbs::{Ask, Refused, Step, Web, act, noun_named, nouns, write_env};
use serde_json::{Map, Value, json};

const TOKEN: &str = "the server's token";

/// The service stood on a scratch database with the move written, a company the administrator heads, a person
/// standing in it, and a secret store stood in on loopback.
struct Stood {
  scratch: Scratch,
  web: Web,
  administrator: i64,
  company: i64,
  person: i64,
  _secrets: Secrets,
}

async fn stood() -> Stood {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  let moved = run_move(scratch.db(), MoveAsk::default()).await.unwrap();
  let administrator = i64::from(moved.administrator.expect("the move made an administrator"));
  let company: i64 = bmo_web_server::one(
    scratch.db(),
    r#"INSERT INTO "organizations" ("name") VALUES ('company-a') RETURNING "id""#,
    vec![],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get::<i32>("", "id")
  .unwrap()
  .into();
  scratch
    .run(
      r#"INSERT INTO "relation_tuples"
           ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
         VALUES ('organization', $1, 'manager', 'user', $2, '')"#,
      vec![company.to_string().into(), administrator.to_string().into()],
    )
    .await;
  let person: i64 = set_sign_in(scratch.db(), "person-a", "the password", false).await.unwrap().user.into();
  scratch
    .run(
      r#"UPDATE "users" SET "organization_id" = $1 WHERE "id" = $2"#,
      vec![(company as i32).into(), (person as i32).into()],
    )
    .await;

  let secrets = Secrets::standing().await;
  let mut service = scratch.service.clone();
  service.secrets = Some(Arc::new(secrets.client()));
  declare_own(&service).await.expect("the service's own relations are written");
  let app = in_force(service, TOKEN.into()).await.unwrap();
  let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
  let address = format!("http://{}", listener.local_addr().unwrap());
  tokio::spawn(async move { axum::serve(listener, app).await });
  let web = Web::reach(&address, TOKEN, &administrator.to_string()).await.unwrap();

  Stood {
    scratch,
    web,
    administrator,
    company,
    person,
    _secrets: secrets,
  }
}

fn ask(key: Option<&str>, set: Value, add: Value, remove: Value) -> Ask {
  let object = |value: Value| value.as_object().cloned().unwrap_or_else(Map::new);

  Ask {
    key: key.map(str::to_owned),
    set: object(set),
    add: object(add),
    remove: object(remove),
  }
}

fn keyed(key: impl ToString) -> Ask {
  ask(Some(&key.to_string()), json!({}), json!({}), json!({}))
}

async fn step(stood: &Stood, noun: &str, step: Step, asked: &Ask) -> Result<Value, Refused> {
  act(noun_named(noun).unwrap(), &stood.web, step, asked).await
}

fn refusal(result: Result<Value, Refused>) -> String {
  match result {
    Ok(said) => panic!("the step was not refused: {said}"),
    Err(Refused(why)) => why,
  }
}

#[test]
fn the_command_answers_each_noun_marked_home_and_the_manifest_declares_each_entry_as_the_code_does() {
  let lines = noun_lines();
  let manifest: toml::Value = toml::from_str(
    &std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../tools/accounts/tool.toml")).unwrap(),
  )
  .unwrap();
  let entries = manifest["entry"].as_array().unwrap();

  assert_eq!(lines.lines().count(), nouns().len(), "{lines}");
  assert_eq!(entries.len(), nouns().len());
  for noun in nouns() {
    assert!(lines.contains(&format!("{}\thome\n", noun.command())), "{lines}");
    let entry = entries
      .iter()
      .find(|entry| entry["name"].as_str() == Some(noun.entry()))
      .unwrap_or_else(|| panic!("{}", noun.entry()));
    assert_eq!(entry["namespace"].as_str(), Some("bmo"));
    assert_eq!(entry["description"].as_str(), Some(noun.description()), "{}", noun.entry());
    assert_eq!(entry["capabilities"].as_array().unwrap(), &vec![toml::Value::from("accounts.manage")]);
    assert_eq!(entry["input"].as_str(), Some("verb.json"));
  }
}

#[test]
fn a_command_line_reads_its_step_its_key_and_its_changes_values_as_json_where_they_read_so() {
  let matches = command()
    .try_get_matches_from([
      "bmo-web",
      "org-unit",
      "set",
      "12",
      "--set",
      "name=Sales",
      "--set",
      "parent=3",
      "--add",
      "heads=7",
      "--add",
      "heads=9",
      "--add",
      "heads=[11,13]",
      "--remove",
      "posts=4",
      "--via",
      "road",
    ])
    .unwrap();
  let (_, matches) = matches.subcommand().unwrap();
  let (step, asked) = asked(matches).unwrap();

  assert_eq!(step, Step::Set);
  assert_eq!(asked.key.as_deref(), Some("12"));
  assert_eq!(Value::Object(asked.set), json!({ "name": "Sales", "parent": 3 }));
  assert_eq!(Value::Object(asked.add), json!({ "heads": [7, 9, 11, 13] }));
  assert_eq!(Value::Object(asked.remove), json!({ "posts": [4] }));
  assert!(command().try_get_matches_from(["bmo-web", "org-unit", "move", "12"]).is_err());
}

#[test]
fn the_verbs_file_names_the_address_and_the_token_with_mode_600() {
  use std::os::unix::fs::PermissionsExt as _;
  let folder = tempfile::tempdir().unwrap();
  let path = write_env(folder.path(), "WEB_ADDRESS=http://127.0.0.1:1\nWEB_TOKEN=a=b\n").unwrap();

  assert_eq!(std::fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
  assert_eq!(
    std::fs::read_to_string(&path).unwrap(),
    "WEB_ADDRESS=http://127.0.0.1:1\nWEB_TOKEN=a=b\n"
  );
}

#[tokio::test]
async fn the_tool_refuses_a_record_without_the_capability_or_an_account_and_arguments_out_of_shape_before_the_service()
 {
  let handed = |capabilities: Value, arguments: Value| -> Handed {
    serde_json::from_value(json!({
      "protocol": 1, "kind": "call", "entry": "bmo/org_unit", "arguments": arguments,
      "session": { "capabilities": capabilities },
    }))
    .unwrap()
  };

  let said = answer(handed(json!(["room.tools"]), json!({ "step": "list" }))).await;
  assert_eq!(said["isError"], true, "{said}");
  assert!(
    said["content"][0]["text"].as_str().unwrap().contains("Only the owner's supervisors"),
    "{said}"
  );

  let said = answer(handed(json!(["accounts.manage"]), json!({ "step": "move" }))).await;
  assert!(said["content"][0]["text"].as_str().unwrap().contains("no step"), "{said}");
  let said = answer(handed(json!(["accounts.manage"]), json!({ "step": "list", "whole": [] }))).await;
  assert!(said["content"][0]["text"].as_str().unwrap().contains("do not read"), "{said}");

  // A step acts as the account the session stands for, and no account stands in for one that names none.
  let said = answer(handed(json!(["accounts.manage"]), json!({ "step": "list" }))).await;
  assert_eq!(said["isError"], true, "{said}");
  assert!(said["content"][0]["text"].as_str().unwrap().contains("stands for no account"), "{said}");

  let claim: Handed = serde_json::from_value(json!({ "kind": "claim", "entry": "bmo/org_unit" })).unwrap();
  assert_eq!(answer(claim).await, json!({ "arguments": null }));
}

#[tokio::test]
async fn an_account_is_shown_changed_field_by_field_and_section_by_section_and_marked_left() {
  let stood = stood().await;
  let person = stood.person;

  assert_eq!(stood.web.acting_as(), stood.administrator.to_string());
  let listed = step(&stood, "account", Step::List, &keyed("")).await.unwrap();
  assert!(
    listed["users"].as_array().unwrap().iter().any(|user| user["name"] == "person-a"),
    "{listed}"
  );

  step(
    &stood,
    "account",
    Step::Set,
    &ask(Some(&person.to_string()), json!({ "mobile": 10, "name": 2024 }), json!({}), json!({})),
  )
  .await
  .unwrap();
  let before = step(&stood, "account", Step::Show, &keyed(person)).await.unwrap();
  let section = before["sections"]["sections"]
    .as_array()
    .unwrap()
    .iter()
    .find(|row| row["write"] == false)
    .map(|row| row["section"].as_str().unwrap().to_owned())
    .expect("a section the person does not write");
  let shown = step(
    &stood,
    "account",
    Step::Set,
    &ask(
      Some(&person.to_string()),
      json!({ "fullName": "Person A", "rank": "lead", "message": 1234 }),
      json!({ "writes": section.clone() }),
      json!({}),
    ),
  )
  .await
  .unwrap();
  assert_eq!(shown["profile"]["fullName"], "Person A", "{shown}");
  assert_eq!(shown["profile"]["rank"], "lead", "{shown}");
  assert_eq!(shown["profile"]["message"], "1234", "{shown}");
  assert_eq!(shown["profile"]["mobile"], "10", "a field not named stands, as text: {shown}");
  assert_eq!(shown["name"], "2024", "a login of digits is sent as text: {shown}");
  let rooms = |shown: &Value| {
    shown["sections"]["sections"]
      .as_array()
      .unwrap()
      .iter()
      .find(|row| row["section"] == section.as_str())
      .cloned()
      .unwrap()
  };
  assert_eq!(rooms(&shown)["write"], true, "{shown}");

  let shown = step(
    &stood,
    "account",
    Step::Set,
    &ask(Some(&person.to_string()), json!({}), json!({}), json!({ "writes": section.clone() })),
  )
  .await
  .unwrap();
  assert_eq!(rooms(&shown)["write"], false, "{shown}");
  assert_eq!(rooms(&shown)["read"], true, "taking the write keeps the read: {shown}");
  let shown = step(
    &stood,
    "account",
    Step::Set,
    &ask(
      Some(&person.to_string()),
      json!({}),
      json!({ "writes": section.clone() }),
      json!({ "sections": section.clone() }),
    ),
  )
  .await
  .unwrap();
  assert_eq!(rooms(&shown)["read"], false, "taking the read takes the write: {shown}");
  assert_eq!(rooms(&shown)["write"], false, "{shown}");

  let gone = step(&stood, "account", Step::Remove, &keyed(person)).await.unwrap();
  assert_eq!(gone["left"], true, "{gone}");
  let left: i64 = stood
    .scratch
    .count(
      r#"SELECT COUNT(*) AS "n" FROM "users" WHERE "id" = $1 AND NOT "is_enabled""#,
      vec![(person as i32).into()],
    )
    .await;
  assert_eq!(left, 1, "a left account cannot sign in");
}

#[tokio::test]
async fn an_account_refuses_what_the_agent_road_does_not_take_saying_where_it_is_done() {
  let stood = stood().await;
  let person = stood.person.to_string();

  assert!(refusal(step(&stood, "account", Step::Add, &keyed("")).await).contains("invite add"));
  let why = refusal(
    step(
      &stood,
      "account",
      Step::Set,
      &ask(Some(&person), json!({ "password": "x" }), json!({}), json!({})),
    )
    .await,
  );
  assert!(why.contains("never handed through an agent"), "{why}");
  let why = refusal(
    step(
      &stood,
      "account",
      Step::Set,
      &ask(Some(&person), json!({ "colour": "red" }), json!({}), json!({})),
    )
    .await,
  );
  assert!(why.contains("takes no field colour"), "{why}");
  assert!(
    refusal(step(&stood, "account", Step::Set, &keyed(&person)).await).contains("names what it changes")
  );
  assert!(refusal(step(&stood, "account", Step::Show, &keyed("")).await).contains("names the row"));
  assert!(refusal(step(&stood, "account", Step::Show, &keyed("abc")).await).contains("by its number"));

  let why = refusal(
    step(
      &stood,
      "account",
      Step::Set,
      &ask(Some(&person), json!({}), json!({ "sections": "no-such" }), json!({})),
    )
    .await,
  );
  assert!(why.contains("no console section is named no-such"), "{why}");

  // A key never reaches past its own segment of a route's path.
  for key in ["../users", "test-pair/extra", "kind-a/unit:1/x"] {
    let noun = if key.starts_with("kind-a") { "chain-link" } else { "secret-kind" };
    assert!(
      refusal(step(&stood, noun, Step::Show, &keyed(key)).await).contains("is no key"),
      "{key}"
    );
  }

  // A refusal of the service names its status and code, then who may act and where.
  let why = refusal(step(&stood, "account", Step::Show, &keyed(999_999)).await);
  assert!(why.contains("(404"), "{why}");
  assert!(why.contains("console's account screen"), "{why}");
}

#[tokio::test]
async fn a_unit_is_made_changed_and_its_heads_and_posts_changed_one_person_at_a_time_but_never_deleted() {
  let stood = stood().await;
  let company = stood.company.to_string();
  let person = stood.person.to_string();

  let made = step(
    &stood,
    "org-unit",
    Step::Add,
    &ask(None, json!({ "name": "team-a", "parent": stood.company }), json!({}), json!({})),
  )
  .await
  .unwrap();
  let team = made["id"].as_i64().unwrap().to_string();

  let shown = step(
    &stood,
    "org-unit",
    Step::Set,
    &ask(
      Some(&team),
      json!({ "name": "team-b" }),
      json!({ "heads": person.clone(), "memoryWriters": person.clone() }),
      json!({}),
    ),
  )
  .await
  .unwrap();
  assert_eq!(shown["name"], "team-b", "{shown}");
  assert!(
    shown["heads"].as_array().unwrap().iter().any(|head| head.to_string().contains(&person)),
    "{shown}"
  );

  let shown = step(
    &stood,
    "org-unit",
    Step::Set,
    &ask(Some(&team), json!({}), json!({}), json!({ "heads": person.clone() })),
  )
  .await
  .unwrap();
  assert!(shown["heads"].as_array().unwrap().is_empty(), "{shown}");

  let posted = step(
    &stood,
    "org-unit",
    Step::Set,
    &ask(Some(&team), json!({}), json!({ "posts": person.clone() }), json!({})),
  )
  .await
  .unwrap();
  let why = refusal(
    step(
      &stood,
      "org-unit",
      Step::Set,
      &ask(Some(&team), json!({}), json!({ "posts": person.clone() }), json!({})),
    )
    .await,
  );
  assert!(why.contains("holds a post"), "a post standing is never written over: {why}");
  let posts = step(&stood, "account", Step::Show, &keyed(&person)).await.unwrap();
  assert_eq!(posts["posts"]["posts"].as_array().unwrap().len(), 1, "{posted} {posts}");

  let listed = step(&stood, "org-unit", Step::List, &keyed("")).await.unwrap();
  assert!(
    listed["units"].as_array().unwrap().iter().any(|unit| unit["name"] == "team-b"),
    "{listed}"
  );
  assert!(refusal(step(&stood, "org-unit", Step::Remove, &keyed(&company)).await).contains("console"));
}

#[tokio::test]
async fn a_company_catalogue_takes_one_role_in_and_one_out_and_a_company_is_neither_added_nor_removed() {
  let stood = stood().await;
  let company = stood.company.to_string();

  let shown = step(
    &stood,
    "company",
    Step::Set,
    &ask(
      Some(&company),
      json!({}),
      json!({ "roles": { "key": "lead", "name": "Lead" } }),
      json!({}),
    ),
  )
  .await
  .unwrap();
  let keys = |shown: &Value| -> Vec<String> {
    shown["roles"]
      .as_array()
      .unwrap()
      .iter()
      .map(|role| role["key"].as_str().unwrap().to_owned())
      .collect()
  };
  assert!(keys(&shown).contains(&"lead".to_owned()), "{shown}");
  let before = keys(&shown).len();

  let shown = step(
    &stood,
    "company",
    Step::Set,
    &ask(Some(&company), json!({}), json!({}), json!({ "roles": "lead" })),
  )
  .await
  .unwrap();
  assert_eq!(keys(&shown).len(), before - 1, "{shown}");
  let why = refusal(
    step(
      &stood,
      "company",
      Step::Set,
      &ask(Some(&company), json!({}), json!({}), json!({ "roles": "nobody" })),
    )
    .await,
  );
  assert!(why.contains("holds no nobody"), "{why}");

  assert!(refusal(step(&stood, "company", Step::Add, &keyed("")).await).contains("org-unit add"));
  assert!(refusal(step(&stood, "company", Step::Remove, &keyed(&company)).await).contains("console"));
}

#[tokio::test]
async fn a_secret_kind_is_added_changed_one_field_at_a_time_and_removed() {
  let stood = stood().await;
  let field =
    |key: &str| json!({ "key": key, "label": key, "masked": false, "input": "line", "required": true });

  step(
    &stood,
    "secret-kind",
    Step::Add,
    &ask(
      Some("test-pair"),
      json!({ "name": "Pair", "fields": [field("LEFT")] }),
      json!({}),
      json!({}),
    ),
  )
  .await
  .unwrap();
  let changed = step(
    &stood,
    "secret-kind",
    Step::Set,
    &ask(
      Some("test-pair"),
      json!({ "name": "Pair kept" }),
      json!({ "fields": field("RIGHT") }),
      json!({}),
    ),
  )
  .await
  .unwrap();
  assert_eq!(changed["name"], "Pair kept", "{changed}");
  assert_eq!(changed["fields"].as_array().unwrap().len(), 2, "{changed}");

  let changed = step(
    &stood,
    "secret-kind",
    Step::Set,
    &ask(Some("test-pair"), json!({}), json!({}), json!({ "fields": "LEFT" })),
  )
  .await
  .unwrap();
  assert_eq!(changed["fields"][0]["key"], "RIGHT", "{changed}");
  assert_eq!(changed["name"], "Pair kept", "a field not named stands: {changed}");

  step(&stood, "secret-kind", Step::Remove, &keyed("test-pair")).await.unwrap();
  assert!(
    refusal(step(&stood, "secret-kind", Step::Show, &keyed("test-pair")).await)
      .contains("secret-kind list")
  );
}

#[tokio::test]
async fn a_secret_space_lists_and_empties_names_and_never_takes_a_value() {
  let stood = stood().await;

  stood
    .web
    .call(
      reqwest::Method::PUT,
      &format!("/users/{}/secrets/test-key", stood.administrator),
      Some(json!({ "value": "the value" })),
    )
    .await
    .unwrap();
  let listed = step(&stood, "secret-space", Step::List, &keyed("platform")).await.unwrap();
  assert!(
    listed["secrets"].as_array().unwrap().iter().any(|secret| secret["name"] == "test-key"),
    "{listed}"
  );
  assert!(!listed.to_string().contains("the value"), "{listed}");
  let shown = step(&stood, "secret-space", Step::Show, &keyed("platform/test-key")).await.unwrap();
  assert_eq!(shown["name"], "test-key", "{shown}");

  step(&stood, "secret-space", Step::Remove, &keyed("platform/test-key")).await.unwrap();
  let listed = step(&stood, "secret-space", Step::List, &keyed("platform")).await.unwrap();
  assert!(listed["secrets"].as_array().unwrap().is_empty(), "{listed}");

  for refused in [Step::Add, Step::Set] {
    assert!(
      refusal(step(&stood, "secret-space", refused, &keyed("platform/test-key")).await)
        .contains("bmo/secret_request")
    );
  }
  assert!(
    refusal(step(&stood, "secret-space", Step::List, &keyed("person:3")).await)
      .contains("names no secret space")
  );
}

#[tokio::test]
async fn a_chain_link_takes_a_value_and_its_rules_one_at_a_time_and_follows_above_once_removed() {
  let stood = stood().await;
  let declared = json!({
    "key": "test.flag", "declaredBy": "unit-a", "description": "A flag.", "shape": "flag", "choices": [],
    "mode": "nearest", "default": false, "rules": true, "levels": ["platform", "unit", "person"],
  });
  stood
    .web
    .call(reqwest::Method::PUT, "/chain/kinds/test.flag", Some(declared))
    .await
    .unwrap();
  let key = "test.flag/platform";

  let kinds = step(&stood, "chain-link", Step::List, &keyed("")).await.unwrap();
  assert!(kinds.to_string().contains("test.flag"), "{kinds}");
  let entry = step(
    &stood,
    "chain-link",
    Step::Set,
    &ask(Some(key), json!({ "value": true }), json!({}), json!({})),
  )
  .await
  .unwrap();
  assert_eq!(entry["value"], true, "{entry}");

  let who = format!("person:{}", stood.person);
  let entry = step(
    &stood,
    "chain-link",
    Step::Set,
    &ask(Some(key), json!({}), json!({ "rules": { "who": who, "value": false } }), json!({})),
  )
  .await
  .unwrap();
  assert_eq!(entry["rules"].as_array().unwrap().len(), 1, "{entry}");
  assert_eq!(entry["value"], true, "the value stands: {entry}");
  let entry = step(
    &stood,
    "chain-link",
    Step::Set,
    &ask(Some(key), json!({}), json!({}), json!({ "rules": who })),
  )
  .await
  .unwrap();
  assert!(entry["rules"].as_array().unwrap().is_empty(), "{entry}");

  step(&stood, "chain-link", Step::Remove, &keyed(key)).await.unwrap();
  let entry = step(&stood, "chain-link", Step::Show, &keyed(key)).await.unwrap();
  assert!(entry["value"].is_null(), "{entry}");
  assert!(refusal(step(&stood, "chain-link", Step::Add, &keyed(key)).await).contains("chain-link set"));
  assert!(
    refusal(step(&stood, "chain-link", Step::Show, &keyed("test.flag")).await).contains("<kind>/<link>")
  );
}

#[tokio::test]
async fn a_chain_group_is_made_renamed_its_members_changed_one_at_a_time_and_removed() {
  let stood = stood().await;
  let person = stood.person.to_string();

  let made = step(
    &stood,
    "chain-group",
    Step::Add,
    &ask(None, json!({ "unit": stood.company, "name": "group-a" }), json!({}), json!({})),
  )
  .await
  .unwrap();
  let group = made["id"].to_string();

  let changed = step(
    &stood,
    "chain-group",
    Step::Set,
    &ask(
      Some(&group),
      json!({ "name": "group-b" }),
      json!({ "members": person.clone() }),
      json!({}),
    ),
  )
  .await
  .unwrap();
  assert_eq!(changed["name"], "group-b", "{changed}");
  assert_eq!(changed["members"].as_array().unwrap().len(), 1, "{changed}");
  let changed = step(
    &stood,
    "chain-group",
    Step::Set,
    &ask(Some(&group), json!({}), json!({}), json!({ "members": person })),
  )
  .await
  .unwrap();
  assert_eq!(changed["name"], "group-b", "the name stands: {changed}");
  assert!(changed["members"].as_array().unwrap().is_empty(), "{changed}");

  let listed = step(&stood, "chain-group", Step::List, &keyed(stood.company)).await.unwrap();
  assert_eq!(listed["groups"].as_array().unwrap().len(), 1, "{listed}");
  step(&stood, "chain-group", Step::Remove, &keyed(&group)).await.unwrap();
  let listed = step(&stood, "chain-group", Step::List, &keyed(stood.company)).await.unwrap();
  assert!(listed["groups"].as_array().unwrap().is_empty(), "{listed}");
}

#[tokio::test]
async fn an_invitation_is_listed_and_dropped_never_changed_and_a_unit_is_named_to_make_one() {
  let stood = stood().await;

  let listed = step(&stood, "invite", Step::List, &keyed("")).await.unwrap();
  assert!(listed["invites"].as_array().unwrap().is_empty(), "{listed}");
  assert!(refusal(step(&stood, "invite", Step::Add, &keyed("")).await).contains("--set unit="));
  assert!(refusal(step(&stood, "invite", Step::Set, &keyed("a-token")).await).contains("invite remove"));
  let why = refusal(step(&stood, "invite", Step::Show, &keyed("no-such-token")).await);
  assert!(why.contains("(404"), "{why}");
}

#[tokio::test]
async fn the_verbs_call_under_the_agency_s_key_and_under_the_token_where_the_key_is_refused() {
  let stood = stood().await;
  let folder = tempfile::tempdir().unwrap();
  let env = folder.path().join("env");
  std::fs::create_dir_all(env.join("identity")).unwrap();
  std::fs::write(env.join("identity/agency.token"), "key of the agency\n").unwrap();
  let known = tempfile::tempdir().unwrap();
  std::fs::write(known.path().join("agency.token"), "key of the agency\n").unwrap();

  let service = stood.scratch.service.clone().reading_identities(known.path().to_owned());
  let app = in_force(service, TOKEN.into()).await.unwrap();
  let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
  let address = format!("http://{}", listener.local_addr().unwrap());
  tokio::spawn(async move { axum::serve(listener, app).await });
  let administrator = stood.administrator.to_string();
  let reach = |token: &str| {
    std::fs::write(env.join("web-verbs.env"), format!("WEB_ADDRESS={address}\nWEB_TOKEN={token}\n"))
      .unwrap();
    Web::from_data_root(folder.path(), &administrator)
  };

  assert!(reach("no token of the server's").await.is_ok());

  std::fs::write(env.join("identity/agency.token"), "a key the service does not know\n").unwrap();
  assert!(reach(TOKEN).await.is_ok());
  assert!(reach("no token of the server's").await.is_err());
}
