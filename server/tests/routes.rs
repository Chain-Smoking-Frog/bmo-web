//! Every route of `docs/boundary.md`'s 「What the server serves」 but the fixed lines, asked over the router as
//! a caller asks it: with the token, in snake_case JSON, a user named by a string; and the receiver's client
//! against a stand-in receiver.

use crate::support;

use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use axum::routing::get;
use axum::{Json, Router};
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::issued::marked;
use bmo_web_server::receiver::{Receiver, ReceiverClient};
use bmo_web_server::routes::in_force;
use bmo_web_server::security::mail::{MailClient, MailService, Outgoing};
use bmo_web_server::users::{link, set_sign_in, user_for_sender};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use support::{
  OWNER, ROOM, Scratch, SharedDatabase, console_hash, found_whole_by_the_secret_shape, link_owner, ready,
};
use tower::ServiceExt;

const TOKEN: &str = "the server's token";

/// A database the move has run on, with the owner's account. Shared by the tests that only read or write rows of
/// their own.
async fn moved() -> Scratch {
  static SHARED: SharedDatabase = SharedDatabase::new();

  SHARED.get(seed).await
}

async fn seed(scratch: Scratch) -> Scratch {
  scratch.console_account("boss", &console_hash("the password")).await;
  let the_move = run_move(scratch.db(), MoveAsk::default()).await.unwrap();

  link_owner(&scratch, &the_move).await;

  scratch
}

async fn app(scratch: &Scratch) -> Router {
  in_force(scratch.service.clone(), TOKEN.into()).await.unwrap()
}

/// A request with the token, and the status and body it is answered with.
async fn ask(app: &Router, method: Method, path: &str, body: Option<Value>) -> (StatusCode, Value) {
  asked(app, method, path, body, Some(TOKEN)).await
}

async fn asked(
  app: &Router,
  method: Method,
  path: &str,
  body: Option<Value>,
  token: Option<&str>,
) -> (StatusCode, Value) {
  let mut request = Request::builder().method(method).uri(path).header("x-real-ip", "127.0.0.1");

  if let Some(token) = token {
    request = request.header(header::AUTHORIZATION, format!("Bearer {token}"));
  }

  let request = match body {
    Some(body) => request
      .header(header::CONTENT_TYPE, "application/json")
      .body(Body::from(body.to_string()))
      .unwrap(),
    None => request.body(Body::empty()).unwrap(),
  };
  let answer = app.clone().oneshot(request).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();
  let body = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() };

  (status, body)
}

async fn owner_user(app: &Router) -> String {
  let (status, said) = ask(app, Method::GET, &format!("/senders/{OWNER}/user"), None).await;

  assert_eq!(status, StatusCode::OK, "{said}");

  said["user"].as_str().expect("a user's id is a string").to_owned()
}

#[tokio::test]
async fn the_health_answers_without_a_token_and_every_other_route_refuses_without_it() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let (status, said) = asked(&app, Method::GET, "/health", None, None).await;

  assert_eq!(status, StatusCode::OK);
  assert_eq!(said["ok"], true);
  assert_eq!(said["inForce"], true);
  assert_eq!(said["version"], bmo_web_server::VERSION);

  for (method, path) in [
    (Method::GET, "/accounts/model"),
    (Method::POST, "/accounts/move"),
    (Method::GET, "/senders/42/user"),
    (Method::POST, "/users/senders"),
    (Method::POST, "/checks/entry"),
    (Method::POST, "/room-moves"),
    (Method::GET, "/users/1/secrets"),
    (Method::PUT, "/users/1/secrets/a-name"),
    (Method::GET, "/secret-kinds"),
    (Method::POST, "/secret-kinds"),
  ] {
    for token in [None, Some("not the token")] {
      let (status, said) = asked(&app, method.clone(), path, None, token).await;

      assert_eq!(status, StatusCode::UNAUTHORIZED, "{method} {path}");
      assert_eq!(said["code"], "unauthorized", "{said}");
      assert!(said["error"].is_string(), "{said}");
    }
  }
}

#[tokio::test]
async fn the_users_asked_answer_with_their_every_sender_in_the_order_asked() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let owner = owner_user(&app).await;
  // One account wearing two identities, one wearing none, and a number no account holds.
  let member = user_for_sender(scratch.db(), 7_001).await.unwrap();

  link(scratch.db(), 7_002, member).await.unwrap();

  let naked = set_sign_in(scratch.db(), "nobody", "a password", false).await.unwrap().user;

  let (status, said) = ask(
    &app,
    Method::POST,
    "/users/senders",
    Some(json!({ "users": [member, 9_999_999, member, naked] })),
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(
    said,
    json!({
      "users": [
        { "user": member.to_string(), "senders": [7_001, 7_002] },
        { "user": naked.to_string(), "senders": [] }
      ]
    }),
    "each user asked that stands answers once in the order asked, an account with no identity answers empty, and a number no account holds is absent"
  );

  // The account the move made answers with the identity it left on it.
  let (status, said) = ask(&app, Method::POST, "/users/senders", Some(json!({ "users": [1] }))).await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["users"][0]["user"], owner);
  assert_eq!(said["users"][0]["senders"], json!([OWNER]));

  // Nothing asked answers nothing.
  let (_, said) = ask(&app, Method::POST, "/users/senders", Some(json!({ "users": [] }))).await;

  assert_eq!(said, json!({ "users": [] }));
}

#[tokio::test]
async fn the_model_stands_once_the_move_is_written_and_nothing_needing_it_answers_before() {
  ready();
  let scratch = Scratch::new().await;
  let app = app(&scratch).await;

  scratch.console_account("boss", &console_hash("the password")).await;

  let (status, said) = ask(&app, Method::GET, "/accounts/model", None).await;

  assert_eq!(status, StatusCode::OK);
  assert_eq!(said["inForce"], false);
  assert!(said["why"].is_string(), "{said}");

  let (status, said) = ask(&app, Method::GET, "/senders/42/user", None).await;

  assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
  assert_eq!(said["code"], "not-in-force", "{said}");

  // A field the move reads no more, such as the rooms it once granted on or the senders it once linked, is passed
  // over.
  let the_move = json!({ "ownerSenders": [OWNER], "rooms": [ROOM] });
  let (status, said) = ask(&app, Method::POST, "/accounts/move", Some(the_move.clone())).await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!((said["done"].clone(), said["written"].clone()), (json!(true), json!(true)));
  assert!(said["administrator"].is_string(), "{said}");
  assert_eq!(ask(&app, Method::GET, "/accounts/model", None).await.1["inForce"], true);

  let (_, again) = ask(&app, Method::POST, "/accounts/move", Some(the_move)).await;

  assert_eq!(again["written"], false);

  // The move links no sender: the owner links his own as any person does.
  assert_eq!(
    ask(&app, Method::GET, &format!("/senders/{OWNER}/user"), None).await.0,
    StatusCode::NOT_FOUND
  );

  assert_eq!(ask(&app, Method::GET, "/senders/9999/user", None).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_sender_names_its_user_and_a_user_names_its_senders() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let user = owner_user(&app).await;
  let (status, said) = ask(&app, Method::GET, "/senders/9999/user", None).await;

  assert_eq!(status, StatusCode::NOT_FOUND);
  assert_eq!(said["code"], "not-found");

  let (status, said) = ask(&app, Method::GET, &format!("/users/{user}"), None).await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["user"], user);
  assert_eq!(said["name"], "boss");
  assert_eq!(said["administrator"], true);
  assert_eq!(said["senders"], json!([OWNER]));

  let (status, said) = ask(&app, Method::GET, &format!("/users/{user}/senders"), None).await;

  assert_eq!(status, StatusCode::OK);
  assert_eq!(said["senders"], json!([OWNER]));
  assert_eq!(ask(&app, Method::GET, "/users/987654/senders", None).await.0, StatusCode::NOT_FOUND);
  assert_eq!(ask(&app, Method::GET, "/users/someone", None).await.0, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn the_senders_asked_answer_their_users_and_whether_each_may_sign_in() {
  ready();
  let scratch = moved().await;
  // A sender given a user of its own, which has no way to sign in.
  const GRANTED: i64 = 4321;
  let granted = user_for_sender(scratch.db(), GRANTED).await.unwrap();
  let app = app(&scratch).await;
  let user = owner_user(&app).await;
  let body = json!({ "senders": [9999, GRANTED, OWNER, GRANTED] });
  let (status, said) = ask(&app, Method::POST, "/senders/users", Some(body)).await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(
    said["links"],
    json!([
      { "sender": GRANTED, "user": granted.to_string(), "signsIn": false },
      { "sender": OWNER, "user": user, "signsIn": true },
    ])
  );

  let (status, said) = ask(&app, Method::POST, "/senders/users", Some(json!({ "senders": [] }))).await;

  assert_eq!(status, StatusCode::OK);
  assert_eq!(said["links"], json!([]));
  assert_eq!(
    ask(&app, Method::POST, "/senders/users", Some(json!({ "senders": "all" }))).await.0,
    StatusCode::BAD_REQUEST
  );
}

#[tokio::test]
async fn a_password_changes_on_the_current_one_and_a_name_another_user_holds_is_refused() {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  let the_move = run_move(scratch.db(), MoveAsk::default()).await.unwrap();

  link_owner(&scratch, &the_move).await;
  set_sign_in(scratch.db(), "someone else", "their password", false).await.unwrap();

  let app = app(&scratch).await;
  let user = owner_user(&app).await;
  let path = format!("/users/{user}/password");
  let (status, said) = ask(
    &app,
    Method::POST,
    &path,
    Some(json!({ "current": "wrong", "next": "the next password" })),
  )
  .await;

  assert_eq!(status, StatusCode::UNAUTHORIZED);
  assert_eq!(said["code"], "wrong-password");
  assert_eq!(
    ask(
      &app,
      Method::POST,
      &path,
      Some(json!({ "current": "the password", "next": "the next password" }))
    )
    .await
    .0,
    StatusCode::NO_CONTENT
  );

  let path = format!("/users/{user}/name");
  let (status, said) = ask(&app, Method::POST, &path, Some(json!({ "name": "someone else" }))).await;

  assert_eq!(status, StatusCode::CONFLICT);
  assert_eq!(said["code"], "name-taken");
  assert_eq!(
    ask(&app, Method::POST, &path, Some(json!({ "name": "the boss" }))).await.0,
    StatusCode::NO_CONTENT
  );
  assert_eq!(ask(&app, Method::GET, &format!("/users/{user}"), None).await.1["name"], "the boss");
}

#[tokio::test]
async fn a_phone_key_is_made_read_adopted_and_taken_away() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let user = owner_user(&app).await;
  let (status, made) = ask(&app, Method::POST, "/phones", Some(json!({ "user": user }))).await;

  assert_eq!(status, StatusCode::OK, "{made}");

  let (status, held) = ask(&app, Method::POST, "/phones/who", Some(json!({ "key": made["key"] }))).await;

  assert_eq!(status, StatusCode::OK);
  assert_eq!((held["user"].clone(), held["name"].clone()), (json!(user), json!("boss")));

  let token = "a-token-issued-before-the-model-for-the-routes-0123";
  let (status, adopted) =
    ask(&app, Method::POST, "/phones/adopt", Some(json!({ "token": token, "user": user }))).await;

  assert_eq!(status, StatusCode::OK, "{adopted}");
  assert_eq!(
    ask(&app, Method::POST, "/phones/who", Some(json!({ "key": token }))).await.1["hash"],
    adopted["hash"]
  );

  let path = format!("/phones/{}", made["hash"].as_str().unwrap());

  assert_eq!(ask(&app, Method::DELETE, &path, None).await.0, StatusCode::NO_CONTENT);
  assert_eq!(
    ask(&app, Method::POST, "/phones/who", Some(json!({ "key": made["key"] }))).await.0,
    StatusCode::UNAUTHORIZED
  );
}

#[tokio::test]
async fn a_new_phone_key_carries_the_mark_and_is_found_by_the_secret_shape_alone() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let user = owner_user(&app).await;
  let (status, made) = ask(&app, Method::POST, "/phones", Some(json!({ "user": user }))).await;

  assert_eq!(status, StatusCode::OK, "{made}");
  found_whole_by_the_secret_shape(made["key"].as_str().unwrap());
}

#[tokio::test]
async fn a_bare_phone_key_of_64_letters_and_digits_still_answers() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let user = owner_user(&app).await;
  let bare = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ01";
  let (status, adopted) =
    ask(&app, Method::POST, "/phones/adopt", Some(json!({ "token": bare, "user": user }))).await;

  assert_eq!(status, StatusCode::OK, "{adopted}");

  let (status, held) = ask(&app, Method::POST, "/phones/who", Some(json!({ "key": bare }))).await;

  assert_eq!(status, StatusCode::OK, "{held}");
  assert_eq!(held["user"], json!(user));
}

#[tokio::test]
async fn the_server_s_bearer_is_taken_bare_or_with_the_mark() {
  ready();
  let scratch = moved().await;
  let bare = "0123456789abcdef".repeat(4);
  let path = format!("/senders/{OWNER}/user");

  for token in [bare.clone(), marked(&bare)] {
    let app = in_force(scratch.service.clone(), token.clone()).await.unwrap();

    assert_eq!(asked(&app, Method::GET, &path, None, Some(&token)).await.0, StatusCode::OK, "{token}");
    assert_eq!(
      asked(&app, Method::GET, &path, None, Some(TOKEN)).await.0,
      StatusCode::UNAUTHORIZED,
      "{token}"
    );
  }
}

#[tokio::test]
async fn an_empty_token_configured_matches_no_call_an_empty_one_among_them() {
  ready();
  let scratch = moved().await;
  let path = format!("/senders/{OWNER}/user");

  for token in ["", " "] {
    let app = in_force(scratch.service.clone(), token.to_owned()).await.unwrap();

    for presented in [Some(token), Some(""), None] {
      assert_eq!(
        asked(&app, Method::GET, &path, None, presented).await.0,
        StatusCode::UNAUTHORIZED,
        "{token:?} {presented:?}"
      );
    }
  }
}

#[tokio::test]
async fn a_body_that_does_not_read_is_refused_naming_why() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let (status, said) = ask(&app, Method::POST, "/checks/unit", Some(json!({ "unit": "seven" }))).await;

  assert_eq!(status, StatusCode::BAD_REQUEST);
  assert_eq!(said["code"], "bad-request");
  assert!(said["error"].as_str().unwrap().contains("the body does not read"), "{said}");
}

/// A stand-in receiver answering a room's leaders and its console members to its token alone: one leader and two
/// members for `ROOM`, none for any other.
async fn stand_in_receiver() -> String {
  fn answered(headers: &axum::http::HeaderMap, answer: Value) -> Result<Json<Value>, StatusCode> {
    if headers.get(header::AUTHORIZATION).and_then(|value| value.to_str().ok())
      != Some("Bearer the receiver's token")
    {
      return Err(StatusCode::UNAUTHORIZED);
    }

    Ok(Json(answer))
  }

  let app = Router::new()
    .route(
      "/rooms/{chat}/leaders",
      get(
        |axum::extract::Path(chat): axum::extract::Path<i64>, headers: axum::http::HeaderMap| async move {
          // A room two below names the unit leading it, as a receiver that names units answers.
          let answer = match chat {
            ROOM => json!({ "leaders": [42] }),
            _ if chat == ROOM - 2 => json!({ "leaders": [], "units": [7] }),
            _ => json!({ "leaders": [] }),
          };

          answered(&headers, answer)
        },
      ),
    )
    .route(
      "/rooms/{chat}/accounts",
      get(
        |axum::extract::Path(chat): axum::extract::Path<i64>, headers: axum::http::HeaderMap| async move {
          let accounts = if chat == ROOM {
            json!([{ "account": 42, "addedBy": null, "addedAt": null }, { "account": 43, "addedBy": 42, "addedAt": 1 }])
          } else {
            json!([])
          };

          answered(&headers, json!({ "accounts": accounts }))
        },
      ),
    );
  let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
  let address = format!("http://{}", listener.local_addr().unwrap());

  tokio::spawn(async move { axum::serve(listener, app).await });

  address
}

#[tokio::test]
async fn the_receivers_client_reads_a_rooms_leaders_and_members() {
  ready();
  let address = stand_in_receiver().await;
  let client = ReceiverClient::new(&address, "the receiver's token").unwrap();

  assert_eq!(client.leaders_of(ROOM).await.unwrap(), vec![42]);
  assert_eq!(client.leaders_of(ROOM - 1).await.unwrap(), Vec::<i32>::new());
  // The units leading a room stand where the answer names them, and are none of the answer's word where it does not.
  assert_eq!(client.leadership(ROOM).await.unwrap().units, None);
  assert_eq!(client.leadership(ROOM - 2).await.unwrap().units, Some(vec![7]));
  assert_eq!(client.members_of(ROOM).await.unwrap(), vec![42, 43]);
  assert_eq!(client.members_of(ROOM - 1).await.unwrap(), Vec::<i32>::new());
  assert_eq!(
    ReceiverClient::new(&address, "not the token")
      .unwrap()
      .leaders_of(ROOM)
      .await
      .unwrap_err()
      .code,
    "upstream-failed"
  );
  assert!(ReceiverClient::new("https://elsewhere.example", "a token").is_err());
}

#[tokio::test]
async fn the_rooms_a_console_has_open_are_put_and_read_for_the_receiver() {
  ready();

  let scratch = moved().await;
  let app = app(&scratch).await;

  let (status, put) = ask(&app, Method::PUT, "/watching", Some(json!({ "rooms": [2, 1, 2] }))).await;

  assert_eq!(status, StatusCode::OK, "{put}");
  assert_eq!(put["rooms"], json!([1, 2]), "sorted and without a repeat");

  let (status, read) = ask(&app, Method::GET, "/watching", None).await;

  assert_eq!(status, StatusCode::OK, "{read}");
  assert_eq!(read["rooms"], json!(put["rooms"]));
  assert!(read["at"].is_i64(), "the moment the console last said so stands");
}

/// How far a user has read a room: the user, the room, the message and when it was sent.
type Mark<'a> = (&'a str, i64, Option<i64>, i64);

async fn read_up_to(scratch: &Scratch, marks: &[Mark<'_>]) {
  for (user, room, message, sent_at) in marks {
    scratch
      .run(
        r#"INSERT INTO "web_room_reads"
           ("user_name", "chat_id", "message_id", "sent_at", "row_order", "created_at", "read_at")
           VALUES ($1, $2, $3, $4, 0, 1, 1)"#,
        vec![(*user).into(), (*room).into(), (*message).into(), (*sent_at).into()],
      )
      .await;
  }
}

/// Every mark in the two rooms, as `user/room/message`, a mark on no message ending there.
async fn marks_in(scratch: &Scratch, rooms: [i64; 2]) -> Vec<String> {
  bmo_web_server::all(
    scratch.db(),
    r#"SELECT concat("user_name", '/', "chat_id", '/', "message_id") AS "mark" FROM "web_room_reads"
       WHERE "chat_id" IN ($1, $2) ORDER BY 1"#,
    rooms.map(Into::into).to_vec(),
  )
  .await
  .unwrap()
  .iter()
  .map(|row| row.try_get("", "mark").unwrap())
  .collect()
}

async fn room_moved(app: &Router, from: i64, to: i64, messages: Value) -> Value {
  let body = json!({ "fromRoomId": from, "toRoomId": to, "messages": messages });
  let (status, said) = ask(app, Method::POST, "/room-moves", Some(body)).await;

  assert_eq!(status, StatusCode::OK, "{said}");

  said["moved"]["roomReads"].clone()
}

#[tokio::test]
async fn a_rooms_read_marks_move_with_its_messages_and_back() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let (old, new) = (-710, -711);

  read_up_to(
    &scratch,
    &[
      ("a", old, Some(10), 5),
      ("b", old, Some(11), 6),
      ("c", old, Some(30), 7),
      ("d", old, None, 8),
      ("a", -712, Some(10), 5),
    ],
  )
  .await;

  let before = marks_in(&scratch, [old, new]).await;
  // A message's new number is another's old one.
  let there = json!([{ "from": 10, "to": 11 }, { "from": 11, "to": 12 }]);
  let after = ["a/-711/11", "b/-711/12", "c/-711/30", "d/-711/"];

  assert_eq!(room_moved(&app, old, new, there.clone()).await, 4);
  assert_eq!(marks_in(&scratch, [old, new]).await, after);

  assert_eq!(room_moved(&app, old, new, there).await, 0);
  assert_eq!(marks_in(&scratch, [old, new]).await, after);

  let back = json!([{ "from": 11, "to": 10 }, { "from": 12, "to": 11 }]);

  assert_eq!(room_moved(&app, new, old, back).await, 4);
  assert_eq!(marks_in(&scratch, [old, new]).await, before);
  assert_eq!(marks_in(&scratch, [-712, -712]).await, ["a/-712/10"]);
}

#[tokio::test]
async fn of_a_users_marks_in_both_rooms_the_later_one_stands() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let (old, new) = (-720, -721);

  read_up_to(
    &scratch,
    &[
      ("ahead", old, Some(1), 9),
      ("ahead", new, Some(50), 8),
      ("behind", old, Some(1), 7),
      ("behind", new, Some(50), 8),
      ("level", old, Some(1), 8),
      ("level", new, Some(50), 8),
      ("only-new", new, Some(1), 8),
    ],
  )
  .await;

  assert_eq!(room_moved(&app, old, new, json!([{ "from": 1, "to": 2 }])).await, 3);
  assert_eq!(
    marks_in(&scratch, [old, new]).await,
    ["ahead/-721/2", "behind/-721/50", "level/-721/50", "only-new/-721/1"]
  );
}

/// Every leave in the two rooms, as `user/room`.
async fn leaves_in(scratch: &Scratch, rooms: [i64; 2]) -> Vec<String> {
  bmo_web_server::all(
    scratch.db(),
    r#"SELECT concat("user_id", '/', "chat_id") AS "leave" FROM "web_room_leaves"
       WHERE "chat_id" IN ($1, $2) ORDER BY 1"#,
    rooms.map(Into::into).to_vec(),
  )
  .await
  .unwrap()
  .iter()
  .map(|row| row.try_get("", "leave").unwrap())
  .collect()
}

#[tokio::test]
async fn the_accounts_that_left_a_room_have_left_it_under_its_new_number() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let (old, new) = (-740, -741);

  for (user, room) in [(1_i64, old), (2, old), (2, new), (3, new), (4, -742)] {
    scratch
      .run(
        r#"INSERT INTO "web_room_leaves" ("user_id", "chat_id", "left_at") VALUES ($1, $2, 1)"#,
        vec![user.into(), room.into()],
      )
      .await;
  }

  room_moved(&app, old, new, json!([])).await;
  assert_eq!(leaves_in(&scratch, [old, new]).await, ["1/-741", "2/-741", "3/-741"]);

  room_moved(&app, old, new, json!([])).await;
  assert_eq!(leaves_in(&scratch, [old, new]).await, ["1/-741", "2/-741", "3/-741"]);
  assert_eq!(leaves_in(&scratch, [-742, -742]).await, ["4/-742"]);
}

#[tokio::test]
async fn a_room_an_account_pinned_keeps_its_place_under_its_new_number() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let (old, new) = (-750, -751);

  for (user, rooms) in [
    ("both", "[-751,3,-750]"),
    ("neither", "[3,4]"),
    ("old", "[3,-750,4]"),
    ("unread", "-750"),
  ] {
    scratch
      .run(
        r#"INSERT INTO "web_pinned_rooms" ("user_name", "rooms", "updated_at") VALUES ($1, $2, 1)"#,
        vec![user.into(), rooms.into()],
      )
      .await;
  }

  for _ in 0..2 {
    room_moved(&app, old, new, json!([])).await;

    let pins: Vec<String> = bmo_web_server::all(
      scratch.db(),
      r#"SELECT concat("user_name", '/', "rooms") AS "pins" FROM "web_pinned_rooms" ORDER BY "user_name""#,
      vec![],
    )
    .await
    .unwrap()
    .iter()
    .map(|row| row.try_get("", "pins").unwrap())
    .collect();

    assert_eq!(pins, ["both/[-751,3]", "neither/[3,4]", "old/[3,-751,4]", "unread/-750"]);
  }
}

#[tokio::test]
async fn a_room_move_naming_one_room_or_one_message_twice_is_refused_and_a_long_one_is_taken() {
  ready();
  let scratch = moved().await;
  let app = app(&scratch).await;
  let (old, new) = (-730, -731);
  let twice = json!([{ "from": 1, "to": 2 }, { "from": 1, "to": 3 }]);

  for body in [
    json!({ "fromRoomId": old, "toRoomId": old, "messages": [] }),
    json!({ "fromRoomId": old, "toRoomId": new, "messages": twice }),
  ] {
    let (status, said) = ask(&app, Method::POST, "/room-moves", Some(body)).await;

    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(said["code"], "bad-request", "{said}");
  }

  // Some three megabytes, past what a route takes by default.
  let first = 1_000_000_000_000_000_i64;
  let long: Vec<Value> = (first..first + 60_000)
    .map(|number| json!({ "from": number, "to": number + 1 }))
    .collect();

  read_up_to(&scratch, &[("a", old, Some(first + 59_999), 5)]).await;

  assert_eq!(room_moved(&app, old, new, long.into()).await, 1);
  assert_eq!(marks_in(&scratch, [old, new]).await, ["a/-731/1000000000060000"]);
}

#[tokio::test]
async fn a_keyed_client_presents_its_key_first_and_the_token_once_where_the_key_is_refused() {
  ready();
  let heard = std::sync::Arc::<std::sync::Mutex<Vec<String>>>::default();
  let seen = heard.clone();
  let app = Router::new().fallback(move |headers: axum::http::HeaderMap| {
    let seen = seen.clone();

    async move {
      let bearer = headers.get("authorization").and_then(|value| value.to_str().ok()).unwrap_or_default();
      let bearer = bearer.to_owned();

      seen.lock().unwrap().push(bearer.clone());

      if bearer == "Bearer a key the unit does not know" {
        return (StatusCode::FORBIDDEN, axum::Json(json!({})));
      }

      (StatusCode::OK, axum::Json(json!({ "leaders": [42] })))
    }
  });
  let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
  let address = format!("http://{}", listener.local_addr().unwrap());

  tokio::spawn(async move { axum::serve(listener, app).await });

  let client =
    |key: Option<&str>| ReceiverClient::new(&address, "the token").unwrap().keyed(key.map(str::to_owned));

  assert_eq!(client(Some("the key")).leaders_of(ROOM).await.unwrap(), vec![42]);
  assert_eq!(client(Some("a key the unit does not know")).leaders_of(ROOM).await.unwrap(), vec![42]);
  assert_eq!(client(None).leaders_of(ROOM).await.unwrap(), vec![42]);
  assert_eq!(
    heard.lock().unwrap().as_slice(),
    [
      "Bearer the key",
      "Bearer a key the unit does not know",
      "Bearer the token",
      "Bearer the token"
    ]
  );
}

#[test]
fn the_service_s_own_key_is_read_from_the_identity_folder_and_an_empty_one_is_none() {
  let root = tempfile::tempdir().unwrap();

  assert_eq!(bmo_web_server::keyed::own_key(root.path()), None);
  std::fs::create_dir_all(root.path().join("env/identity")).unwrap();
  std::fs::write(root.path().join("env/identity/web.token"), " \n").unwrap();
  assert_eq!(bmo_web_server::keyed::own_key(root.path()), None);
  std::fs::write(root.path().join("env/identity/web.token"), "the key\n").unwrap();
  assert_eq!(bmo_web_server::keyed::own_key(root.path()).as_deref(), Some("the key"));
}

#[tokio::test]
async fn the_mail_client_presents_its_key_first_and_the_token_once_where_the_key_is_refused() {
  ready();
  let heard = std::sync::Arc::<std::sync::Mutex<Vec<String>>>::default();
  let seen = heard.clone();
  let app = Router::new().fallback(move |uri: axum::http::Uri, headers: axum::http::HeaderMap| {
    let seen = seen.clone();

    async move {
      let bearer = headers.get("authorization").and_then(|value| value.to_str().ok()).unwrap_or_default();

      seen.lock().unwrap().push(format!("{} {bearer}", uri.path()));

      if bearer == "Bearer a key the unit does not know" {
        return (StatusCode::UNAUTHORIZED, axum::Json(json!({})));
      }

      (StatusCode::OK, axum::Json(json!({ "items": [] })))
    }
  });
  let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
  let address = format!("http://{}", listener.local_addr().unwrap());

  tokio::spawn(async move { axum::serve(listener, app).await });

  let client = |key: &str| MailClient::new(&address, "the token").unwrap().keyed(Some(key.to_owned()));
  let mail = Outgoing {
    server: "1".to_owned(),
    from: "a@example.com".to_owned(),
    from_name: "A".to_owned(),
    secret: None,
    to: "b@example.com".to_owned(),
    subject: "A subject".to_owned(),
    text: "text".to_owned(),
    html: "<p>text</p>".to_owned(),
    kind: "test".to_owned(),
  };

  client("the key").send(&mail).await.unwrap();
  client("a key the unit does not know").send(&mail).await.unwrap();
  assert!(client("a key the unit does not know").servers().await.unwrap().is_empty());
  assert_eq!(
    heard.lock().unwrap().as_slice(),
    [
      "/system-mails Bearer the key",
      "/system-mails Bearer a key the unit does not know",
      "/system-mails Bearer the token",
      "/outgoing-servers Bearer a key the unit does not know",
      "/outgoing-servers Bearer the token"
    ]
  );
}
