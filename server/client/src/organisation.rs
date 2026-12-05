//! The bodies of a company's own words for its organisation and of what stands on its units beside heads and
//! members (`docs/accounts.md`, 「Roles and unit kinds」, 「Concurrent posts」, 「Acting」, 「The line of a unit」 and
//! 「A person's history」): the role and kind catalogues, a unit as it is read whole, a unit's line, a person's
//! posts and the changes of their place.

use schemars::JsonSchema;
use serde::{Deserialize, Deserializer, Serialize};

use crate::types::{Unit, UnitRef};

/// A field that tells absent from null: absent reads as none, null as some none, a value as some value.
pub fn absent_or_null<'de, D, T>(reader: D) -> Result<Option<Option<T>>, D::Error>
where
  D: Deserializer<'de>,
  T: Deserialize<'de>,
{
  Option::<T>::deserialize(reader).map(Some)
}

/// One role of a company's catalogue: its key, its name and its place, counted from 1 for the lowest.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RoleRef {
  pub key: String,
  pub name: String,
  pub place: i32,
}

/// One unit kind of a company's list: its key and its name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct KindRef {
  pub key: String,
  pub name: String,
}

/// One entry of a catalogue as it is written: its key and its name, its place being where the list stands it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct CatalogueEntry {
  pub key: String,
  pub name: String,
}

/// A company's roles, lowest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct CompanyRoles {
  pub roles: Vec<RoleRef>,
}

/// A company's roles written whole, lowest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct CompanyRolesAsk {
  pub roles: Vec<CatalogueEntry>,
}

/// A company's unit kinds, in its order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitKinds {
  pub kinds: Vec<KindRef>,
}

/// A company's unit kinds written whole, in its order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitKindsAsk {
  pub kinds: Vec<CatalogueEntry>,
}

/// A person of a unit's members carrying a role there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct MemberRole {
  pub user: String,
  pub role: RoleRef,
}

/// A person holding a post in a unit: the post's role and whether it carries the unit's head.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ConcurrentPost {
  pub user: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub role: Option<RoleRef>,
  pub head: bool,
}

/// An acting appointment running: who acts, until when, who named them and when.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Appointment {
  pub user: String,
  pub until: i64,
  pub by: Option<String>,
  pub at: i64,
}

/// An acting appointment asked: the person and the moment it ends.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AppointmentAsk {
  pub user: String,
  pub until: i64,
}

/// One organisation unit read whole: what `Unit` answers, and beside it the unit's kind, short name and the unit
/// it reports to, the members whose accounts have left, the roles its people carry, the people holding a post in it
/// and the appointment running.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct UnitView {
  #[serde(flatten)]
  pub unit: Unit,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub kind: Option<KindRef>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub short_name: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub reports_to: Option<UnitRef>,
  /// The members whose accounts have left.
  #[serde(default)]
  pub left: Vec<String>,
  pub roles: Vec<MemberRole>,
  pub concurrent: Vec<ConcurrentPost>,
  pub acting: Option<Appointment>,
}

/// How a step of a line was reached from the one before it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum LineVia {
  /// The unit the line is read for.
  Start,
  /// The unit the step before reports to.
  ReportsTo,
  /// The parent of the step before.
  Parent,
}

/// A head of a step of a line.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LineHead {
  pub user: String,
  pub name: String,
  /// Whether the grant is an acting appointment's.
  pub acting: bool,
  /// Whether they head it through a post.
  pub concurrent: bool,
}

/// A person holding a role at a step of a line.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LineHolder {
  pub user: String,
  pub name: String,
  /// Whether they hold it through a post.
  pub concurrent: bool,
}

/// One role at a step of a line and the people holding it there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LineRole {
  pub role: RoleRef,
  pub holders: Vec<LineHolder>,
}

/// One step of a unit's line.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct LineStep {
  pub unit: UnitRef,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub kind: Option<KindRef>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub short_name: Option<String>,
  pub via: LineVia,
  pub heads: Vec<LineHead>,
  pub roles: Vec<LineRole>,
}

/// A unit's line, the unit first and its company last.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitLine {
  pub steps: Vec<LineStep>,
}

/// A person whose home unit is a unit of a subtree: the role they carry there and whether their account has left.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SubtreeMember {
  pub user: String,
  /// The person's name, the login where none stands.
  pub name: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub role: Option<RoleRef>,
  pub left: bool,
}

/// A person holding a post in a unit of a subtree: the post's role and whether it carries the unit's head.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SubtreePost {
  pub user: String,
  /// The person's name, the login where none stands.
  pub name: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub role: Option<RoleRef>,
  pub head: bool,
}

/// One unit of a subtree and the people standing in it, each list in the order of their names.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SubtreeUnit {
  pub id: i64,
  pub name: String,
  /// The address of the unit's own picture, absent where it keeps none (`docs/accounts.md`, 「A unit's picture」).
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub picture: Option<String>,
  /// The unit it stands under, absent for a company.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub parent: Option<i64>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub kind: Option<KindRef>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub short_name: Option<String>,
  /// The heads granted it directly, an acting one marked.
  pub heads: Vec<LineHead>,
  /// The people whose home unit it is.
  pub members: Vec<SubtreeMember>,
  /// The people holding a post in it.
  pub concurrent: Vec<SubtreePost>,
}

/// A unit and every unit below it in tree order: the unit first, each unit followed by the units under it before
/// its next sibling, siblings by name and then by id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitSubtree {
  pub units: Vec<SubtreeUnit>,
}

/// A person standing for a role for a unit: where they hold it and whether through a post.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RoleHolder {
  pub user: String,
  pub name: String,
  pub unit: UnitRef,
  pub concurrent: bool,
}

/// Why the people standing for a role hold another one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum StandReason {
  /// Nobody on the line holds the role asked, so the holders of the next lower role found stand for it.
  NoHolder,
}

/// Who stands for one role for a unit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RoleStand {
  /// The role asked.
  pub role: RoleRef,
  pub holders: Vec<RoleHolder>,
  /// The role the holders hold; none where nobody stands.
  pub standing: Option<RoleRef>,
  /// Whether the holders hold a lower role than the one asked.
  pub acting: bool,
  pub reason: Option<StandReason>,
}

/// One post of a person: its unit and path, its role, whether it carries the unit's head, and when and by whom
/// it was given.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Post {
  pub unit: UnitRef,
  pub path: Vec<UnitRef>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub role: Option<RoleRef>,
  pub head: bool,
  pub since: i64,
  pub by: Option<String>,
}

/// A person's posts, in the order of their units' paths.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Posts {
  pub posts: Vec<Post>,
}

/// A post given: its role by key, null for none, and whether it carries the unit's head.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PostAsk {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub role: Option<String>,
  #[serde(default)]
  pub head: bool,
}

/// An appointment of a person's running: the unit they act for and until when.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ActingFor {
  pub unit: UnitRef,
  pub until: i64,
}

/// What one change of a person's place was.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum HistoryChange {
  Placed,
  Role,
  HeadGranted,
  HeadTaken,
  Acting,
  ActingEnded,
  PostGiven,
  PostChanged,
  PostTaken,
  Left,
  /// A password reset by the administrator or a head (docs/accounts.md, 「A password set again」).
  PasswordReset,
  /// A second factor reset by the administrator or a head.
  SecondFactorReset,
  /// An account disabled or enabled by the administrator.
  Disabled,
  Enabled,
}

/// A role as a change of a person's place kept it: its key and the name it had then.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RoleMark {
  pub key: String,
  pub name: String,
}

/// One change of a person's place.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
  pub at: i64,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub by: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub by_name: Option<String>,
  pub change: HistoryChange,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub unit: Option<UnitRef>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub from: Option<UnitRef>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub before: Option<RoleMark>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub after: Option<RoleMark>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub until: Option<i64>,
}

/// A person granted a unit's org memory write (`docs/accounts.md`, 「A unit's org memory」): their name, the login
/// where none stands, and the user who gave it where a person did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct MemoryWriter {
  pub user: String,
  pub name: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub by: Option<String>,
}

/// The people granted a unit's org memory write, by name then id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct MemoryWriters {
  pub writers: Vec<MemoryWriter>,
}

/// One unit whose org memory a login writes: its parent, absent for a company, its company, itself for a company,
/// and whether the login heads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct OrgMemoryUnit {
  pub id: i64,
  pub name: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub parent: Option<i64>,
  /// Its picture's address, as a unit reference carries it.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub picture: Option<String>,
  pub company: UnitRef,
  pub head: bool,
}

/// The units whose org memory a login writes, companies first and each unit after its parent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct OrgMemoryUnits {
  pub units: Vec<OrgMemoryUnit>,
}

/// One unit of a company as the reader sees it for tree editing (`docs/accounts.md`, 「Companies and organisation
/// units」): its parent, null for the company and for no unit else, whether its heads may edit under it, whether the
/// reader may open or close it, whether the reader may add under it or move a unit into it, and whether the reader may
/// rename, change, move or delete it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct UnitTreeRow {
  pub id: i64,
  pub name: String,
  pub parent: Option<i64>,
  /// Its picture's address, as a unit reference carries it.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub picture: Option<String>,
  pub open: bool,
  pub may_open: bool,
  pub may_edit_under: bool,
  pub may_edit: bool,
}

/// The units of a company the reader reaches as a head, the administrator every one, each after its parent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitTree {
  pub units: Vec<UnitTreeRow>,
}

/// Whether a unit is to be open to tree editing by its own heads.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct TreeEditAsk {
  pub open: bool,
}
