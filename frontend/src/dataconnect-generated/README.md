# Generated TypeScript README
This README will guide you through the process of using the generated JavaScript SDK package for the connector `example`. It will also provide examples on how to use your generated SDK to call your Data Connect queries and mutations.

**If you're looking for the `React README`, you can find it at [`dataconnect-generated/react/README.md`](./react/README.md)**

***NOTE:** This README is generated alongside the generated SDK. If you make changes to this file, they will be overwritten when the SDK is regenerated.*

# Table of Contents
- [**Overview**](#generated-javascript-readme)
- [**Accessing the connector**](#accessing-the-connector)
  - [*Connecting to the local Emulator*](#connecting-to-the-local-emulator)
- [**Queries**](#queries)
  - [*GetMyProfile*](#getmyprofile)
  - [*CheckUsernameAvailability*](#checkusernameavailability)
  - [*GetUserProfileById*](#getuserprofilebyid)
  - [*GetMyItems*](#getmyitems)
- [**Mutations**](#mutations)
  - [*CreateMyProfile*](#createmyprofile)
  - [*UpdateMyProfile*](#updatemyprofile)
  - [*UpdateMyProfilePhoto*](#updatemyprofilephoto)
  - [*CreateItem*](#createitem)
  - [*UpdateMyItemPhotos*](#updatemyitemphotos)

# Accessing the connector
A connector is a collection of Queries and Mutations. One SDK is generated for each connector - this SDK is generated for the connector `example`. You can find more information about connectors in the [Data Connect documentation](https://firebase.google.com/docs/data-connect#how-does).

You can use this generated SDK by importing from the package `@dataconnect/generated` as shown below. Both CommonJS and ESM imports are supported.

You can also follow the instructions from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#set-client).

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig } from '@dataconnect/generated';

const dataConnect = getDataConnect(connectorConfig);
```

## Connecting to the local Emulator
By default, the connector will connect to the production service.

To connect to the emulator, you can use the following code.
You can also follow the emulator instructions from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#instrument-clients).

```typescript
import { connectDataConnectEmulator, getDataConnect } from 'firebase/data-connect';
import { connectorConfig } from '@dataconnect/generated';

const dataConnect = getDataConnect(connectorConfig);
connectDataConnectEmulator(dataConnect, 'localhost', 9399);
```

After it's initialized, you can call your Data Connect [queries](#queries) and [mutations](#mutations) from your generated SDK.

# Queries

There are two ways to execute a Data Connect Query using the generated Web SDK:
- Using a Query Reference function, which returns a `QueryRef`
  - The `QueryRef` can be used as an argument to `executeQuery()`, which will execute the Query and return a `QueryPromise`
- Using an action shortcut function, which returns a `QueryPromise`
  - Calling the action shortcut function will execute the Query and return a `QueryPromise`

The following is true for both the action shortcut function and the `QueryRef` function:
- The `QueryPromise` returned will resolve to the result of the Query once it has finished executing
- If the Query accepts arguments, both the action shortcut function and the `QueryRef` function accept a single argument: an object that contains all the required variables (and the optional variables) for the Query
- Both functions can be called with or without passing in a `DataConnect` instance as an argument. If no `DataConnect` argument is passed in, then the generated SDK will call `getDataConnect(connectorConfig)` behind the scenes for you.

Below are examples of how to use the `example` connector's generated functions to execute each query. You can also follow the examples from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#using-queries).

## GetMyProfile
You can execute the `GetMyProfile` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
getMyProfile(vars: GetMyProfileVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyProfileData, GetMyProfileVariables>;

interface GetMyProfileRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetMyProfileVariables): QueryRef<GetMyProfileData, GetMyProfileVariables>;
}
export const getMyProfileRef: GetMyProfileRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
getMyProfile(dc: DataConnect, vars: GetMyProfileVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyProfileData, GetMyProfileVariables>;

interface GetMyProfileRef {
  ...
  (dc: DataConnect, vars: GetMyProfileVariables): QueryRef<GetMyProfileData, GetMyProfileVariables>;
}
export const getMyProfileRef: GetMyProfileRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the getMyProfileRef:
```typescript
const name = getMyProfileRef.operationName;
console.log(name);
```

### Variables
The `GetMyProfile` query requires an argument of type `GetMyProfileVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface GetMyProfileVariables {
  expectedUid: string;
}
```
### Return Type
Recall that executing the `GetMyProfile` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `GetMyProfileData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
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
```
### Using `GetMyProfile`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, getMyProfile, GetMyProfileVariables } from '@dataconnect/generated';

// The `GetMyProfile` query requires an argument of type `GetMyProfileVariables`:
const getMyProfileVars: GetMyProfileVariables = {
  expectedUid: ..., 
};

// Call the `getMyProfile()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await getMyProfile(getMyProfileVars);
// Variables can be defined inline as well.
const { data } = await getMyProfile({ expectedUid: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await getMyProfile(dataConnect, getMyProfileVars);

console.log(data.user);

// Or, you can use the `Promise` API.
getMyProfile(getMyProfileVars).then((response) => {
  const data = response.data;
  console.log(data.user);
});
```

### Using `GetMyProfile`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, getMyProfileRef, GetMyProfileVariables } from '@dataconnect/generated';

// The `GetMyProfile` query requires an argument of type `GetMyProfileVariables`:
const getMyProfileVars: GetMyProfileVariables = {
  expectedUid: ..., 
};

// Call the `getMyProfileRef()` function to get a reference to the query.
const ref = getMyProfileRef(getMyProfileVars);
// Variables can be defined inline as well.
const ref = getMyProfileRef({ expectedUid: ..., });

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = getMyProfileRef(dataConnect, getMyProfileVars);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.user);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.user);
});
```

## CheckUsernameAvailability
You can execute the `CheckUsernameAvailability` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
checkUsernameAvailability(vars: CheckUsernameAvailabilityVariables, options?: ExecuteQueryOptions): QueryPromise<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;

interface CheckUsernameAvailabilityRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: CheckUsernameAvailabilityVariables): QueryRef<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;
}
export const checkUsernameAvailabilityRef: CheckUsernameAvailabilityRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
checkUsernameAvailability(dc: DataConnect, vars: CheckUsernameAvailabilityVariables, options?: ExecuteQueryOptions): QueryPromise<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;

interface CheckUsernameAvailabilityRef {
  ...
  (dc: DataConnect, vars: CheckUsernameAvailabilityVariables): QueryRef<CheckUsernameAvailabilityData, CheckUsernameAvailabilityVariables>;
}
export const checkUsernameAvailabilityRef: CheckUsernameAvailabilityRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the checkUsernameAvailabilityRef:
```typescript
const name = checkUsernameAvailabilityRef.operationName;
console.log(name);
```

### Variables
The `CheckUsernameAvailability` query requires an argument of type `CheckUsernameAvailabilityVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface CheckUsernameAvailabilityVariables {
  username: string;
}
```
### Return Type
Recall that executing the `CheckUsernameAvailability` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `CheckUsernameAvailabilityData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface CheckUsernameAvailabilityData {
  users: ({
    username?: string | null;
  })[];
}
```
### Using `CheckUsernameAvailability`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, checkUsernameAvailability, CheckUsernameAvailabilityVariables } from '@dataconnect/generated';

// The `CheckUsernameAvailability` query requires an argument of type `CheckUsernameAvailabilityVariables`:
const checkUsernameAvailabilityVars: CheckUsernameAvailabilityVariables = {
  username: ..., 
};

// Call the `checkUsernameAvailability()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await checkUsernameAvailability(checkUsernameAvailabilityVars);
// Variables can be defined inline as well.
const { data } = await checkUsernameAvailability({ username: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await checkUsernameAvailability(dataConnect, checkUsernameAvailabilityVars);

console.log(data.users);

// Or, you can use the `Promise` API.
checkUsernameAvailability(checkUsernameAvailabilityVars).then((response) => {
  const data = response.data;
  console.log(data.users);
});
```

### Using `CheckUsernameAvailability`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, checkUsernameAvailabilityRef, CheckUsernameAvailabilityVariables } from '@dataconnect/generated';

// The `CheckUsernameAvailability` query requires an argument of type `CheckUsernameAvailabilityVariables`:
const checkUsernameAvailabilityVars: CheckUsernameAvailabilityVariables = {
  username: ..., 
};

// Call the `checkUsernameAvailabilityRef()` function to get a reference to the query.
const ref = checkUsernameAvailabilityRef(checkUsernameAvailabilityVars);
// Variables can be defined inline as well.
const ref = checkUsernameAvailabilityRef({ username: ..., });

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = checkUsernameAvailabilityRef(dataConnect, checkUsernameAvailabilityVars);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.users);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.users);
});
```

## GetUserProfileById
You can execute the `GetUserProfileById` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
getUserProfileById(vars: GetUserProfileByIdVariables, options?: ExecuteQueryOptions): QueryPromise<GetUserProfileByIdData, GetUserProfileByIdVariables>;

interface GetUserProfileByIdRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetUserProfileByIdVariables): QueryRef<GetUserProfileByIdData, GetUserProfileByIdVariables>;
}
export const getUserProfileByIdRef: GetUserProfileByIdRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
getUserProfileById(dc: DataConnect, vars: GetUserProfileByIdVariables, options?: ExecuteQueryOptions): QueryPromise<GetUserProfileByIdData, GetUserProfileByIdVariables>;

interface GetUserProfileByIdRef {
  ...
  (dc: DataConnect, vars: GetUserProfileByIdVariables): QueryRef<GetUserProfileByIdData, GetUserProfileByIdVariables>;
}
export const getUserProfileByIdRef: GetUserProfileByIdRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the getUserProfileByIdRef:
```typescript
const name = getUserProfileByIdRef.operationName;
console.log(name);
```

### Variables
The `GetUserProfileById` query requires an argument of type `GetUserProfileByIdVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface GetUserProfileByIdVariables {
  uid: string;
}
```
### Return Type
Recall that executing the `GetUserProfileById` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `GetUserProfileByIdData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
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
```
### Using `GetUserProfileById`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, getUserProfileById, GetUserProfileByIdVariables } from '@dataconnect/generated';

// The `GetUserProfileById` query requires an argument of type `GetUserProfileByIdVariables`:
const getUserProfileByIdVars: GetUserProfileByIdVariables = {
  uid: ..., 
};

// Call the `getUserProfileById()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await getUserProfileById(getUserProfileByIdVars);
// Variables can be defined inline as well.
const { data } = await getUserProfileById({ uid: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await getUserProfileById(dataConnect, getUserProfileByIdVars);

console.log(data.user);

// Or, you can use the `Promise` API.
getUserProfileById(getUserProfileByIdVars).then((response) => {
  const data = response.data;
  console.log(data.user);
});
```

### Using `GetUserProfileById`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, getUserProfileByIdRef, GetUserProfileByIdVariables } from '@dataconnect/generated';

// The `GetUserProfileById` query requires an argument of type `GetUserProfileByIdVariables`:
const getUserProfileByIdVars: GetUserProfileByIdVariables = {
  uid: ..., 
};

// Call the `getUserProfileByIdRef()` function to get a reference to the query.
const ref = getUserProfileByIdRef(getUserProfileByIdVars);
// Variables can be defined inline as well.
const ref = getUserProfileByIdRef({ uid: ..., });

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = getUserProfileByIdRef(dataConnect, getUserProfileByIdVars);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.user);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.user);
});
```

## GetMyItems
You can execute the `GetMyItems` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
getMyItems(vars: GetMyItemsVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyItemsData, GetMyItemsVariables>;

interface GetMyItemsRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetMyItemsVariables): QueryRef<GetMyItemsData, GetMyItemsVariables>;
}
export const getMyItemsRef: GetMyItemsRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
getMyItems(dc: DataConnect, vars: GetMyItemsVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyItemsData, GetMyItemsVariables>;

interface GetMyItemsRef {
  ...
  (dc: DataConnect, vars: GetMyItemsVariables): QueryRef<GetMyItemsData, GetMyItemsVariables>;
}
export const getMyItemsRef: GetMyItemsRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the getMyItemsRef:
```typescript
const name = getMyItemsRef.operationName;
console.log(name);
```

### Variables
The `GetMyItems` query requires an argument of type `GetMyItemsVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface GetMyItemsVariables {
  expectedUid: string;
}
```
### Return Type
Recall that executing the `GetMyItems` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `GetMyItemsData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface GetMyItemsData {
  items: ({
    id: UUIDString;
    title: string;
    description?: string | null;
    category: ItemCategory;
    condition: ItemCondition;
    status: ItemStatus;
    estimatedValue?: number | null;
    rentalFeePerDay: number;
    photoPaths: string[];
    createdAt: TimestampString;
    updatedAt: TimestampString;
  } & Item_Key)[];
}
```
### Using `GetMyItems`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, getMyItems, GetMyItemsVariables } from '@dataconnect/generated';

// The `GetMyItems` query requires an argument of type `GetMyItemsVariables`:
const getMyItemsVars: GetMyItemsVariables = {
  expectedUid: ..., 
};

// Call the `getMyItems()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await getMyItems(getMyItemsVars);
// Variables can be defined inline as well.
const { data } = await getMyItems({ expectedUid: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await getMyItems(dataConnect, getMyItemsVars);

console.log(data.items);

// Or, you can use the `Promise` API.
getMyItems(getMyItemsVars).then((response) => {
  const data = response.data;
  console.log(data.items);
});
```

### Using `GetMyItems`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, getMyItemsRef, GetMyItemsVariables } from '@dataconnect/generated';

// The `GetMyItems` query requires an argument of type `GetMyItemsVariables`:
const getMyItemsVars: GetMyItemsVariables = {
  expectedUid: ..., 
};

// Call the `getMyItemsRef()` function to get a reference to the query.
const ref = getMyItemsRef(getMyItemsVars);
// Variables can be defined inline as well.
const ref = getMyItemsRef({ expectedUid: ..., });

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = getMyItemsRef(dataConnect, getMyItemsVars);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.items);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.items);
});
```

# Mutations

There are two ways to execute a Data Connect Mutation using the generated Web SDK:
- Using a Mutation Reference function, which returns a `MutationRef`
  - The `MutationRef` can be used as an argument to `executeMutation()`, which will execute the Mutation and return a `MutationPromise`
- Using an action shortcut function, which returns a `MutationPromise`
  - Calling the action shortcut function will execute the Mutation and return a `MutationPromise`

The following is true for both the action shortcut function and the `MutationRef` function:
- The `MutationPromise` returned will resolve to the result of the Mutation once it has finished executing
- If the Mutation accepts arguments, both the action shortcut function and the `MutationRef` function accept a single argument: an object that contains all the required variables (and the optional variables) for the Mutation
- Both functions can be called with or without passing in a `DataConnect` instance as an argument. If no `DataConnect` argument is passed in, then the generated SDK will call `getDataConnect(connectorConfig)` behind the scenes for you.

Below are examples of how to use the `example` connector's generated functions to execute each mutation. You can also follow the examples from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#using-mutations).

## CreateMyProfile
You can execute the `CreateMyProfile` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
createMyProfile(vars: CreateMyProfileVariables): MutationPromise<CreateMyProfileData, CreateMyProfileVariables>;

interface CreateMyProfileRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateMyProfileVariables): MutationRef<CreateMyProfileData, CreateMyProfileVariables>;
}
export const createMyProfileRef: CreateMyProfileRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
createMyProfile(dc: DataConnect, vars: CreateMyProfileVariables): MutationPromise<CreateMyProfileData, CreateMyProfileVariables>;

interface CreateMyProfileRef {
  ...
  (dc: DataConnect, vars: CreateMyProfileVariables): MutationRef<CreateMyProfileData, CreateMyProfileVariables>;
}
export const createMyProfileRef: CreateMyProfileRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the createMyProfileRef:
```typescript
const name = createMyProfileRef.operationName;
console.log(name);
```

### Variables
The `CreateMyProfile` mutation requires an argument of type `CreateMyProfileVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface CreateMyProfileVariables {
  expectedUid: string;
  displayName: string;
  username: string;
  email: string;
}
```
### Return Type
Recall that executing the `CreateMyProfile` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `CreateMyProfileData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface CreateMyProfileData {
  user_upsert: User_Key;
}
```
### Using `CreateMyProfile`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, createMyProfile, CreateMyProfileVariables } from '@dataconnect/generated';

// The `CreateMyProfile` mutation requires an argument of type `CreateMyProfileVariables`:
const createMyProfileVars: CreateMyProfileVariables = {
  expectedUid: ..., 
  displayName: ..., 
  username: ..., 
  email: ..., 
};

// Call the `createMyProfile()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await createMyProfile(createMyProfileVars);
// Variables can be defined inline as well.
const { data } = await createMyProfile({ expectedUid: ..., displayName: ..., username: ..., email: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await createMyProfile(dataConnect, createMyProfileVars);

console.log(data.user_upsert);

// Or, you can use the `Promise` API.
createMyProfile(createMyProfileVars).then((response) => {
  const data = response.data;
  console.log(data.user_upsert);
});
```

### Using `CreateMyProfile`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, createMyProfileRef, CreateMyProfileVariables } from '@dataconnect/generated';

// The `CreateMyProfile` mutation requires an argument of type `CreateMyProfileVariables`:
const createMyProfileVars: CreateMyProfileVariables = {
  expectedUid: ..., 
  displayName: ..., 
  username: ..., 
  email: ..., 
};

// Call the `createMyProfileRef()` function to get a reference to the mutation.
const ref = createMyProfileRef(createMyProfileVars);
// Variables can be defined inline as well.
const ref = createMyProfileRef({ expectedUid: ..., displayName: ..., username: ..., email: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = createMyProfileRef(dataConnect, createMyProfileVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.user_upsert);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.user_upsert);
});
```

## UpdateMyProfile
You can execute the `UpdateMyProfile` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
updateMyProfile(vars: UpdateMyProfileVariables): MutationPromise<UpdateMyProfileData, UpdateMyProfileVariables>;

interface UpdateMyProfileRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateMyProfileVariables): MutationRef<UpdateMyProfileData, UpdateMyProfileVariables>;
}
export const updateMyProfileRef: UpdateMyProfileRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
updateMyProfile(dc: DataConnect, vars: UpdateMyProfileVariables): MutationPromise<UpdateMyProfileData, UpdateMyProfileVariables>;

interface UpdateMyProfileRef {
  ...
  (dc: DataConnect, vars: UpdateMyProfileVariables): MutationRef<UpdateMyProfileData, UpdateMyProfileVariables>;
}
export const updateMyProfileRef: UpdateMyProfileRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the updateMyProfileRef:
```typescript
const name = updateMyProfileRef.operationName;
console.log(name);
```

### Variables
The `UpdateMyProfile` mutation requires an argument of type `UpdateMyProfileVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface UpdateMyProfileVariables {
  expectedUid: string;
  displayName: string;
  username: string;
  bio: string;
  location: string;
  onboardingCompleted: boolean;
}
```
### Return Type
Recall that executing the `UpdateMyProfile` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `UpdateMyProfileData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface UpdateMyProfileData {
  user_update?: User_Key | null;
}
```
### Using `UpdateMyProfile`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, updateMyProfile, UpdateMyProfileVariables } from '@dataconnect/generated';

// The `UpdateMyProfile` mutation requires an argument of type `UpdateMyProfileVariables`:
const updateMyProfileVars: UpdateMyProfileVariables = {
  expectedUid: ..., 
  displayName: ..., 
  username: ..., 
  bio: ..., 
  location: ..., 
  onboardingCompleted: ..., 
};

// Call the `updateMyProfile()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await updateMyProfile(updateMyProfileVars);
// Variables can be defined inline as well.
const { data } = await updateMyProfile({ expectedUid: ..., displayName: ..., username: ..., bio: ..., location: ..., onboardingCompleted: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await updateMyProfile(dataConnect, updateMyProfileVars);

console.log(data.user_update);

// Or, you can use the `Promise` API.
updateMyProfile(updateMyProfileVars).then((response) => {
  const data = response.data;
  console.log(data.user_update);
});
```

### Using `UpdateMyProfile`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, updateMyProfileRef, UpdateMyProfileVariables } from '@dataconnect/generated';

// The `UpdateMyProfile` mutation requires an argument of type `UpdateMyProfileVariables`:
const updateMyProfileVars: UpdateMyProfileVariables = {
  expectedUid: ..., 
  displayName: ..., 
  username: ..., 
  bio: ..., 
  location: ..., 
  onboardingCompleted: ..., 
};

// Call the `updateMyProfileRef()` function to get a reference to the mutation.
const ref = updateMyProfileRef(updateMyProfileVars);
// Variables can be defined inline as well.
const ref = updateMyProfileRef({ expectedUid: ..., displayName: ..., username: ..., bio: ..., location: ..., onboardingCompleted: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = updateMyProfileRef(dataConnect, updateMyProfileVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.user_update);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.user_update);
});
```

## UpdateMyProfilePhoto
You can execute the `UpdateMyProfilePhoto` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
updateMyProfilePhoto(vars: UpdateMyProfilePhotoVariables): MutationPromise<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;

interface UpdateMyProfilePhotoRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateMyProfilePhotoVariables): MutationRef<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;
}
export const updateMyProfilePhotoRef: UpdateMyProfilePhotoRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
updateMyProfilePhoto(dc: DataConnect, vars: UpdateMyProfilePhotoVariables): MutationPromise<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;

interface UpdateMyProfilePhotoRef {
  ...
  (dc: DataConnect, vars: UpdateMyProfilePhotoVariables): MutationRef<UpdateMyProfilePhotoData, UpdateMyProfilePhotoVariables>;
}
export const updateMyProfilePhotoRef: UpdateMyProfilePhotoRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the updateMyProfilePhotoRef:
```typescript
const name = updateMyProfilePhotoRef.operationName;
console.log(name);
```

### Variables
The `UpdateMyProfilePhoto` mutation requires an argument of type `UpdateMyProfilePhotoVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface UpdateMyProfilePhotoVariables {
  expectedUid: string;
  profilePhotoPath?: string | null;
}
```
### Return Type
Recall that executing the `UpdateMyProfilePhoto` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `UpdateMyProfilePhotoData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface UpdateMyProfilePhotoData {
  user_update?: User_Key | null;
}
```
### Using `UpdateMyProfilePhoto`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, updateMyProfilePhoto, UpdateMyProfilePhotoVariables } from '@dataconnect/generated';

// The `UpdateMyProfilePhoto` mutation requires an argument of type `UpdateMyProfilePhotoVariables`:
const updateMyProfilePhotoVars: UpdateMyProfilePhotoVariables = {
  expectedUid: ..., 
  profilePhotoPath: ..., // optional
};

// Call the `updateMyProfilePhoto()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await updateMyProfilePhoto(updateMyProfilePhotoVars);
// Variables can be defined inline as well.
const { data } = await updateMyProfilePhoto({ expectedUid: ..., profilePhotoPath: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await updateMyProfilePhoto(dataConnect, updateMyProfilePhotoVars);

console.log(data.user_update);

// Or, you can use the `Promise` API.
updateMyProfilePhoto(updateMyProfilePhotoVars).then((response) => {
  const data = response.data;
  console.log(data.user_update);
});
```

### Using `UpdateMyProfilePhoto`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, updateMyProfilePhotoRef, UpdateMyProfilePhotoVariables } from '@dataconnect/generated';

// The `UpdateMyProfilePhoto` mutation requires an argument of type `UpdateMyProfilePhotoVariables`:
const updateMyProfilePhotoVars: UpdateMyProfilePhotoVariables = {
  expectedUid: ..., 
  profilePhotoPath: ..., // optional
};

// Call the `updateMyProfilePhotoRef()` function to get a reference to the mutation.
const ref = updateMyProfilePhotoRef(updateMyProfilePhotoVars);
// Variables can be defined inline as well.
const ref = updateMyProfilePhotoRef({ expectedUid: ..., profilePhotoPath: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = updateMyProfilePhotoRef(dataConnect, updateMyProfilePhotoVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.user_update);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.user_update);
});
```

## CreateItem
You can execute the `CreateItem` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
createItem(vars: CreateItemVariables): MutationPromise<CreateItemData, CreateItemVariables>;

interface CreateItemRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateItemVariables): MutationRef<CreateItemData, CreateItemVariables>;
}
export const createItemRef: CreateItemRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
createItem(dc: DataConnect, vars: CreateItemVariables): MutationPromise<CreateItemData, CreateItemVariables>;

interface CreateItemRef {
  ...
  (dc: DataConnect, vars: CreateItemVariables): MutationRef<CreateItemData, CreateItemVariables>;
}
export const createItemRef: CreateItemRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the createItemRef:
```typescript
const name = createItemRef.operationName;
console.log(name);
```

### Variables
The `CreateItem` mutation requires an argument of type `CreateItemVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface CreateItemVariables {
  expectedUid: string;
  title: string;
  description?: string | null;
  category: ItemCategory;
  condition: ItemCondition;
  estimatedValue?: number | null;
  rentalFeePerDay: number;
  photoPaths: string[];
}
```
### Return Type
Recall that executing the `CreateItem` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `CreateItemData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface CreateItemData {
  item_insert: Item_Key;
}
```
### Using `CreateItem`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, createItem, CreateItemVariables } from '@dataconnect/generated';

// The `CreateItem` mutation requires an argument of type `CreateItemVariables`:
const createItemVars: CreateItemVariables = {
  expectedUid: ..., 
  title: ..., 
  description: ..., // optional
  category: ..., 
  condition: ..., 
  estimatedValue: ..., // optional
  rentalFeePerDay: ..., 
  photoPaths: ..., 
};

// Call the `createItem()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await createItem(createItemVars);
// Variables can be defined inline as well.
const { data } = await createItem({ expectedUid: ..., title: ..., description: ..., category: ..., condition: ..., estimatedValue: ..., rentalFeePerDay: ..., photoPaths: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await createItem(dataConnect, createItemVars);

console.log(data.item_insert);

// Or, you can use the `Promise` API.
createItem(createItemVars).then((response) => {
  const data = response.data;
  console.log(data.item_insert);
});
```

### Using `CreateItem`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, createItemRef, CreateItemVariables } from '@dataconnect/generated';

// The `CreateItem` mutation requires an argument of type `CreateItemVariables`:
const createItemVars: CreateItemVariables = {
  expectedUid: ..., 
  title: ..., 
  description: ..., // optional
  category: ..., 
  condition: ..., 
  estimatedValue: ..., // optional
  rentalFeePerDay: ..., 
  photoPaths: ..., 
};

// Call the `createItemRef()` function to get a reference to the mutation.
const ref = createItemRef(createItemVars);
// Variables can be defined inline as well.
const ref = createItemRef({ expectedUid: ..., title: ..., description: ..., category: ..., condition: ..., estimatedValue: ..., rentalFeePerDay: ..., photoPaths: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = createItemRef(dataConnect, createItemVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.item_insert);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.item_insert);
});
```

## UpdateMyItemPhotos
You can execute the `UpdateMyItemPhotos` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
updateMyItemPhotos(vars: UpdateMyItemPhotosVariables): MutationPromise<UpdateMyItemPhotosData, UpdateMyItemPhotosVariables>;

interface UpdateMyItemPhotosRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateMyItemPhotosVariables): MutationRef<UpdateMyItemPhotosData, UpdateMyItemPhotosVariables>;
}
export const updateMyItemPhotosRef: UpdateMyItemPhotosRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
updateMyItemPhotos(dc: DataConnect, vars: UpdateMyItemPhotosVariables): MutationPromise<UpdateMyItemPhotosData, UpdateMyItemPhotosVariables>;

interface UpdateMyItemPhotosRef {
  ...
  (dc: DataConnect, vars: UpdateMyItemPhotosVariables): MutationRef<UpdateMyItemPhotosData, UpdateMyItemPhotosVariables>;
}
export const updateMyItemPhotosRef: UpdateMyItemPhotosRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the updateMyItemPhotosRef:
```typescript
const name = updateMyItemPhotosRef.operationName;
console.log(name);
```

### Variables
The `UpdateMyItemPhotos` mutation requires an argument of type `UpdateMyItemPhotosVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface UpdateMyItemPhotosVariables {
  expectedUid: string;
  itemId: UUIDString;
  photoPaths: string[];
}
```
### Return Type
Recall that executing the `UpdateMyItemPhotos` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `UpdateMyItemPhotosData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface UpdateMyItemPhotosData {
  item_update?: Item_Key | null;
}
```
### Using `UpdateMyItemPhotos`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, updateMyItemPhotos, UpdateMyItemPhotosVariables } from '@dataconnect/generated';

// The `UpdateMyItemPhotos` mutation requires an argument of type `UpdateMyItemPhotosVariables`:
const updateMyItemPhotosVars: UpdateMyItemPhotosVariables = {
  expectedUid: ..., 
  itemId: ..., 
  photoPaths: ..., 
};

// Call the `updateMyItemPhotos()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await updateMyItemPhotos(updateMyItemPhotosVars);
// Variables can be defined inline as well.
const { data } = await updateMyItemPhotos({ expectedUid: ..., itemId: ..., photoPaths: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await updateMyItemPhotos(dataConnect, updateMyItemPhotosVars);

console.log(data.item_update);

// Or, you can use the `Promise` API.
updateMyItemPhotos(updateMyItemPhotosVars).then((response) => {
  const data = response.data;
  console.log(data.item_update);
});
```

### Using `UpdateMyItemPhotos`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, updateMyItemPhotosRef, UpdateMyItemPhotosVariables } from '@dataconnect/generated';

// The `UpdateMyItemPhotos` mutation requires an argument of type `UpdateMyItemPhotosVariables`:
const updateMyItemPhotosVars: UpdateMyItemPhotosVariables = {
  expectedUid: ..., 
  itemId: ..., 
  photoPaths: ..., 
};

// Call the `updateMyItemPhotosRef()` function to get a reference to the mutation.
const ref = updateMyItemPhotosRef(updateMyItemPhotosVars);
// Variables can be defined inline as well.
const ref = updateMyItemPhotosRef({ expectedUid: ..., itemId: ..., photoPaths: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = updateMyItemPhotosRef(dataConnect, updateMyItemPhotosVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.item_update);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.item_update);
});
```

