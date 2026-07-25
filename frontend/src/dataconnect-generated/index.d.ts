import { ConnectorConfig, DataConnect, QueryRef, QueryPromise, ExecuteQueryOptions, MutationRef, MutationPromise, DataConnectSettings } from 'firebase/data-connect';

export const connectorConfig: ConnectorConfig;
export const dataConnectSettings: DataConnectSettings;

export type TimestampString = string;
export type UUIDString = string;
export type Int64String = string;
export type DateString = string;


export enum UserRole {
  MEMBER = "MEMBER",
  ADMIN = "ADMIN",
};



export interface CheckUsernameAvailabilityData {
  users: ({
    username?: string | null;
  })[];
}

export interface CheckUsernameAvailabilityVariables {
  username: string;
}

export interface ConditionLog_Key {
  id: UUIDString;
  __typename?: 'ConditionLog_Key';
}

export interface CreateMyProfileData {
  user_upsert: User_Key;
}

export interface CreateMyProfileVariables {
  expectedUid: string;
  displayName: string;
  username: string;
  email: string;
}

export interface Dispute_Key {
  id: UUIDString;
  __typename?: 'Dispute_Key';
}

export interface GetMyProfileData {
  user?: {
    id: string;
    email: string;
    displayName: string;
    username?: string | null;
    bio: string;
    location: string;
    profilePhotoPath?: string | null;
    trustRating?: number | null;
    onboardingCompleted: boolean;
    role: UserRole;
    createdAt: TimestampString;
    updatedAt: TimestampString;
  } & User_Key;
}

export interface GetMyProfileVariables {
  expectedUid: string;
}

export interface GetUserProfileByIdData {
  user?: {
    id: string;
    displayName: string;
    username?: string | null;
    bio: string;
    location: string;
    profilePhotoPath?: string | null;
    trustRating?: number | null;
    onboardingCompleted: boolean;
    role: UserRole;
    createdAt: TimestampString;
    updatedAt: TimestampString;
    deletedAt?: TimestampString | null;
  } & User_Key;
}

export interface GetUserProfileByIdVariables {
  uid: string;
}

export interface Item_Key {
  id: UUIDString;
  __typename?: 'Item_Key';
}

export interface LockerCompartment_Key {
  id: UUIDString;
  __typename?: 'LockerCompartment_Key';
}

export interface Locker_Key {
  id: UUIDString;
  __typename?: 'Locker_Key';
}

export interface Message_Key {
  id: UUIDString;
  __typename?: 'Message_Key';
}

export interface ReservationAccessCode_Key {
  id: UUIDString;
  __typename?: 'ReservationAccessCode_Key';
}

export interface Reservation_Key {
  id: UUIDString;
  __typename?: 'Reservation_Key';
}

export interface Review_Key {
  id: UUIDString;
  __typename?: 'Review_Key';
}

export interface Transaction_Key {
  id: UUIDString;
  __typename?: 'Transaction_Key';
}

export interface UpdateMyProfileData {
  user_update?: User_Key | null;
}

export interface UpdateMyProfilePhotoData {
  user_update?: User_Key | null;
}

export interface UpdateMyProfilePhotoVariables {
  expectedUid: string;
  profilePhotoPath?: string | null;
}

export interface UpdateMyProfileVariables {
  expectedUid: string;
  displayName: string;
  username: string;
  bio: string;
  location: string;
  onboardingCompleted: boolean;
}

export interface User_Key {
  id: string;
  __typename?: 'User_Key';
}

interface CreateMyProfileRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateMyProfileVariables): MutationRef<CreateMyProfileData, CreateMyProfileVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CreateMyProfileVariables): MutationRef<CreateMyProfileData, CreateMyProfileVariables>;
  operationName: string;
}
export const createMyProfileRef: CreateMyProfileRef;

export function createMyProfile(vars: CreateMyProfileVariables): MutationPromise<CreateMyProfileData, CreateMyProfileVariables>;
export function createMyProfile(dc: DataConnect, vars: CreateMyProfileVariables): MutationPromise<CreateMyProfileData, CreateMyProfileVariables>;

interface UpdateMyProfileRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateMyProfileVariables): MutationRef<UpdateMyProfileData, UpdateMyProfileVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateMyProfileVariables): MutationRef<UpdateMyProfileData, UpdateMyProfileVariables>;
  operationName: string;
}
export const updateMyProfileRef: UpdateMyProfileRef;

export function updateMyProfile(vars: UpdateMyProfileVariables): MutationPromise<UpdateMyProfileData, UpdateMyProfileVariables>;
export function updateMyProfile(dc: DataConnect, vars: UpdateMyProfileVariables): MutationPromise<UpdateMyProfileData, UpdateMyProfileVariables>;

interface UpdateMyProfilePhotoRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateMyProfilePhotoVariables): MutationRef<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateMyProfilePhotoVariables): MutationRef<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;
  operationName: string;
}
export const updateMyProfilePhotoRef: UpdateMyProfilePhotoRef;

export function updateMyProfilePhoto(vars: UpdateMyProfilePhotoVariables): MutationPromise<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;
export function updateMyProfilePhoto(dc: DataConnect, vars: UpdateMyProfilePhotoVariables): MutationPromise<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;

interface GetMyProfileRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetMyProfileVariables): QueryRef<GetMyProfileData, GetMyProfileVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: GetMyProfileVariables): QueryRef<GetMyProfileData, GetMyProfileVariables>;
  operationName: string;
}
export const getMyProfileRef: GetMyProfileRef;

export function getMyProfile(vars: GetMyProfileVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyProfileData, GetMyProfileVariables>;
export function getMyProfile(dc: DataConnect, vars: GetMyProfileVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyProfileData, GetMyProfileVariables>;

interface CheckUsernameAvailabilityRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CheckUsernameAvailabilityVariables): QueryRef<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CheckUsernameAvailabilityVariables): QueryRef<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;
  operationName: string;
}
export const checkUsernameAvailabilityRef: CheckUsernameAvailabilityRef;

export function checkUsernameAvailability(vars: CheckUsernameAvailabilityVariables, options?: ExecuteQueryOptions): QueryPromise<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;
export function checkUsernameAvailability(dc: DataConnect, vars: CheckUsernameAvailabilityVariables, options?: ExecuteQueryOptions): QueryPromise<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;

interface GetUserProfileByIdRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetUserProfileByIdVariables): QueryRef<GetUserProfileByIdData, GetUserProfileByIdVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: GetUserProfileByIdVariables): QueryRef<GetUserProfileByIdData, GetUserProfileByIdVariables>;
  operationName: string;
}
export const getUserProfileByIdRef: GetUserProfileByIdRef;

export function getUserProfileById(vars: GetUserProfileByIdVariables, options?: ExecuteQueryOptions): QueryPromise<GetUserProfileByIdData, GetUserProfileByIdVariables>;
export function getUserProfileById(dc: DataConnect, vars: GetUserProfileByIdVariables, options?: ExecuteQueryOptions): QueryPromise<GetUserProfileByIdData, GetUserProfileByIdVariables>;

