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



export interface ConditionLog_Key {
  id: UUIDString;
  __typename?: 'ConditionLog_Key';
}

export interface CreateMyProfileData {
  user_upsert: User_Key;
}

export interface CreateMyProfileVariables {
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

interface GetMyProfileRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<GetMyProfileData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<GetMyProfileData, undefined>;
  operationName: string;
}
export const getMyProfileRef: GetMyProfileRef;

export function getMyProfile(options?: ExecuteQueryOptions): QueryPromise<GetMyProfileData, undefined>;
export function getMyProfile(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<GetMyProfileData, undefined>;

