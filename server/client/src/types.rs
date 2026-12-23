//! Every body and member the account service's routes carry (`docs/boundary.md`, 「What the server serves」).

use std::collections::BTreeMap;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::organisation::{ActingFor, HistoryEntry, KindRef, Post, RoleRef, absent_or_null};

/// Whether the service is up, its version, and whether the account model is in force.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Health {
  pub ok: bool,
  pub version: String,
  pub in_force: bool,
}

/// Where the account model stands, and why it is not in force where it is not.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ModelState {
  pub in_force: bool,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub why: Option<String>,
}

/// One relation between a subject and an object (docs/accounts.md, 「Relations」): the subject `user:<id>`,
/// `unit:<id>`, `system:root`, `service:<namespace>`, `link:<sha256 in lowercase hex>`, an object's own name
/// `<service>/<kind>:<id>`, and in a declaration `user:*` or `public:anyone`; the relation `owner`, `editor`,
/// `viewer`, `member`, `admin` or `act_for`; and the object `<service>/<kind>:<id>`, `<service>/<kind>:*` for every
/// object of a kind in a declaration, or `platform:root` for the platform administrator's standing. `expiresAt`, in
/// epoch milliseconds, ends a tuple written; a tuple past it holds nothing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Relation {
  pub subject: String,
  pub relation: String,
  pub object: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub expires_at: Option<i64>,
}

/// A relation asked of the service a unit calls as, by the key that unit presented (docs/accounts.md, 「Relations」):
/// the caller `key` names stands as `service:<namespace>`, alone or, where `for` names a person `user:<id>`, acting
/// for them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct CallerCheck {
  pub key: String,
  pub relation: String,
  pub object: String,
  #[serde(rename = "for", default, skip_serializing_if = "Option::is_none")]
  pub acting_for: Option<String>,
}

/// Which service a key names and whether it holds the relation asked: `caller` is the namespace, null for a key the
/// service does not know.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct CallerAnswer {
  pub caller: Option<String>,
  pub holds: bool,
}

/// One relation a service declares it needs, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DesignedRelation {
  pub subject: String,
  pub relation: String,
  pub object: String,
  pub why: String,
}

/// The whole list of relations a service declares, which replaces what it declared before.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DesignedRelations {
  pub relations: Vec<DesignedRelation>,
}

/// Where a request on another's object stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum RequestState {
  /// Nothing opens what is asked, so it gives nothing.
  Closed,
  /// An administrator has yet to allow it.
  Waiting,
  /// The right is given.
  Given,
  /// An administrator took it back.
  Refused,
}

/// What became of a line asked on another service's object.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RequestStatus {
  /// Whether some service opens what is asked.
  pub open: bool,
  pub state: RequestState,
  /// Whether it takes an administrator's leave.
  pub approval: bool,
  /// When the service first asked it, in epoch milliseconds.
  pub first_at: i64,
  /// Whether it came after the service's first requests.
  pub added: bool,
  /// Whether a line of the object's owner gives it anyway.
  pub named: bool,
}

/// One declared line as it is listed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ListedRelation {
  pub subject: String,
  pub relation: String,
  pub object: String,
  pub why: String,
  /// Whether it is the right to act in a person's name.
  pub acts_for_people: bool,
  /// Where the line is a request.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub request: Option<RequestStatus>,
}

/// An administrator's decision on a request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RequestDecision {
  pub service: String,
  pub relation: String,
  pub object: String,
  pub allowed: bool,
}

/// What one service declared.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DesignedService {
  pub service: String,
  pub relations: Vec<ListedRelation>,
}

/// What every service declared, services in name order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DesignedList {
  pub services: Vec<DesignedService>,
}

/// A slot a service fills.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Fill {
  /// The slot's name, `<owner>/<name>`.
  pub slot: String,
  /// What the slot's user is told besides, read by the slot's own contract.
  #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
  pub settings: serde_json::Map<String, serde_json::Value>,
}

/// What a person holds on a section until an administrator says otherwise.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum SectionDefault {
  Read,
  None,
}

/// The console section that opens a service's screen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Section {
  pub id: String,
  pub default: SectionDefault,
  /// Whether a call that changes something asks to write the section.
  #[serde(default)]
  pub writes: bool,
  /// The paths that do not ask the section.
  #[serde(default, skip_serializing_if = "Vec::is_empty")]
  pub open: Vec<String>,
}

/// What an attachment says beside its address, name and links; every part may be left out.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Extends {
  /// The slots the service fills.
  #[serde(default, skip_serializing_if = "Vec::is_empty")]
  pub fills: Vec<Fill>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub section: Option<Section>,
  /// The path called as an account or a unit is deleted for good.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub removal: Option<String>,
  /// The fixed sentences the service shows people, by key and then language.
  #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
  pub words: BTreeMap<String, BTreeMap<String, String>>,
}

/// One kind a service lets others link to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AttachedKind {
  pub kind: String,
  /// The kind's name by language.
  pub name: BTreeMap<String, String>,
  pub icon: String,
  /// Whether it asks for a tab of its own.
  #[serde(default)]
  pub tab: bool,
}

/// What a service states it offers, whole.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AttachmentWrite {
  /// Where the service answers.
  pub address: String,
  /// The service's name by language.
  pub name: BTreeMap<String, String>,
  pub icon: String,
  #[serde(default)]
  pub links: Vec<AttachedKind>,
  #[serde(flatten)]
  pub extends: Extends,
}

/// One attached service, under the namespace of its key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Attachment {
  pub service: String,
  pub address: String,
  pub name: BTreeMap<String, String>,
  pub icon: String,
  pub links: Vec<AttachedKind>,
  #[serde(flatten)]
  pub extends: Extends,
}

/// Every attached service, in name order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AttachmentList {
  pub attachments: Vec<Attachment>,
}

/// What a person may do with what an owner holds, each level including the ones before it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum OwnerAccess {
  Read,
  Edit,
  Manage,
  Owner,
}

/// One person of an owner record.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct OwnerPerson {
  pub account: i32,
  pub access: OwnerAccess,
}

/// An owner record as its unit states it, whole.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct OwnerWrite {
  pub name: String,
  /// The owner's chat room id.
  pub room: Option<String>,
  pub archived: bool,
  pub people: Vec<OwnerPerson>,
}

/// One owner record as a follower reads it, without its people.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct OwnerRecord {
  pub owner: String,
  pub name: String,
  pub room: Option<String>,
  pub archived: bool,
  pub deleted: bool,
  pub revision: i64,
}

/// One owner record beside the access of the account asked about.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct OwnerRead {
  pub owner: String,
  pub name: String,
  pub room: Option<String>,
  pub archived: bool,
  pub deleted: bool,
  pub access: Option<OwnerAccess>,
  pub revision: i64,
}

/// The records changed after a revision, in revision order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct OwnerList {
  pub owners: Vec<OwnerRecord>,
}

/// Whether a relation holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RelationAnswer {
  pub allowed: bool,
}

/// Several relations asked at once.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RelationChecks {
  pub checks: Vec<Relation>,
}

/// Who holds one relation on an object, asked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RelationSubjectsAsk {
  pub relation: String,
  pub object: String,
}

/// The subjects holding a relation on an object, each as it is written: users first, then units, services,
/// objects, links, `user:*`, `public:anyone` and `system:root`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RelationSubjects {
  pub subjects: Vec<String>,
}

/// The objects of one kind a subject holds a relation on, asked: the subject `user:<id>`, `unit:<id>` or
/// `system:root`, the relation, and the kind `<service>/<kind>` whose objects are listed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RelationObjectsAsk {
  pub subject: String,
  pub relation: String,
  pub kind: String,
}

/// The objects of one kind a subject holds a relation on, exactly those the check answers yes for: `every` where it
/// holds the relation on every object of the kind, a platform administrator's standing for administering, editing and
/// viewing, and otherwise `objects`, each object's full name, by name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RelationObjects {
  pub every: bool,
  pub objects: Vec<String>,
}

/// Whether each relation asked holds, in the order they were asked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RelationAnswers {
  pub allowed: Vec<bool>,
}

/// What the data move is handed: nothing, any field a caller sends being passed over.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct MoveAsk {}

/// What the data move answered.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Moved {
  pub done: bool,
  pub written: bool,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub administrator: Option<String>,
}

/// The user a sender is linked to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SenderUser {
  pub user: String,
}

/// The senders a caller asks after, each by its number.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SendersAsk {
  pub senders: Vec<i64>,
}

/// The users a caller asks after, each by their id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UsersAsk {
  pub users: Vec<i32>,
}

/// One user and the sender ids linked to them, empty where they hold none.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UserSenders {
  pub user: String,
  pub senders: Vec<i64>,
}

/// The users asked after and the senders linked to each, in the order asked and each once; a user no table holds is
/// absent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UsersSenders {
  pub users: Vec<UserSenders>,
}

/// One sender linked to a user, and whether that user may sign in to the console.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SenderLink {
  pub sender: i64,
  pub user: String,
  pub signs_in: bool,
}

/// The senders asked after that are linked to a user, in the order they were asked; a sender linked to none is
/// absent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SenderLinks {
  pub links: Vec<SenderLink>,
}

/// A user as the console reads them: their login as `name`, and the person's name people read them by as
/// `fullName`, empty where none stands (docs/accounts.md, 「Users and senders」).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UserView {
  pub user: String,
  pub name: String,
  #[serde(rename = "fullName", default)]
  pub full_name: String,
  pub administrator: bool,
  pub senders: Vec<i64>,
}

/// One user as the users list names them: their id, their login, the person's name (empty where none stands)
/// and whether they are the platform administrator.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UserSummary {
  pub user: String,
  pub name: String,
  #[serde(rename = "fullName", default)]
  pub full_name: String,
  pub administrator: bool,
}

/// Every user, for the administrator's screen that sets one person's sections.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UserList {
  pub users: Vec<UserSummary>,
}

/// One console section's permission for a user: whether they may read it and whether they may write it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SectionRow {
  pub section: String,
  pub read: bool,
  pub write: bool,
}

/// One person of the reader's organisation in the console's directory (docs/accounts.md, 「The people
/// directory」). The contact fields stand only for the platform administrator and for the person themselves.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Person {
  pub user: String,
  pub name: String,
  pub organization: String,
  /// The title as one line: composed from the rank and the role where either is set, the job title kept
  /// otherwise.
  pub job_title: String,
  /// The rank kept, empty where none is.
  #[serde(default)]
  pub rank: String,
  /// The role carried in the home unit.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub role: Option<RoleRef>,
  /// The duty kept, empty where none is.
  #[serde(default)]
  pub duty: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub landline: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub mobile: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub email: Option<String>,
}

/// One post of a person as the directory answers it: the unit by its reference and the post's role.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PersonPost {
  pub unit: UnitRef,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub role: Option<RoleRef>,
}

/// One person of the directory looked up: what a search row answers, their posts and their profile message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PersonDetail {
  #[serde(flatten)]
  pub person: Person,
  pub posts: Vec<PersonPost>,
  /// The line they say of themselves, empty where none is kept.
  pub message: String,
}

/// The people a search found, in the organisation's own order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct People {
  pub people: Vec<Person>,
}

/// One member of the reader's company as a picker finds and shows them (docs/accounts.md, 「The people
/// directory」): the account key, the name and the name of the unit the person stands in, which tells two people of
/// one name apart.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Member {
  pub user: String,
  pub name: String,
  pub organization: String,
}

/// Every member of the reader's company who has not left, in the directory's order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Members {
  pub members: Vec<Member>,
}

/// The companies the reader looks through in the people roster (docs/accounts.md, 「The people roster」), in
/// name order; empty for a reader who looks through none.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RosterCompanies {
  pub companies: Vec<UnitRef>,
}

/// Where an account stands in the people roster: in use, made by an invitation and not yet enabled, or
/// marked left.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum RosterState {
  Active,
  Pending,
  Left,
}

/// One person as a page of the people roster answers them (docs/accounts.md, 「The people roster」).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RosterPerson {
  pub user: String,
  pub login: String,
  /// The person's name, the login where none stands.
  pub name: String,
  pub company: UnitRef,
  pub unit: UnitRef,
  /// Whether they are granted head of the unit they stand in.
  pub head: bool,
  /// Whether that grant is an acting appointment's.
  #[serde(default)]
  pub acting: bool,
  /// Whether they are the platform administrator.
  pub administrator: bool,
  pub state: RosterState,
  /// The machine the account is bound to, by its name; none where it is bound to none.
  pub machine: Option<String>,
  /// When the account was made.
  pub made_at: i64,
  /// When the user last signed in; none where they never have since the service kept it.
  pub last_sign_in_at: Option<i64>,
  /// The title as one line, empty where nothing is kept.
  pub job_title: String,
  #[serde(default)]
  pub rank: String,
  /// The role carried in the home unit.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub role: Option<RoleRef>,
  #[serde(default)]
  pub duty: String,
  /// The unit of the post through which they count in a page narrowed by unit or kind, where their home unit
  /// does not match it.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub post: Option<UnitRef>,
  /// The email, for the administrator alone.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub email: Option<String>,
}

/// One page of the people roster: its people, how many people match the whole ask, and the place to ask the
/// next page from in `after`, none where nothing stands past it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RosterPage {
  pub people: Vec<RosterPerson>,
  pub total: i64,
  pub next: Option<String>,
}

/// When a person in the roster left, and who marked it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RosterLeft {
  pub at: i64,
  /// The user who marked it.
  pub by: String,
  /// That user's name, the login where none stands.
  pub by_name: String,
}

/// The machine a person in the roster is bound to: its name and when it was last proven.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RosterMachine {
  pub name: String,
  pub proven_at: Option<i64>,
}

/// One person of the people roster opened (docs/accounts.md, 「The people roster」): what a page answers
/// of them, with their landline and mobile for the administrator alone, their unit's path from the company
/// down, the units they are granted head of directly, their departure and their machine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RosterDetail {
  #[serde(flatten)]
  pub person: RosterPerson,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub landline: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub mobile: Option<String>,
  pub path: Vec<UnitRef>,
  pub head_of: Vec<UnitRef>,
  /// The appointments of theirs running.
  pub acting_for: Vec<ActingFor>,
  pub posts: Vec<Post>,
  /// Every change of their place kept, the newest first.
  pub history: Vec<HistoryEntry>,
  pub left: Option<RosterLeft>,
  pub machine_standing: Option<RosterMachine>,
}

/// What a page of the people roster is asked for; every field absent asks for everyone, the first page
/// and 50 people.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RosterAsk {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub q: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub company: Option<i64>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub unit: Option<i64>,
  /// A kind's key.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub kind: Option<String>,
  /// `head` or `member`.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub role: Option<String>,
  /// `active`, `pending` or `left`.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub state: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub after: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub limit: Option<i64>,
}

/// A user's sections, in the console's navigation order; every write is also a read.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Sections {
  pub sections: Vec<SectionRow>,
}

/// A user's person's name, job title, rank, duty, contact details and profile message, which the account's holder
/// or an administrator keeps (docs/accounts.md, 「Users and senders」). Every field is a string, empty where the account
/// keeps none.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct UserProfile {
  pub full_name: String,
  /// The job title kept, as free text.
  pub job_title: String,
  #[serde(default)]
  pub rank: String,
  #[serde(default)]
  pub duty: String,
  pub landline: String,
  pub mobile: String,
  pub email: String,
  /// The line the person says of themselves.
  #[serde(default)]
  pub message: String,
}

/// A user's profile written: the name, the job title and the contact details whole, and the rank, the duty and the
/// profile message where named, each left as it stands where absent.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProfileAsk {
  pub full_name: String,
  pub job_title: String,
  pub landline: String,
  pub mobile: String,
  pub email: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub rank: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub duty: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub message: Option<String>,
}

/// A company's default for its people's BMOs (docs/accounts.md, 「A person's BMO profile」): its name, the names
/// that call it; it lends no picture. A name absent and no call names are none set.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct CompanyAgent {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub name: Option<String>,
  pub call_names: Vec<String>,
}

/// A company's default name and call names, replaced whole; an empty name is none.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct CompanyAgentAsk {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub name: Option<String>,
  #[serde(default)]
  pub call_names: Vec<String>,
}

/// A person's own name and call names for their BMO, replaced whole; an empty name is none. Its persona is the
/// supervisor's own, set on the agency.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct OwnAgentAsk {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub name: Option<String>,
  #[serde(default)]
  pub call_names: Vec<String>,
}

/// Where a part of a person's BMO profile came from: their own, their company's default, or the deployment's.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum AgentSource {
  Own,
  Company,
  Deployment,
}

/// The name standing for a person's BMO and where it came from; absent where the deployment's stands, for the
/// console's language pack to say.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AgentName {
  pub from: AgentSource,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub name: Option<String>,
}

/// The names that call a person's BMO and where they came from; none where the deployment's stand.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct AgentCallNames {
  pub from: AgentSource,
  pub call_names: Vec<String>,
}

/// Where the picture standing for a person's BMO came from; its bytes are `GET /users/{user}/agent/picture`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AgentPicture {
  pub from: AgentSource,
}

/// A person's own parts as kept, whether or not they may use them; `picture` says whether one is kept.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct OwnAgent {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub name: Option<String>,
  pub call_names: Vec<String>,
  pub picture: bool,
}

/// The BMO profile standing for a person (docs/accounts.md, 「A person's BMO profile」): whether they may
/// personalise it, their company, each part with where it came from, and their own parts as kept.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct AgentProfile {
  pub personalize: bool,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub company: Option<UnitRef>,
  pub name: AgentName,
  pub call_names: AgentCallNames,
  pub picture: AgentPicture,
  pub own: OwnAgent,
}

/// The permission to personalise one's BMO as set on a unit or a person: allowed, denied, or following the unit
/// above, which is no setting.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum AgentSetting {
  Allow,
  Deny,
  Inherit,
}

/// A setting of the permission to personalise one's BMO.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AgentPermissionAsk {
  pub setting: AgentSetting,
}

/// One unit under a unit's permissions: where it stands, its own setting and what it resolves to for a person
/// standing in it with none of their own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AgentPermissionUnit {
  pub id: i64,
  pub name: String,
  /// The unit it stands under, absent for a company.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub parent: Option<i64>,
  /// Its picture's address, as a unit reference carries it.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub picture: Option<String>,
  pub setting: AgentSetting,
  pub allowed: bool,
}

/// One person under a unit's permissions: the unit they stand in, their own setting and what it resolves to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AgentPermissionPerson {
  pub user: String,
  /// The person's name, the login where none stands.
  pub name: String,
  pub unit: i64,
  pub setting: AgentSetting,
  pub allowed: bool,
}

/// The permission to personalise one's BMO across a unit: the unit and every unit below it, each after its
/// parent, and every person standing in one of them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AgentPermissions {
  pub units: Vec<AgentPermissionUnit>,
  pub people: Vec<AgentPermissionPerson>,
}

/// The rooms the console has open, as the receiver reads them, and when the console last said so.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Watching {
  pub rooms: Vec<i64>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub at: Option<i64>,
}

/// The rooms a console reports open.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct WatchingAsk {
  pub rooms: Vec<i64>,
}

/// A message whose number changed with its room's: the number it had and the one it has.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct MessageMove {
  pub from: i64,
  pub to: i64,
}

/// A room given another number, with every message whose number changed with it; a message not listed keeps its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RoomMove {
  pub from_room_id: i64,
  pub to_room_id: i64,
  pub messages: Vec<MessageMove>,
}

/// How many rows of the old room are the new one's or gave way to its own, by what they are.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RoomMovedRows {
  pub room_reads: u64,
}

/// What a room's move changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RoomMoved {
  pub moved: RoomMovedRows,
}

/// A secret the store holds, by its name: its size and when it last changed, never its value.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Secret {
  pub name: String,
  pub bytes: i64,
  pub changed_at: i64,
  /// The kind its file reads as, by the kind's key, where the store's list reads one; absent elsewhere.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub kind: Option<String>,
}

/// Every secret the store holds, in the order of their names.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Secrets {
  pub secrets: Vec<Secret>,
}

/// How a secret's `value` carries its bytes: as its own UTF-8 text, or as base64 under the standard alphabet,
/// so a file that is not text reaches the store unchanged.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum SecretEncoding {
  #[default]
  Text,
  Base64,
}

/// A value written under a name, replacing the one the name holds only where `replace` says so; `encoding` says
/// how the value carries its bytes, text where it is absent. With `fields` the value's `field=value` lines are laid
/// over the lines the name holds, each replacing the line of its field and every other line standing.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SecretAsk {
  pub value: String,
  #[serde(default)]
  pub replace: bool,
  #[serde(default)]
  pub encoding: SecretEncoding,
  #[serde(default)]
  pub fields: bool,
}

// The value never reaches a log line through a debug print.
impl std::fmt::Debug for SecretAsk {
  fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
    formatter
      .debug_struct("SecretAsk")
      .field("value", &format_args!("({} bytes)", self.value.len()))
      .field("replace", &self.replace)
      .field("encoding", &self.encoding)
      .field("fields", &self.fields)
      .finish()
  }
}

/// How a secret kind's field is typed: one line, several lines, or a file.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum SecretInput {
  Line,
  Lines,
  File,
}

/// One field of a secret kind: the key its line is written under in the file, the label a person reads,
/// whether its value is masked as it is typed, how it is typed, and whether it is required.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SecretField {
  pub key: String,
  pub label: String,
  pub masked: bool,
  pub input: SecretInput,
  pub required: bool,
}

/// A shape the console's secret form asks a value in, never a value (docs/accounts.md, 「Secret kinds」).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SecretKind {
  pub key: String,
  pub name: String,
  pub description: String,
  pub fields: Vec<SecretField>,
}

/// Every secret kind, in the order they were added.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SecretKinds {
  pub kinds: Vec<SecretKind>,
}

/// The senders linked to a user.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Senders {
  pub senders: Vec<i64>,
}

/// A password change.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PasswordAsk {
  pub current: String,
  pub next: String,
}

/// A new name for a user.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct NameAsk {
  pub name: String,
}

/// Whether a user heads a unit, asked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitCheckAsk {
  pub unit: i64,
  pub user: String,
}

/// What an entry check asks about: letting a person into a room or taking one out of it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum EntryAct {
  /// Letting the user in, which every member of the room may do.
  LetIn,
  /// Taking the user out, which the room's leaders, the heads of their units and the heads of a unit leading the room
  /// alone may do, and the administrator where no account and no unit leads it; the act asked about where none is
  /// named.
  #[default]
  TakeOut,
}

/// Whether one user may let another into a room, or take them out of it, asked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct EntryCheckAsk {
  pub room: i64,
  /// The user acting.
  pub actor: String,
  /// The user let in or taken out.
  pub user: String,
  /// The act asked about; taking out where absent.
  #[serde(default)]
  pub act: EntryAct,
}

/// One organisation unit as another names it: its number, its name and, where the reference is read with the
/// unit's path or children and the unit keeps one, its picture's address.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitRef {
  pub id: i64,
  pub name: String,
  /// The path of `GET /units/{unit}/picture` with `v`, the moment the picture was set.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub picture: Option<String>,
}

impl UnitRef {
  /// A unit named by its number and name alone, with no picture.
  pub fn named(id: i64, name: impl Into<String>) -> Self {
    Self {
      id,
      name: name.into(),
      picture: None,
    }
  }
}

/// A person's registered picture as the list names it: whose it is and the moment it was set (docs/accounts.md,
/// 「A person's picture」).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct UserPicture {
  pub user: i64,
  pub set_at: i64,
}

/// Every person who keeps a registered picture, by their user id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UserPictures {
  pub items: Vec<UserPicture>,
}

/// The companies whose picture, once lent their people's BMOs, is still kept for the console to tell from one set on a
/// BMO itself (docs/accounts.md, 「A person's BMO profile」).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LentPictures {
  pub companies: Vec<i64>,
}

/// A picture this service keeps, as it hands it back: its bytes and their type.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeptPicture {
  pub bytes: Vec<u8>,
  pub kind: String,
}

/// The unit a user stands in, its company, and the units from the company down to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UserUnit {
  pub user: String,
  pub unit: UnitRef,
  pub company: UnitRef,
  pub path: Vec<UnitRef>,
}

/// One organisation unit: where it stands, what stands directly under it, who heads it and who stands in it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Unit {
  pub id: i64,
  pub name: String,
  /// Its picture's address, as a unit reference carries it.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub picture: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub parent: Option<i64>,
  pub company: UnitRef,
  pub path: Vec<UnitRef>,
  pub children: Vec<UnitRef>,
  pub heads: Vec<String>,
  pub members: Vec<String>,
}

/// One unit of the whole tree, as the administrator reads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitRow {
  pub id: i64,
  pub name: String,
  /// Its picture's address, as a unit reference carries it.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub picture: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub parent: Option<i64>,
  pub heads: Vec<String>,
  pub members: Vec<String>,
  /// The members whose accounts have left.
  #[serde(default)]
  pub left: Vec<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub kind: Option<KindRef>,
  #[serde(rename = "shortName", default, skip_serializing_if = "Option::is_none")]
  pub short_name: Option<String>,
  /// The unit it reports to, by its number.
  #[serde(rename = "reportsTo", default, skip_serializing_if = "Option::is_none")]
  pub reports_to: Option<i64>,
  /// The users holding a post in it.
  #[serde(default)]
  pub concurrent: Vec<String>,
  /// The users among `heads` whose grant is an acting appointment's.
  #[serde(default)]
  pub acting: Vec<String>,
}

/// Every unit, companies first and each unit after its parent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Units {
  pub units: Vec<UnitRow>,
}

/// A unit to make: a company where it names no parent; its kind by key, its short name and the unit it reports
/// to where named.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct NewUnit {
  pub name: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub parent: Option<i64>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub kind: Option<String>,
  #[serde(rename = "shortName", default, skip_serializing_if = "Option::is_none")]
  pub short_name: Option<String>,
  #[serde(rename = "reportsTo", default, skip_serializing_if = "Option::is_none")]
  pub reports_to: Option<i64>,
}

/// A unit renamed or moved under another parent of its company, its kind, short name and the unit it reports to
/// set: each of the last three left as it stands where absent and taken away where null.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitChange {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub name: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub parent: Option<i64>,
  #[serde(default, deserialize_with = "absent_or_null", skip_serializing_if = "Option::is_none")]
  pub kind: Option<Option<String>>,
  #[serde(
    rename = "shortName",
    default,
    deserialize_with = "absent_or_null",
    skip_serializing_if = "Option::is_none"
  )]
  pub short_name: Option<Option<String>>,
  #[serde(
    rename = "reportsTo",
    default,
    deserialize_with = "absent_or_null",
    skip_serializing_if = "Option::is_none"
  )]
  pub reports_to: Option<Option<i64>>,
}

/// The unit a user is placed in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct UnitPlacement {
  pub unit: i64,
}

/// One person of a move into a unit: the unit they stood in when the move was shown, and whether they head the
/// unit they go to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PersonMove {
  pub user: String,
  pub from: i64,
  pub head: bool,
  /// The role carried in the unit, by key: null for none, and where absent kept by a person who stays and none
  /// for one who comes.
  #[serde(default, deserialize_with = "absent_or_null", skip_serializing_if = "Option::is_none")]
  pub role: Option<Option<String>>,
}

/// Several people moved into one unit in one act.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PeopleMove {
  pub people: Vec<PersonMove>,
}

/// An invitation to make.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct InviteAsk {
  pub unit: i64,
  #[serde(default)]
  pub head: bool,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub hours: Option<i64>,
  /// The person's name the account is made with, where the maker gives one.
  #[serde(rename = "fullName", default, skip_serializing_if = "Option::is_none")]
  pub full_name: Option<String>,
}

/// One invitation, as the one who made it reads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Invite {
  pub token: String,
  pub unit: UnitRef,
  pub company: UnitRef,
  pub head: bool,
  /// The person's name the invitation was made for, empty where none was given.
  #[serde(default)]
  pub full_name: String,
  pub expires_at: i64,
  /// Whether it is still to be accepted, or accepted by an account that waits for its machine.
  #[serde(default)]
  pub state: InviteState,
}

/// Where an invitation a login reads stands: still to be accepted, or accepted by an account that waits for its
/// machine, whose link opens on that account's connection.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum InviteState {
  #[default]
  Open,
  Waiting,
}

/// The invitations a login reads: the open ones and those whose account waits for its machine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Invites {
  pub invites: Vec<Invite>,
}

/// One unit a login may invite into: its parent, absent for a company, and its company, itself for a company.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct InviteUnit {
  pub id: i64,
  pub name: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub parent: Option<i64>,
  /// Its picture's address, as a unit reference carries it.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub picture: Option<String>,
  pub company: UnitRef,
}

/// The units a login may invite into, companies first and each unit after its parent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct InviteUnits {
  pub units: Vec<InviteUnit>,
}

/// An invitation as its link shows it, to a person with no account.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct InviteView {
  pub unit: UnitRef,
  pub company: UnitRef,
  pub head: bool,
  /// The person's name the invitation was made for, empty where none was given.
  #[serde(default)]
  pub full_name: String,
  pub expires_at: i64,
  pub state: String,
}

/// The login and the password an invitation is accepted with, and the person's name, the invitation's where
/// it is absent or empty.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AcceptAsk {
  pub name: String,
  pub password: String,
  #[serde(rename = "fullName", default, skip_serializing_if = "Option::is_none")]
  pub full_name: Option<String>,
}

/// The one-line installs of a machine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Installs {
  pub linux: String,
  pub windows: String,
}

/// An accepted invitation: the account made, its machine and how to install it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Accepted {
  pub user: String,
  pub agent: String,
  pub credential: String,
  pub hub_url: String,
  pub install: Installs,
}

/// Whether an invited account's machine is attached and the account enabled.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Proof {
  pub active: bool,
  /// The account, where it is active.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub user: Option<String>,
}

/// How the agent the hub holds for a machine is connected: the desktop app's built-in agent, or one installed apart.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub enum MachineKind {
  Desktop,
  Installed,
}

/// The machine an account is bound to, under the name the hub knows it by, and whether it is attached. Which nodes
/// the account stands on, co-owned or its own, and its default node are agency's records, not this one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct UserNode {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub agent: Option<String>,
  pub attached: bool,
  /// How the agent the hub holds is connected, while it holds one.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub kind: Option<MachineKind>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub proven_at: Option<i64>,
  /// When the account was connected to the machine, none where it was not recorded.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub bound_at: Option<i64>,
  /// Whether the account has left.
  #[serde(default)]
  pub left: bool,
  /// Whether the account is enabled with its machine proven.
  #[serde(default)]
  pub active: bool,
}

/// The machine the administrator binds an account to.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct NodeBinding {
  /// A machine of this name; where none is named, a fresh name made for the account.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub agent: Option<String>,
}

/// One row of an account's machines as `user_nodes` held it before agency's records alone held which nodes an
/// account stands on, kept to be folded into those records once: the machine under its hub name, whether it was the
/// binding, its marks, and the outcome of its fold once folded.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct NodeFold {
  pub id: i64,
  pub user: String,
  pub agent: String,
  pub bound: bool,
  pub co_owned: bool,
  pub default: bool,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub bound_at: Option<i64>,
}

/// The kept rows not folded yet, oldest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct NodeFolds {
  pub items: Vec<NodeFold>,
}

/// A kept row's fold recorded: what came of it, in a word the console chose, and a line saying why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct NodeFolded {
  pub outcome: String,
}

/// A machine name revoked at the hub: the name, and whether the hub sent a leave to a machine attached under it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MachineRevoked {
  pub agent: String,
  pub left: bool,
}

/// An account bound to another machine: the machine, how to install it, and whether the hub holds it already.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Rebound {
  pub agent: String,
  pub credential: String,
  pub hub_url: String,
  pub install: Installs,
  pub attached: bool,
}

/// A desktop pairing asked: the id the app keeps, the code the console approves it by, when it closes, and how long
/// the app waits between reads.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct PairingMade {
  pub pairing: String,
  pub code: String,
  pub expires_at: i64,
  pub poll_after_seconds: u32,
}

/// An approved desktop pairing as the app reads it, once: the account that approved it, by its user id, the machine,
/// its credential and the hub it attaches to. The app keeps the credential by the account, so the PC attaches as the
/// node of whichever account is signed in on it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct PairingCredential {
  pub user: String,
  pub node: String,
  pub credential: String,
  pub hub_url: String,
}

/// A desktop pairing asked by an app that names the PC it runs on: the PC's machine fingerprint, which tells the
/// account's PCs apart, and the PC's computer name, the name its node is shown by. An app that names neither is
/// paired to the account's bound machine.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct PairingAsk {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub machine: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub computer: Option<String>,
}

/// A desktop pairing approved: the machine it was bound to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PairingApproved {
  pub machine: String,
}

/// An invited account's ask to share a machine another agent holds: the machine's name, and the account the asking
/// browser is signed in to, where it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ShareAsk {
  pub machine: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub owner: Option<String>,
}

/// A share asked or bound: the machine, `bound` or `asked`, and the accounts whose binding was declared co-owned as
/// it was bound, empty while it waits.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ShareAnswer {
  pub machine: String,
  pub state: String,
  pub holders: Vec<String>,
}

/// An invited account's ask as the invitation reads it back: the machine, when it was asked, and whether it is
/// `asked`, `approved` or `refused`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ShareAskState {
  pub machine: String,
  pub asked_at: i64,
  pub state: String,
}

/// An account bound to a machine, as a share's decider reads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ShareHolder {
  pub user: String,
  pub login: String,
  /// The person's name, empty where none is kept.
  pub full_name: String,
}

/// An ask waiting for a decision: the asking account, where it was invited, the machine and who is on it already.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ShareAskRow {
  pub user: String,
  pub login: String,
  /// The person's name, empty where none is kept.
  pub full_name: String,
  pub unit: UnitRef,
  pub company: UnitRef,
  pub machine: String,
  pub holders: Vec<ShareHolder>,
  pub asked_at: i64,
}

/// The asks the reader may decide, oldest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ShareAsks {
  pub asks: Vec<ShareAskRow>,
}

/// What a check answered.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct CheckAnswer {
  pub allowed: bool,
  pub grant: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub user: Option<String>,
}

/// A phone's new key, handed out once, and the hash it is kept by.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PhoneMade {
  pub key: String,
  pub hash: String,
}

/// The user a phone's key is made for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PhoneAsk {
  pub user: String,
}

/// A token issued before the model, carried onto a key of the same text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PhoneAdoptAsk {
  pub token: String,
  pub user: String,
}

/// The hash a token was kept by.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PhoneAdopted {
  pub hash: String,
}

/// A key asked after.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PhoneWhoAsk {
  pub key: String,
}

/// Whose a phone's key is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PhoneHolder {
  pub user: String,
  pub name: String,
  pub hash: String,
}

/// A fixed line asked for, with the fields its code carries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "code", rename_all = "kebab-case")]
pub enum FixedLineAsk {
  /// A usage limit begins: the moment the rest is kept to, epoch seconds, which the line tells in the owner's time
  /// zone, or none for a rest kept to no known moment.
  RestBegins {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    until: Option<i64>,
  },
  ProviderDown,
  Compacting,
  CompactFailed,
  RunBroken {
    agent: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cause: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    record: Option<String>,
  },
  ChatDenied,
  GoingDownForUpdate {
    items: Vec<i64>,
  },
  GoingDown,
  SupervisorEngineError {
    kind: EngineError,
  },
  SupervisorCut {
    agent: String,
    reason: String,
  },
  Draw(DrawLine),
  /// A round's draft ran past its bound and goes on: said once in the round.
  StillWorking,
  /// People came into a room of a chat service (bmo-chat's `docs/contract.md`, 「Lines」): `by` is given only where
  /// someone other than those who came brought them in.
  PeopleJoined {
    people: Vec<LinePerson>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    by: Option<LinePerson>,
  },
  /// A person went out of a room of a chat service: `by` is given only where someone other than the person took
  /// them out.
  PersonLeft {
    person: LinePerson,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    by: Option<LinePerson>,
  },
  /// A person's run found no supply source left: `why`, the reason as the agency names it; the `until` it carries
  /// is not read.
  SupplyClosed {
    why: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    until: Option<i64>,
  },
}

/// A person as a chat service's line names them: their number in the room's sender numbering, which the line
/// carries and the sentence does not read, and the name the service shows for them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct LinePerson {
  pub sender_id: i64,
  pub name: String,
}

/// How a supervisor's engine ended its answer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum EngineError {
  Busy,
  Refused,
  TooLong,
  Failed,
}

/// Everything a draw's room line carries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DrawLine {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub label: Option<String>,
  pub asked: DrawAsked,
  pub result: DrawResult,
  pub number: i64,
  pub seed: String,
  pub method: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub answered: Option<String>,
  pub next: String,
}

/// What a draw asked, by its shape.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "shape", rename_all = "kebab-case")]
pub enum DrawAsked {
  Dice {
    count: i64,
    sides: i64,
    modifier: i64,
  },
  Range {
    min: i64,
    max: i64,
  },
  Pick {
    items: i64,
    take: i64,
  },
  Shuffle {
    items: i64,
  },
}

/// What a draw came to, by its shape.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "shape", rename_all = "kebab-case")]
pub enum DrawResult {
  Dice { faces: Vec<i64>, total: i64 },
  Range { value: i64 },
  Pick { picked: Vec<String> },
  Shuffle { order: Vec<String> },
}

/// A fixed line asked for, with the language to say it in and the fields its code carries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RenderAsk {
  /// The pack's language, `ko`.
  pub language: String,
  #[serde(flatten)]
  pub line: FixedLineAsk,
}

/// The sentence a fixed line renders as.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Rendered {
  pub text: String,
}

/// A sign-in's name and password.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct LoginAsk {
  pub username: String,
  pub password: String,
  /// Omitted, the session lasts as long as the browser keeps it; true gives it the longer window.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub remember_me: Option<bool>,
}

/// A named account part: an organization or a role.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Named {
  pub id: i64,
  pub name: String,
}

/// The account behind a session, as sumida answers it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Session {
  pub id: i64,
  pub username: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub full_name: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub email: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub phone: Option<String>,
  pub is_admin: bool,
  pub is_enabled: bool,
  pub is_banned: bool,
  pub organization: Named,
  pub role: Named,
  pub first_seen_at: String,
  pub last_seen_at: String,
  pub created_at: String,
  pub updated_at: String,
}

/// What a route that answers with nothing in particular sends: an empty object.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Empty {}

/// How a person uses a chat service (docs/accounts.md, 「A person's messenger accounts」): `own`, their own login on
/// it, or `node`, the account already signed in on one of their nodes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum MessengerMode {
  Own,
  Node,
}

/// A person's messenger account on one chat service: how they use it, the handle of their own login where the
/// service shows one, and, for an account read through a node, the node it connects from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MessengerAccount {
  pub mode: MessengerMode,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub handle: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub node: Option<String>,
}

/// A node a person reaches, which an account read through a node may connect from: the node service's name for it,
/// the label it is shown by, and whether it is their default.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MessengerNode {
  pub node: String,
  pub label: String,
  pub default: bool,
}

/// The app registration a chat service needs before a person's account reads on it, as the service declares it: where
/// it is made and the values it gives, which the person keeps in their secrets.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct MessengerRegistration {
  pub url: String,
  pub fields: Vec<String>,
}

/// What a person's own account signs in with on a chat service that signs it in itself, as the service declares it:
/// the name of the one secret in the person's own space that holds it and the fields asked of the person, each a
/// `field=value` line of that secret.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct MessengerSignIn {
  pub secret: String,
  pub fields: Vec<String>,
}

/// How a person's node is asked whether it holds what a chat service reads their account through there, as the
/// service declares it: a command for each shell a node takes one in, exiting 0 where it does, and what the person
/// installs where it does not.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ChatNodeProbe {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub powershell: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub linux: Option<String>,
  pub missing: String,
}

/// One chat service as a person reads it: whether their organisation lets them use it, the account they set, and the
/// app registration it needs where it declares one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Messenger {
  pub service: String,
  pub offered: bool,
  pub account: Option<MessengerAccount>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub registration: Option<MessengerRegistration>,
  #[serde(default, rename = "signIn", skip_serializing_if = "Option::is_none")]
  pub sign_in: Option<MessengerSignIn>,
  /// The ways the service reads a messenger account, `own` and `node`; none named offers both.
  #[serde(default, rename = "accountWays", skip_serializing_if = "Vec::is_empty")]
  pub account_ways: Vec<String>,
  /// The name the service is shown by in every language, where a unit declared it as a node service; none for a
  /// chat service the receiver lists, which the console names by its key.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub label: Option<String>,
  /// Whether the service reads rooms through the account, as a chat service does, so the rooms it reads may be
  /// kept; false for a node service, which reads no room, and answered only then.
  #[serde(default = "reads_rooms", rename = "readsRooms", skip_serializing_if = "Clone::clone")]
  pub reads_rooms: bool,
  /// The node, among those the person reaches, an account read through a node on this service connects from where
  /// it names none: a chat service's takes their default node, else the first they reach; a node service's their
  /// own machine alone, the one its unit reads on where they set nothing; none where their nodes could not be read
  /// or none stands to take.
  #[serde(default, rename = "startsOn", skip_serializing_if = "Option::is_none")]
  pub starts_on: Option<String>,
}

fn reads_rooms() -> bool {
  true
}

/// A service a unit reads on a person's own node, declared by that unit so a person chooses, among their nodes,
/// the one it reads on (docs/accounts.md, 「Node services」): its key, the name it is shown by, and how a node is
/// asked whether it holds what the service reads there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct NodeService {
  pub key: String,
  pub label: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub node_probe: Option<ChatNodeProbe>,
}

/// Every node service declared, by key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct NodeServices {
  pub items: Vec<NodeService>,
}

/// Every chat service the receiver lists, as a person reads them, and the nodes an account of theirs may connect from:
/// none where the records of those nodes cannot be read, which says nothing of whether an account's node is reached.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Messengers {
  pub items: Vec<Messenger>,
  #[serde(default)]
  pub nodes: Option<Vec<MessengerNode>>,
}

/// The account a person set on a chat service.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct MessengerSet {
  pub service: String,
  pub account: MessengerAccount,
}

/// A node install asked for an account: the console's public address its one-line installs fetch their script
/// under, and the name the machine is shown by once it is the account's node, one line of at most 48 UTF-16 units,
/// where the person chose one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct NodeInstallAsk {
  pub console: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub label: Option<String>,
}

/// A node install made for an account: the code its installs carry, the fresh machine name it attaches under, when
/// the code closes, and the one-line installs, which fetch the machine's script from the console by the code.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct NodeInstall {
  pub code: String,
  pub agent: String,
  pub closes_at: i64,
  pub install: Installs,
}

/// One node install as it stands: whose, its machine name, the name it was asked to carry, when its code closes,
/// when the hub first held its machine and when the console set the machine as the account's node.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct NodeInstallState {
  pub user: String,
  pub agent: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub label: Option<String>,
  pub closes_at: i64,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub attached_at: Option<i64>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub settled_at: Option<i64>,
}

/// A PC an account's desktop app was paired on: the account, the machine name the PC attaches under, the PC's
/// computer name where the app named one, and when the hub first held it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct DesktopMachineState {
  pub user: String,
  pub agent: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub computer: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub attached_at: Option<i64>,
}

/// The paired PCs not yet set as their account's node and shown by their computer name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DesktopMachinesPending {
  pub items: Vec<DesktopMachineState>,
}

/// The node installs still waiting on something: those whose code is open and whose machine has not attached, and
/// those whose machine attached and is not set as the account's node yet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct NodeInstallsPending {
  pub items: Vec<NodeInstallState>,
}
