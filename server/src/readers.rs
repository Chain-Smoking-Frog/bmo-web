//! Who a call is made for, as the console and the units acting for a person name them in `Owner-Key`: the
//! user, the company their home unit belongs to, and whether sumida holds them the platform administrator
//! (docs/accounts.md, 「The platform administrators」). A read bound by a company reads it: a reader reaches
//! their own company and, in another, the companies and units that made them a head, the administrator alike.

use axum::http::HeaderMap;
use bmo_web_client::OWNER_KEY;
use sea_orm::ConnectionTrait;
use sumida::api::authz::Authz;

use crate::admission::OwnCall;
use crate::units::{HEAD_GRANT, HEADS, UNIT, company_of, unit_in};
use crate::users::user_subject;
use crate::{Refusal, one};

/// The user a call is made for, its company and whether they are the platform administrator.
pub struct Reader {
  pub user: i32,
  pub company: Option<i32>,
  pub administrator: bool,
}

impl Reader {
  /// The reader `user` names, refused where it names no user of this deployment.
  pub async fn of<C: ConnectionTrait>(db: &C, user: i32) -> Result<Self, Refusal> {
    let unit: i32 = one(
      db,
      r#"SELECT "organization_id" FROM "users" WHERE "id" = $1::bigint"#,
      vec![user.into()],
    )
    .await?
    .ok_or_else(|| Refusal::forbidden("the call names no user of this deployment"))?
    .try_get("", "organization_id")?;

    Ok(Reader {
      user,
      company: company_of(db, unit).await?,
      administrator: Authz::is_superuser(&user_subject(db, user).await?, db).await?,
    })
  }

  /// The company the reader's unit stands in, refused where it stands in none.
  pub fn own_company(&self) -> Result<i32, Refusal> {
    self.company.ok_or_else(|| Refusal::forbidden("the reader's unit stands in no company"))
  }

  /// Whether the reader reaches `unit`, standing in `company`: anyone their own company, and a unit of another
  /// where that company made them a head of it, by sumida's `manage`; being the administrator reaches no other.
  pub async fn reaches<C: ConnectionTrait>(
    &self,
    db: &C,
    unit: i32,
    company: i32,
  ) -> Result<bool, Refusal> {
    Ok(self.company == Some(company) || self.manages(db, unit).await?)
  }

  /// Whether the reader reaches a whole company, standing in `company`: their own, or one whose own unit they
  /// are granted head of.
  pub async fn reaches_company<C: ConnectionTrait>(&self, db: &C, company: i32) -> Result<bool, Refusal> {
    self.reaches(db, company, company).await
  }

  /// The unit a path names, where the reader reaches it; answered as if nothing stood there otherwise. Answers the
  /// unit and its company.
  pub async fn reached<C: ConnectionTrait>(&self, db: &C, unit: &str) -> Result<(i32, i32), Refusal> {
    let unit = unit_in(unit)?;
    let absent = || Refusal::absent(format!("no unit {unit}"));
    let company = company_of(db, unit).await?.ok_or_else(absent)?;

    if !self.reaches(db, unit, company).await? {
      return Err(absent());
    }

    Ok((unit, company))
  }

  /// Whether the reader heads `unit`: by sumida's `manage` on it, and the administrator every unit of their own
  /// company, never one of another by the standing alone.
  pub async fn heads<C: ConnectionTrait>(&self, db: &C, unit: i32) -> Result<bool, Refusal> {
    if self.administrator && self.company.is_some() && company_of(db, unit).await? == self.company {
      return Ok(true);
    }

    self.manages(db, unit).await
  }

  /// Whether sumida grants the reader `manage` on `unit`: a head grant on it or on a unit above it.
  async fn manages<C: ConnectionTrait>(&self, db: &C, unit: i32) -> Result<bool, Refusal> {
    let subject = user_subject(db, self.user).await?;

    Ok(Authz::check(UNIT, unit, HEADS, &subject, db).await?)
  }
}

/// The companies whose own unit is granted head of by `subject` — a placeholder naming a user as sumida keeps
/// a subject — answered as their ids. Being the administrator grants nothing here; an appointment whose end has
/// passed grants nothing, as no head grant does once taken away.
pub fn headed_companies(subject: &str) -> String {
  format!(
    r#"SELECT c."id" FROM "organizations" c
       WHERE c."parent_id" IS NULL AND EXISTS (
         SELECT 1 FROM "relation_tuples" t
         WHERE t."resource_type" = '{UNIT}' AND t."resource_id" = c."id"::text
           AND t."relation" = '{HEAD_GRANT}'
           AND t."subject_type" = 'user' AND t."subject_id" = {subject} AND t."subject_relation" = ''
           AND (t."expires_at" IS NULL OR t."expires_at" > now()))"#
  )
}

/// The user `Owner-Key` names, where it names a whole number.
pub fn actor(headers: &HeaderMap) -> Option<i32> {
  headers
    .get(OWNER_KEY)
    .and_then(|value| value.to_str().ok())
    .and_then(|key| key.trim().parse::<i32>().ok())
}

/// The reader a call is made for, refused where it names no user of this deployment.
pub async fn reader<C: ConnectionTrait>(db: &C, headers: &HeaderMap) -> Result<Reader, Refusal> {
  let user = actor(headers)
    .ok_or_else(|| Refusal::forbidden("the call is made for a signed-in user, and it names none"))?;

  Reader::of(db, user).await
}

/// Whether the user `Owner-Key` names is a platform administrator, as sumida holds it (docs/accounts.md, 「The
/// platform administrators」); a call naming no user, or a user who does not stand, is none. No header the caller sets
/// grants the standing: `Owner-Role` is read by no route.
pub async fn administers<C: ConnectionTrait>(db: &C, headers: &HeaderMap) -> Result<bool, Refusal> {
  let Some(user) = actor(headers) else {
    return Ok(false);
  };

  match user_subject(db, user).await {
    Ok(subject) => Ok(Authz::is_superuser(&subject, db).await?),
    Err(refusal) if refusal.status == axum::http::StatusCode::NOT_FOUND => Ok(false),
    Err(refusal) => Err(refusal),
  }
}

/// The platform administrator a call is made for, by `administers`; anyone else is refused, saying `what` is the
/// administrator's.
pub async fn administrator<C: ConnectionTrait>(
  db: &C,
  headers: &HeaderMap,
  what: &str,
) -> Result<i32, Refusal> {
  match actor(headers) {
    Some(user) if administers(db, headers).await? => Ok(user),
    _ => Err(Refusal::forbidden(format!(
      "{what} is a platform administrator's: the call names no user sumida holds one"
    ))),
  }
}

/// Whether the call names no user in `Owner-Key`: the header is absent or empty.
pub fn names_no_person(headers: &HeaderMap) -> bool {
  headers.get(OWNER_KEY).is_none_or(|key| key.as_bytes().trim_ascii().is_empty())
}

/// Whether the call reads the whole account model: a unit's own call, which the admission marked (a call naming no
/// user, standing on the server's token alone or by a key that holds the account model), or a platform
/// administrator's.
pub async fn reads_model<C: ConnectionTrait>(
  db: &C,
  headers: &HeaderMap,
  own: OwnCall,
) -> Result<bool, Refusal> {
  Ok(own.0 || administers(db, headers).await?)
}
