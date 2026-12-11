// The web console's server API (docs/openapi.json): the types openapi-typescript generates from the document,
// and openapi-fetch's typed calls over them, each route by its path.

import createClient, { type Client } from "openapi-fetch";

import type { components, paths } from "./schema.ts";

export type { components, operations, paths } from "./schema.ts";

type Schemas = components["schemas"];

export type Health = Schemas["Health"];
export type ModelState = Schemas["ModelState"];
export type MoveAsk = Schemas["MoveAsk"];
export type Moved = Schemas["Moved"];
export type SenderUser = Schemas["SenderUser"];
export type SendersAsk = Schemas["SendersAsk"];
export type SenderLink = Schemas["SenderLink"];
export type SenderLinks = Schemas["SenderLinks"];
export type UserView = Schemas["UserView"];
export type UserSummary = Schemas["UserSummary"];
export type UserList = Schemas["UserList"];
export type SectionRow = Schemas["SectionRow"];
export type Sections = Schemas["Sections"];
export type Person = Schemas["Person"];
export type People = Schemas["People"];
export type Member = Schemas["Member"];
export type Members = Schemas["Members"];
export type UserProfile = Schemas["UserProfile"];
export type ProfileAsk = Schemas["ProfileAsk"];
export type Senders = Schemas["Senders"];
export type Watching = Schemas["Watching"];
export type WatchingAsk = Schemas["WatchingAsk"];
export type MessageMove = Schemas["MessageMove"];
export type RoomMove = Schemas["RoomMove"];
export type RoomMovedRows = Schemas["RoomMovedRows"];
export type RoomMoved = Schemas["RoomMoved"];
export type CheckAnswer = Schemas["CheckAnswer"];
export type EntryAct = Schemas["EntryAct"];
export type UnitRef = Schemas["UnitRef"];
export type UserUnit = Schemas["UserUnit"];
export type Unit = Schemas["UnitView"];
export type RoleRef = Schemas["RoleRef"];
export type KindRef = Schemas["KindRef"];
export type CompanyRoles = Schemas["CompanyRoles"];
export type UnitKinds = Schemas["UnitKinds"];
export type UnitLine = Schemas["UnitLine"];
export type UnitSubtree = Schemas["UnitSubtree"];
export type SubtreeUnit = Schemas["SubtreeUnit"];
export type RoleStand = Schemas["RoleStand"];
export type Appointment = Schemas["Appointment"];
export type Post = Schemas["Post"];
export type Posts = Schemas["Posts"];
export type HistoryEntry = Schemas["HistoryEntry"];
export type PersonDetail = Schemas["PersonDetail"];
export type PersonMove = Schemas["PersonMove"];
export type PeopleMove = Schemas["PeopleMove"];
export type RosterCompanies = Schemas["RosterCompanies"];
export type RosterPerson = Schemas["RosterPerson"];
export type RosterPage = Schemas["RosterPage"];
export type RosterDetail = Schemas["RosterDetail"];
export type UnitRow = Schemas["UnitRow"];
export type UnitTreeRow = Schemas["UnitTreeRow"];
export type UnitTree = Schemas["UnitTree"];
export type TreeEditAsk = Schemas["TreeEditAsk"];
export type Units = Schemas["Units"];
export type Invite = Schemas["Invite"];
export type InviteUnit = Schemas["InviteUnit"];
export type MemoryWriter = Schemas["MemoryWriter"];
export type MemoryWriters = Schemas["MemoryWriters"];
export type OrgMemoryUnit = Schemas["OrgMemoryUnit"];
export type OrgMemoryUnits = Schemas["OrgMemoryUnits"];
export type InviteView = Schemas["InviteView"];
export type Accepted = Schemas["Accepted"];
export type Proof = Schemas["Proof"];
export type UserNode = Schemas["UserNode"];
export type NodeFold = Schemas["NodeFold"];
export type MachineKind = Schemas["MachineKind"];
export type NodeBinding = Schemas["NodeBinding"];
export type Rebound = Schemas["Rebound"];
export type NodeInstall = Schemas["NodeInstall"];
export type NodeInstallState = Schemas["NodeInstallState"];
export type NodeInstallsPending = Schemas["NodeInstallsPending"];
export type DesktopMachineState = Schemas["DesktopMachineState"];
export type DesktopMachinesPending = Schemas["DesktopMachinesPending"];
export type MachineRevoked = Schemas["MachineRevoked"];
export type PairingMade = Schemas["PairingMade"];
export type PairingCredential = Schemas["PairingCredential"];
export type PairingAsk = Schemas["PairingAsk"];
export type PairingApproved = Schemas["PairingApproved"];
export type ShareAnswer = Schemas["ShareAnswer"];
export type ShareAskState = Schemas["ShareAskState"];
export type ShareAskRow = Schemas["ShareAskRow"];
export type ShareHolder = Schemas["ShareHolder"];
export type PhoneMade = Schemas["PhoneMade"];
export type PhoneHolder = Schemas["PhoneHolder"];
export type Rendered = Schemas["Rendered"];
export type Secret = Schemas["Secret"];
export type Secrets = Schemas["Secrets"];
export type SecretAsk = Schemas["SecretAsk"];
export type Session = Schemas["Session"];
export type WireError = Schemas["WireError"];
export type SessionError = Schemas["SessionError"];
export type SystemMail = Schemas["SystemMail"];
export type SystemMailAsk = Schemas["SystemMailAsk"];
export type MailServer = Schemas["MailServer"];
export type SignInAsk = Schemas["SignInAsk"];
export type SignedIn = Schemas["SignedIn"];
export type SecondFactorAsk = Schemas["SecondFactorAsk"];
export type ResetMade = Schemas["ResetMade"];
export type ResetLink = Schemas["ResetLink"];
export type AccountSecurity = Schemas["AccountSecurity"];
export type Enrolment = Schemas["Enrolment"];
export type RecoveryCodes = Schemas["RecoveryCodes"];
export type Devices = Schemas["Devices"];
export type Device = Schemas["Device"];
export type SignInTries = Schemas["SignInTries"];
export type SignInTry = Schemas["SignInTry"];
export type TryOutcome = Schemas["TryOutcome"];
export type EmailVerified = Schemas["EmailVerified"];
export type AccountRemoval = Schemas["AccountRemoval"];
export type UnitRemoval = Schemas["UnitRemoval"];
export type RemovalPerson = Schemas["RemovalPerson"];
export type RemovalAsk = Schemas["RemovalAsk"];
export type Removed = Schemas["Removed"];
export type RemovalRecord = Schemas["RemovalRecord"];
export type Removals = Schemas["Removals"];

export type AccountServiceClient = Client<paths>;

/**
 * The account service at `baseUrl`, sending `token` as its bearer token where one is given. Each call is a
 * route of the OpenAPI document, typed by it: `client.GET("/users/{user}", { params: { path: { user } } })`.
 * A client given no token sends no `Authorization` header, which is what sumida's own session routes need:
 * one sent there is read as a token and refused before the session cookie. A client given a language asks in it,
 * as `Accept-Language`, so the words the service answers with are said in it. A client given a caller key sends it as
 * `Caller-Key`, the key of the unit the call is made under, which the service judges the call by.
 */
export function accountServiceClient(
  baseUrl: string,
  token: string,
  fetcher?: typeof globalThis.fetch,
  language?: string,
  callerKey?: string | null
): AccountServiceClient {
  const headers = {
    ...(token === "" ? {} : { Authorization: `Bearer ${token}` }),
    ...(callerKey === undefined || callerKey === null ? {} : { "Caller-Key": callerKey }),
    ...(language === undefined ? {} : { "Accept-Language": language })
  };

  return createClient<paths>({
    baseUrl,
    ...(Object.keys(headers).length === 0 ? {} : { headers }),
    ...(fetcher === undefined ? {} : { fetch: fetcher })
  });
}
