import { CreateMyProfileData, CreateMyProfileVariables, UpdateMyProfileData, UpdateMyProfileVariables, UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables, GetMyProfileData, GetMyProfileVariables, CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables, GetUserProfileByIdData, GetUserProfileByIdVariables } from '../';
import { UseDataConnectQueryResult, useDataConnectQueryOptions, UseDataConnectMutationResult, useDataConnectMutationOptions} from '@tanstack-query-firebase/react/data-connect';
import { UseQueryResult, UseMutationResult} from '@tanstack/react-query';
import { DataConnect } from 'firebase/data-connect';
import { FirebaseError } from 'firebase/app';


export function useCreateMyProfile(options?: useDataConnectMutationOptions<CreateMyProfileData, FirebaseError, CreateMyProfileVariables>): UseDataConnectMutationResult<CreateMyProfileData, CreateMyProfileVariables>;
export function useCreateMyProfile(dc: DataConnect, options?: useDataConnectMutationOptions<CreateMyProfileData, FirebaseError, CreateMyProfileVariables>): UseDataConnectMutationResult<CreateMyProfileData, CreateMyProfileVariables>;

export function useUpdateMyProfile(options?: useDataConnectMutationOptions<UpdateMyProfileData, FirebaseError, UpdateMyProfileVariables>): UseDataConnectMutationResult<UpdateMyProfileData, UpdateMyProfileVariables>;
export function useUpdateMyProfile(dc: DataConnect, options?: useDataConnectMutationOptions<UpdateMyProfileData, FirebaseError, UpdateMyProfileVariables>): UseDataConnectMutationResult<UpdateMyProfileData, UpdateMyProfileVariables>;

export function useUpdateMyProfilePhoto(options?: useDataConnectMutationOptions<UpdateMyProfilePhotoData, FirebaseError, UpdateMyProfilePhotoVariables>): UseDataConnectMutationResult<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;
export function useUpdateMyProfilePhoto(dc: DataConnect, options?: useDataConnectMutationOptions<UpdateMyProfilePhotoData, FirebaseError, UpdateMyProfilePhotoVariables>): UseDataConnectMutationResult<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;

export function useGetMyProfile(vars: GetMyProfileVariables, options?: useDataConnectQueryOptions<GetMyProfileData>): UseDataConnectQueryResult<GetMyProfileData, GetMyProfileVariables>;
export function useGetMyProfile(dc: DataConnect, vars: GetMyProfileVariables, options?: useDataConnectQueryOptions<GetMyProfileData>): UseDataConnectQueryResult<GetMyProfileData, GetMyProfileVariables>;

export function useCheckUsernameAvailability(vars: CheckUsernameAvailabilityVariables, options?: useDataConnectQueryOptions<CheckUsernameAvailabilityData>): UseDataConnectQueryResult<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;
export function useCheckUsernameAvailability(dc: DataConnect, vars: CheckUsernameAvailabilityVariables, options?: useDataConnectQueryOptions<CheckUsernameAvailabilityData>): UseDataConnectQueryResult<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;

export function useGetUserProfileById(vars: GetUserProfileByIdVariables, options?: useDataConnectQueryOptions<GetUserProfileByIdData>): UseDataConnectQueryResult<GetUserProfileByIdData, GetUserProfileByIdVariables>;
export function useGetUserProfileById(dc: DataConnect, vars: GetUserProfileByIdVariables, options?: useDataConnectQueryOptions<GetUserProfileByIdData>): UseDataConnectQueryResult<GetUserProfileByIdData, GetUserProfileByIdVariables>;
