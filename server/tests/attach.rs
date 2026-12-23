//! What attaches (docs/accounts.md, 「What attaches」): a service's attachment under its key, and the owner records
//! followed by their revision.

use std::time::Duration;

use axum::Router;
use axum::http::{Method, StatusCode};
use bmo_web_server::routes::in_force;
use serde_json::{Value, json};

use crate::callers::{KEY_A, KEY_B, TOKEN, call, declared, holds, kept, line, standing};
use crate::support::Scratch;

fn attachment(address: &str) -> Value {
  json!({
    "address": address,
    "name": { "en": "A" },
    "icon": "i-a",
    "links": [{ "kind": "book", "name": { "en": "Book" }, "icon": "i-book", "tab": true }],
  })
}

async fn listed(app: &Router) -> Vec<Value> {
  let (status, said) = call(app, Method::GET, "/attachments", None, Value::Null).await;
  assert_eq!(status, StatusCode::OK, "{said}");

  said["attachments"].as_array().unwrap().clone()
}

#[tokio::test]
async fn a_service_states_and_withdraws_its_own_attachment_alone() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  kept(folder.path(), "svc-b", KEY_B);
  let app = standing(&scratch, folder.path()).await;
  let put = |key, body| call(&app, Method::PUT, "/attachments", key, body);

  for address in [
    "a/b",
    "ftp://127.0.0.1",
    "http://example.com",
    "http://8.8.8.8:1",
    "https://user@example.com",
    "https://example.com/?q=1",
    "https://example.com/#a",
  ] {
    let (status, said) = put(Some(KEY_A), attachment(address)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{address}: {said}");
  }
  let (status, _) = put(None, attachment("http://127.0.0.1:1")).await;
  assert_eq!(status, StatusCode::UNAUTHORIZED);

  for (key, address) in [(KEY_A, "http://127.0.0.2:1"), (KEY_B, "https://b.example.com")] {
    let (status, said) = put(Some(key), attachment(address)).await;
    assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  }
  let (status, _) =
    put(Some(KEY_A), json!({ "address": "http://[::1]:2", "name": { "en": "A2" }, "icon": "i" })).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let all = listed(&app).await;
  assert_eq!(all[0]["service"], "svc-a");
  assert_eq!(all[0]["address"], "http://[::1]:2");
  assert_eq!(all[0]["links"], json!([]), "stated whole");
  assert_eq!(all[1]["address"], "https://b.example.com");

  let (status, _) = call(&app, Method::DELETE, "/attachments/svc-b", Some(KEY_A), Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, _) = call(&app, Method::DELETE, "/attachments", Some(KEY_A), Value::Null).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  assert_eq!(listed(&app).await.len(), 1);
  let (status, _) = call(&app, Method::DELETE, "/attachments/svc-b", None, Value::Null).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  assert!(listed(&app).await.is_empty());
}

#[tokio::test]
async fn an_attachment_keeps_what_it_extends_and_its_removal_takes_its_requests() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  kept(folder.path(), "svc-b", KEY_B);
  let app = standing(&scratch, folder.path()).await;
  let extends = json!({
    "fills": [{ "slot": "receiver/road", "settings": { "key": "a" } }],
    "section": { "id": "a", "default": "read", "writes": true, "open": ["/open"] },
    "removal": "/accounts",
    "words": { "a.refused": { "en": "No" } },
  });
  let mut stated = attachment("http://127.0.0.1:1");
  stated.as_object_mut().unwrap().extend(extends.as_object().unwrap().clone());

  let (status, said) = call(&app, Method::PUT, "/attachments", Some(KEY_A), stated.clone()).await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  let shown = listed(&app).await;
  for part in ["fills", "section", "removal", "words"] {
    assert_eq!(shown[0][part], extends[part], "{part}");
  }
  stated["fills"] = json!([{ "slot": "no slot" }]);
  let (status, _) = call(&app, Method::PUT, "/attachments", Some(KEY_A), stated).await;
  assert_eq!(status, StatusCode::BAD_REQUEST);

  let (status, _) =
    call(&app, Method::PUT, "/attachments", Some(KEY_B), attachment("http://127.0.0.1:2")).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  assert!(listed(&app).await[1].get("fills").is_none(), "nothing stated, nothing listed");

  declared(&app, KEY_B, vec![line("service:?", "viewer", "svc-b/doc:*")]).await;
  declared(&app, KEY_A, vec![line("service:svc-a", "viewer", "svc-b/doc:*")]).await;
  let (status, _) = call(&app, Method::DELETE, "/attachments", Some(KEY_A), Value::Null).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  assert!(holds(&app, "service:svc-a", "viewer", "svc-b/doc:*").await, "a withdrawal keeps it");
  let (status, _) = call(&app, Method::DELETE, "/attachments/svc-a", None, Value::Null).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  assert!(!holds(&app, "service:svc-a", "viewer", "svc-b/doc:*").await);
}

fn record(name: &str, people: Value) -> Value {
  json!({ "name": name, "room": "7", "archived": false, "people": people })
}

async fn after(app: &Router, revision: i64) -> Vec<Value> {
  let path = format!("/owners?after={revision}");
  let (status, said) = call(app, Method::GET, &path, None, Value::Null).await;
  assert_eq!(status, StatusCode::OK, "{said}");

  said["owners"].as_array().unwrap().clone()
}

async fn holding(scratch: &Scratch, folder: &std::path::Path, hold: Duration) -> Router {
  let _ = standing(scratch, folder).await;

  in_force(
    scratch.service.clone().reading_identities(folder.to_owned()).holding_owners(hold),
    TOKEN.into(),
  )
  .await
  .unwrap()
}

#[tokio::test]
async fn an_owner_record_is_its_namespaces_to_state_and_a_deletion_stays() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  kept(folder.path(), "svc-b", KEY_B);
  let app = holding(&scratch, folder.path(), Duration::ZERO).await;
  let people = json!([{ "account": 1, "access": "owner" }, { "account": 2, "access": "read" }]);
  let reordered = json!([people[1], people[0]]);
  let put = |key, path, body| call(&app, Method::PUT, path, key, body);

  let (status, _) = put(Some(KEY_B), "/owners/svc-a:1", record("x", people.clone())).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, _) = call(&app, Method::DELETE, "/owners/svc-a:1", Some(KEY_B), Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  assert!(after(&app, 0).await.is_empty());

  for people in [&people, &reordered] {
    let (status, said) = put(Some(KEY_A), "/owners/svc-a:1", record("one", people.clone())).await;
    assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
  }
  let first = after(&app, 0).await;
  assert_eq!(first[0]["revision"], 1, "the same content again raises none");
  assert!(first[0].get("people").is_none());

  let (_, said) = call(&app, Method::GET, "/owners/svc-a:1?account=2", None, Value::Null).await;
  assert_eq!(said["access"], "read", "{said}");
  let (_, said) = call(&app, Method::GET, "/owners/svc-a:1?account=3", None, Value::Null).await;
  assert_eq!(said["access"], Value::Null);
  let (status, _) = call(&app, Method::GET, "/owners/svc-a:9?account=1", None, Value::Null).await;
  assert_eq!(status, StatusCode::NOT_FOUND);

  // A deletion, of a label never stated too, is a mark a follower reads, and the label stays deleted.
  for label in ["svc-a:1", "svc-a:2"] {
    let path = format!("/owners/{label}");
    let (status, _) = call(&app, Method::DELETE, &path, Some(KEY_A), Value::Null).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
  }
  let gone = after(&app, 1).await;
  assert_eq!(
    gone.iter().map(|one| one["deleted"].as_bool().unwrap()).collect::<Vec<_>>(),
    [true, true]
  );
  let (status, _) = put(Some(KEY_A), "/owners/svc-a:1", record("one", people)).await;
  assert_eq!(status, StatusCode::GONE);
}

#[tokio::test]
async fn writes_at_once_leave_no_revision_behind_and_a_held_ask_answers_the_next_one() {
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();
  kept(folder.path(), "svc-a", KEY_A);
  let app = holding(&scratch, folder.path(), Duration::from_secs(30)).await;
  let put = |id: i32| {
    let app = app.clone();

    async move {
      let path = format!("/owners/svc-a:{id}");
      let (status, said) = call(&app, Method::PUT, &path, Some(KEY_A), record("n", json!([]))).await;
      assert_eq!(status, StatusCode::NO_CONTENT, "{said}");
    }
  };

  let writes = (0..8).map(|id| tokio::spawn(put(id))).collect::<Vec<_>>();
  for write in writes {
    write.await.unwrap();
  }
  let revisions = after(&app, 0)
    .await
    .iter()
    .map(|one| one["revision"].as_i64().unwrap())
    .collect::<Vec<_>>();
  assert_eq!(revisions, (1..=8).collect::<Vec<_>>());

  let held = {
    let app = app.clone();

    tokio::spawn(async move { after(&app, 8).await })
  };
  tokio::task::yield_now().await;
  put(8).await;
  let next = tokio::time::timeout(Duration::from_secs(10), held).await.unwrap().unwrap();
  assert_eq!(next[0]["owner"], "svc-a:8");
}
