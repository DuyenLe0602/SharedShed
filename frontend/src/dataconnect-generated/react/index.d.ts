import { CreateMyProfileData, CreateMyProfileVariables, UpdateMyProfileData, UpdateMyProfileVariables, UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables, CreateItemData, CreateItemVariables, UpdateMyItemPhotosData, UpdateMyItemPhotosVariables, GetMyProfileData, GetMyProfileVariables, CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables, GetUserProfileByIdData, GetUserProfileByIdVariables, GetMyItemsData, GetMyItemsVariables } from '../';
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

export function useCreateItem(options?: useDataConnectMutationOptions<CreateItemData, FirebaseError, CreateItemVariables>): UseDataConnectMutationResult<CreateItemData, CreateItemVariables>;
export function useCreateItem(dc: DataConnect, options?: useDataConnectMutationOptions<CreateItemData, FirebaseError, CreateItemVariables>): UseDataConnectMutationResult<CreateItemData, CreateItemVariables>;

export function useUpdateMyItemPhotos(options?: useDataConnectMutationOptions<UpdateMyItemPhotosData, FirebaseError, UpdateMyItemPhotosVariables>): UseDataConnectMutationResult<UpdateMyItemPhotosData, UpdateMyItemPhotosVariables>;
export function useUpdateMyItemPhotos(dc: DataConnect, options?: useDataConnectMutationOptions<UpdateMyItemPhotosData, FirebaseError, UpdateMyItemPhotosVariables>): UseDataConnectMutationResult<UpdateMyItemPhotosData, UpdateMyItemPhotosVariables>;

export function useGetMyProfile(vars: GetMyProfileVariables, options?: useDataConnectQueryOptions<GetMyProfileData>): UseDataConnectQueryResult<GetMyProfileData, GetMyProfileVariables>;
export function useGetMyProfile(dc: DataConnect, vars: GetMyProfileVariables, options?: useDataConnectQueryOptions<GetMyProfileData>): UseDataConnectQueryResult<GetMyProfileData, GetMyProfileVariables>;

export function useCheckUsernameAvailability(vars: CheckUsernameAvailabilityVariables, options?: useDataConnectQueryOptions<CheckUsernameAvailabilityData>): UseDataConnectQueryResult<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;
export function useCheckUsernameAvailability(dc: DataConnect, vars: CheckUsernameAvailabilityVariables, options?: useDataConnectQueryOptions<CheckUsernameAvailabilityData>): UseDataConnectQueryResult<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;

export function useGetUserProfileById(vars: GetUserProfileByIdVariables, options?: useDataConnectQueryOptions<GetUserProfileByIdData>): UseDataConnectQueryResult<GetUserProfileByIdData, GetUserProfileByIdVariables>;
export function useGetUserProfileById(dc: DataConnect, vars: GetUserProfileByIdVariables, options?: useDataConnectQueryOptions<GetUserProfileByIdData>): UseDataConnectQueryResult<GetUserProfileByIdData, GetUserProfileByIdVariables>;

export function useGetMyItems(vars: GetMyItemsVariables, options?: useDataConnectQueryOptions<GetMyItemsData>): UseDataConnectQueryResult<GetMyItemsData, GetMyItemsVariables>;
export function useGetMyItems(dc: DataConnect, vars: GetMyItemsVariables, options?: useDataConnectQueryOptions<GetMyItemsData>): UseDataConnectQueryResult<GetMyItemsData, GetMyItemsVariables>;
