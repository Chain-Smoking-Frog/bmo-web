//! A supply policy's word on `personal` folded into the personal-account rule (docs/accounts.md, 「The
//! personal-account rule」). A policy no longer opens, closes or keeps open personal supply; one stored from before
//! that still leaves `personal` out of its allow list has that narrowing written on `supply.accounts` at the
//! equivalent link, so nothing it closed opens, and is then stored in the policy's one form: `personal` allowed,
//! placed in the order and kept open nowhere. Run as the service stands, after the kinds are declared; a policy
//! already in that form starts nothing, so a second run writes nothing.

use sea_orm::{ConnectionTrait, TransactionTrait};
use serde_json::{Value, json};

use super::{ACCOUNTS_KIND, OWN_ACCOUNTS, accounts_kind, own_kind, policy_kind};
use crate::chain::{self, Link, Subject, Who};
use crate::{Refusal, all, run};

const PERSONAL: &str = "personal";

/// Every stored supply policy out of its one form folded, in one transaction.
pub async fn fold_personal<C: ConnectionTrait + TransactionTrait>(db: &C) -> Result<(), Refusal> {
  let txn = db.begin().await?;
  let policy = policy_kind();
  let mut stored: Vec<(Link, Value)> = chain::entries(&txn, &policy.key, None)
    .await?
    .into_iter()
    .filter_map(|(link, entry)| entry.value.map(|value| (link, value)))
    .filter(|(_, value)| !names(value, "allowed", PERSONAL) || names(value, "bound", PERSONAL))
    .collect();

  if stored.is_empty() {
    return Ok(());
  }

  // The platform first, then the units and the people, so a run reads the same however the rows came back.
  stored.sort_by_key(|(link, _)| match link {
    Link::Platform => (0, 0),
    Link::Unit(unit) => (1, *unit),
    Link::Person(user) => (2, *user),
  });

  // Every narrowing is judged on the policies as they were stored, before any of them is rewritten.
  for (link, value) in &stored {
    if names(value, "allowed", PERSONAL) {
      continue;
    }

    match *link {
      Link::Platform if names(value, "overridable", PERSONAL) => switched_off_for_everyone(&txn).await?,
      Link::Platform => narrowed_at(&txn, Link::Platform).await?,
      Link::Unit(unit) => {
        if read_and_unkept(&txn, Subject::Unit(unit), *link).await? {
          closed_for_unit(&txn, unit).await?;
        }
      }
      Link::Person(user) => {
        if read_and_unkept(&txn, Subject::Person(user), *link).await? {
          closed_for_person(&txn, user).await?;
        }
      }
    }
  }

  for (link, value) in &stored {
    run(
      &txn,
      r#"UPDATE "chain_links" SET "value" = $3::text::jsonb WHERE "kind" = $1 AND "link" = $2"#,
      vec![policy.key.clone().into(), link.to_string().into(), in_form(value).to_string().into()],
    )
    .await?;
  }

  txn.commit().await?;

  Ok(())
}

/// Whether a stored list of a policy names a key.
fn names(value: &Value, field: &str, key: &str) -> bool {
  value[field]
    .as_array()
    .is_some_and(|list| list.iter().any(|named| named.as_str() == Some(key)))
}

/// A keys value without `personal`.
fn without_personal(value: &Value) -> Value {
  Value::Array(
    value
      .as_array()
      .map(|keys| keys.iter().filter(|key| key.as_str() != Some(OWN_ACCOUNTS)).cloned().collect())
      .unwrap_or_default(),
  )
}

/// A stored policy in its one form: `personal` allowed, placed in the order — last before `stop` where it stood
/// nowhere — and kept open nowhere.
fn in_form(value: &Value) -> Value {
  let mut value = value.clone();
  let keys =
    |value: &Value, field: &str| -> Vec<Value> { value[field].as_array().cloned().unwrap_or_default() };

  if !names(&value, "allowed", PERSONAL) {
    let mut allowed = keys(&value, "allowed");

    allowed.push(json!(PERSONAL));
    value["allowed"] = Value::Array(allowed);
  }
  if !names(&value, "order", PERSONAL) {
    let mut order = keys(&value, "order");
    let at = order.iter().position(|key| key.as_str() == Some("stop")).unwrap_or(order.len());

    order.insert(at, json!(PERSONAL));
    value["order"] = Value::Array(order);
  }
  if names(&value, "bound", PERSONAL) {
    value["bound"] = Value::Array(
      keys(&value, "bound").into_iter().filter(|key| key.as_str() != Some(PERSONAL)).collect(),
    );
  }

  value
}

/// Whether a unit's or a per-user policy closed personal supply as the chain stood: its link read, no supply-policy
/// lock above cutting it, and no policy above keeping `personal` open.
async fn read_and_unkept<C: ConnectionTrait>(
  db: &C,
  subject: Subject,
  link: Link,
) -> Result<bool, Refusal> {
  let (_, resolved) = chain::resolve(db, &policy_kind(), subject).await?;
  let Some(at) = resolved.layers.iter().position(|layer| layer.link == link) else {
    return Ok(false);
  };

  Ok(
    !resolved.layers[..at]
      .iter()
      .any(|layer| names(&layer.value, "allowed", PERSONAL) && names(&layer.value, "bound", PERSONAL)),
  )
}

/// `personal` taken out of a link's own word of the rule and of every rule it holds, since a rule outranks the
/// link's value for whomever it names. A link saying nothing says every choice.
async fn narrowed_at<C: ConnectionTrait>(db: &C, link: Link) -> Result<(), Refusal> {
  let kind = accounts_kind();
  let entry = chain::entries(db, ACCOUNTS_KIND, Some(&[link]))
    .await?
    .remove(&link)
    .unwrap_or_default();
  let value = without_personal(&entry.value.unwrap_or_else(|| json!(kind.choices)));

  chain::put_value(db, &kind, link, Some(&value), None).await?;
  if !entry.rules.is_empty() {
    let rules: Vec<(Who, Value)> =
      entry.rules.iter().map(|(who, value)| (*who, without_personal(value))).collect();

    chain::put_rules(db, &kind, link, &rules, None).await?;
  }

  Ok(())
}

/// A rule written at a link, replacing the one naming the same subject, the link's other rules kept.
async fn ruled<C: ConnectionTrait>(db: &C, link: Link, who: Who, value: Value) -> Result<(), Refusal> {
  let kind = accounts_kind();
  let mut rules = chain::entries(db, ACCOUNTS_KIND, Some(&[link]))
    .await?
    .remove(&link)
    .unwrap_or_default()
    .rules;

  rules.retain(|(named, _)| *named != who);
  rules.push((who, value));
  chain::put_rules(db, &kind, link, &rules, None).await
}

/// What a link of the rule says to a subject, every choice where it says nothing.
async fn said_to<C: ConnectionTrait>(db: &C, subject: Subject, link: Link) -> Result<Value, Refusal> {
  let kind = accounts_kind();
  let (_, resolved) = chain::resolve(db, &kind, subject).await?;

  Ok(
    resolved
      .layers
      .into_iter()
      .find(|layer| layer.link == link)
      .map_or_else(|| json!(kind.choices), |layer| layer.value),
  )
}

/// A unit's policy that left `personal` out, as the rule at the unit's own link. Where a lock of the rule above
/// the unit leaves its link unread, the narrowing stands at the locking link instead, as a rule naming the unit;
/// since a rule there naming a person, a group or a nearer unit outranks it, a rule naming a unit under it or a
/// person under it loses `personal` too, and each member under it of a group a rule there names takes a rule of
/// their own, what the link says to them less `personal`, a group reaching people outside the unit.
async fn closed_for_unit<C: ConnectionTrait>(db: &C, unit: i32) -> Result<(), Refusal> {
  let Some(lock) = chain::locked_over(db, ACCOUNTS_KIND, Link::Unit(unit)).await? else {
    return narrowed_at(db, Link::Unit(unit)).await;
  };
  let said = said_to(db, Subject::Unit(unit), lock).await?;

  ruled(db, lock, Who::Unit(unit), without_personal(&said)).await?;

  let rules = chain::entries(db, ACCOUNTS_KIND, Some(&[lock]))
    .await?
    .remove(&lock)
    .unwrap_or_default()
    .rules;
  let mut named = Vec::new();

  for (who, value) in &rules {
    let under = match *who {
      Who::Unit(below) => below != unit && chain::units_down_to(db, below).await?.contains(&unit),
      Who::Person(user) => {
        named.push(user);
        under_unit(db, user, unit).await?
      }
      Who::Group(_) => false,
    };

    if under {
      ruled(db, lock, *who, without_personal(value)).await?;
    }
  }

  let groups: Vec<i64> = rules
    .iter()
    .filter_map(|(who, _)| match who {
      Who::Group(group) => Some(*group),
      _ => None,
    })
    .collect();

  for user in members_of(db, &groups).await? {
    if !named.contains(&user) && under_unit(db, user, unit).await? {
      let said = said_to(db, Subject::Person(user), lock).await?;

      ruled(db, lock, Who::Person(user), without_personal(&said)).await?;
    }
  }

  Ok(())
}

/// Whether a person's home unit is the unit or one under it.
async fn under_unit<C: ConnectionTrait>(db: &C, user: i32, unit: i32) -> Result<bool, Refusal> {
  Ok(chain::units_down_to(db, chain::home_of(db, user).await?).await?.contains(&unit))
}

/// Every member of the groups, once each.
async fn members_of<C: ConnectionTrait>(db: &C, groups: &[i64]) -> Result<Vec<i32>, Refusal> {
  let mut members = Vec::new();

  for group in groups {
    let rows = all(
      db,
      r#"SELECT "user_id"::integer AS "user" FROM "chain_group_members" WHERE "group_id" = $1 ORDER BY 1"#,
      vec![(*group).into()],
    )
    .await?;

    for row in &rows {
      let user: i32 = row.try_get("", "user")?;

      if !members.contains(&user) {
        members.push(user);
      }
    }
  }

  Ok(members)
}

/// A per-user policy that left `personal` out. The rule holds no person's link, so the narrowing stands as a rule
/// naming the person at the platform's link: what the platform says to them now, less `personal`. The links below
/// still narrow it, and its reason stays the administrator's, as the per-user policy's was.
async fn closed_for_person<C: ConnectionTrait>(db: &C, user: i32) -> Result<(), Refusal> {
  let said = said_to(db, Subject::Person(user), Link::Platform).await?;

  ruled(db, Link::Platform, Who::Person(user), without_personal(&said)).await
}

/// A platform policy that had `personal` off and left it to each person: everyone's own setting switches it off,
/// unless they had switched it on, so it stands as it stood for everyone now on the platform.
async fn switched_off_for_everyone<C: ConnectionTrait>(db: &C) -> Result<(), Refusal> {
  let own = own_kind();

  for row in all(db, r#"SELECT "id"::integer AS "id" FROM "users" ORDER BY "id""#, vec![]).await? {
    let user: i32 = row.try_get("", "id")?;
    let mut value = chain::value_at(db, &own.key, Link::Person(user))
      .await?
      .unwrap_or_else(|| json!({ "order": [], "off": [], "on": [] }));

    if names(&value, "on", PERSONAL) || names(&value, "off", PERSONAL) {
      continue;
    }

    let mut off = value["off"].as_array().cloned().unwrap_or_default();

    off.push(json!(PERSONAL));
    value["off"] = Value::Array(off);
    chain::put_value(db, &own, Link::Person(user), Some(&value), None).await?;
  }

  Ok(())
}
