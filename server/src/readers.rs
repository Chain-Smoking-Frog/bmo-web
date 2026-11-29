//! Who a call is made for, as the console and the units acting for a person name them in `Owner-Key`: the
//! user, the company their home unit belongs to, and whether sumida holds them the platform administrator
//! (docs/accounts.md, 「The platform administrators」). The organisation's reads bound by a company read it: a
//! reader reaches their own company and, in another, the units it made them a head of, the administrator alike.

use axum::http::HeaderMap;
use bmo_web_client::OWNER_KEY;
use sea_orm::ConnectionTrait;
use sumida::api::authz::Authz;

use crate::units::{HEADS, UNIT, company_of, unit_in};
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
