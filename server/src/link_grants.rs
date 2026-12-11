//! The relation a bearer link holds (docs/accounts.md, 「Relations」): an invitation's link and a password reset or
//! email verification link are each judged as `link:<sha256 of the token>`, and the service writes the tuple when it
//! makes the link: `(link:<hash>, viewer, web/invite:<id>)`, `web/reset:<id>` or `web/verify:<id>`, ending when the link
//! does. A tuple is taken away when the link is used, renewed, replaced or dropped. A link made before tuples stood has
//! none, and the row it was kept as still admits it, as it did; at its start the service writes the tuples of the links
//! that stand.

use std::collections::BTreeSet;

use sea_orm::ConnectionTrait;
use sumida::api::authz::Authz;
use sumida::api::authz::write::{TupleFilter, TupleWrite};

use crate::relations::{Asked, OBJECT, Object, Subject, holds, key_of, refused_write};
use crate::security::hashed;
use crate::{Refusal, all, now_ms};

/// What a tuple written here records as its giver.
const GIVER: &str = "links";
/// The relation a link holds on what it opens.
const RELATION: &str = "viewer";
/// How many hex digits of its token's hash name an invitation, which keeps no number of its own.
const NAME_DIGITS: usize = 16;

/// The object an invitation's link opens.
pub fn invite_object(token: &str) -> String {
  format!("web/invite:{}", &hashed(token)[..NAME_DIGITS])
}

/// The object a reset (`reset`) or an email verification (`verify`) link opens, by the number its row stands as.
pub fn account_object(kind: &str, id: i64) -> String {
  format!("web/{kind}:{id}")
}

fn expiry(milliseconds: i64) -> Result<chrono::DateTime<chrono::Utc>, Refusal> {
  chrono::DateTime::from_timestamp_millis(milliseconds)
    .ok_or_else(|| Refusal::bad(format!("{milliseconds} is no moment")))
}

/// An invitation's link made able to open it until `expires_at`.
pub async fn grant_invite<C: ConnectionTrait>(db: &C, token: &str, expires_at: i64) -> Result<(), Refusal> {
  grant(db, &invite_object(token), &hashed(token), expires_at).await
}

/// An invitation's link no longer able to open it.
pub async fn revoke_invite<C: ConnectionTrait>(db: &C, token: &str) -> Result<(), Refusal> {
  revoke(db, &invite_object(token), &hashed(token)).await
}

/// The link `hash` made able to open `object` until `expires_at`, in epoch milliseconds.
pub async fn grant<C: ConnectionTrait>(
  db: &C,
  object: &str,
  hash: &str,
  expires_at: i64,
) -> Result<(), Refusal> {
  let write = TupleWrite::new(OBJECT, object, RELATION, key_of(&Subject::Link(hash.to_owned())))
    .expiring(expiry(expires_at)?);

  Authz::write_unchecked(write, GIVER, db).await.map_err(refused_write)
}

/// The link `hash` no longer able to open `object`.
pub async fn revoke<C: ConnectionTrait>(db: &C, object: &str, hash: &str) -> Result<(), Refusal> {
  Authz::revoke_unchecked(
    TupleFilter::object(OBJECT, object)
      .relations(&[RELATION])
      .subject(key_of(&Subject::Link(hash.to_owned()))),
    db,
  )
  .await?;

  Ok(())
}

/// Whether the link `hash` holds its relation on `object` now.
pub async fn opens<C: ConnectionTrait>(db: &C, object: &str, hash: &str) -> Result<bool, Refusal> {
  holds(
    db,
    &Asked {
      subject: Subject::Link(hash.to_owned()),
      relation: RELATION,
      object: Object::Kept(object.to_owned()),
    },
  )
  .await
}

/// The tuples of the links that stand and have none, written once as the service starts: the invitations not past their
/// time, and the reset and verification links unused and not past theirs. Answers how many were written.
pub async fn backfill<C: ConnectionTrait>(db: &C) -> Result<usize, Refusal> {
  let now = now_ms();
  let mut links = BTreeSet::new();

  for row in all(
    db,
    r#"SELECT "token", "expires_at" FROM "user_invites" WHERE "expires_at" > $1"#,
    vec![now.into()],
  )
  .await?
  {
    let token: String = row.try_get("", "token")?;

    links.insert((invite_object(&token), hashed(&token), row.try_get::<i64>("", "expires_at")?));
  }

  for row in all(
    db,
    r#"SELECT "kind", "id", "token_hash", "expires_at" FROM "account_links"
       WHERE "used_at" IS NULL AND "expires_at" > $1"#,
    vec![now.into()],
  )
  .await?
  {
    let kind: String = row.try_get("", "kind")?;

    links.insert((
      account_object(&kind, row.try_get("", "id")?),
      row.try_get("", "token_hash")?,
      row.try_get::<i64>("", "expires_at")?,
    ));
  }

  let mut written = 0;

  for (object, hash, expires_at) in links {
    if !opens(db, &object, &hash).await? {
      grant(db, &object, &hash, expires_at).await?;
      written += 1;
    }
  }

  Ok(written)
}
