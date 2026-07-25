# Basic Usage

Always prioritize using a supported framework over using the generated SDK
directly. Supported frameworks simplify the developer experience and help ensure
best practices are followed.




### React
For each operation, there is a wrapper hook that can be used to call the operation.

Here are all of the hooks that get generated:
```ts
import { useCreateMyProfile, useUpdateMyProfile, useUpdateMyProfilePhoto, useGetMyProfile, useCheckUsernameAvailability, useGetUserProfileById } from '@dataconnect/generated/react';
// The types of these hooks are available in react/index.d.ts

const { data, isPending, isSuccess, isError, error } = useCreateMyProfile(createMyProfileVars);

const { data, isPending, isSuccess, isError, error } = useUpdateMyProfile(updateMyProfileVars);

const { data, isPending, isSuccess, isError, error } = useUpdateMyProfilePhoto(updateMyProfilePhotoVars);

const { data, isPending, isSuccess, isError, error } = useGetMyProfile(getMyProfileVars);

const { data, isPending, isSuccess, isError, error } = useCheckUsernameAvailability(checkUsernameAvailabilityVars);

const { data, isPending, isSuccess, isError, error } = useGetUserProfileById(getUserProfileByIdVars);

```

Here's an example from a different generated SDK:

```ts
import { useListAllMovies } from '@dataconnect/generated/react';

function MyComponent() {
  const { isLoading, data, error } = useListAllMovies();
  if(isLoading) {
    return <div>Loading...</div>
  }
  if(error) {
    return <div> An Error Occurred: {error} </div>
  }
}

// App.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MyComponent from './my-component';

function App() {
  const queryClient = new QueryClient();
  return <QueryClientProvider client={queryClient}>
    <MyComponent />
  </QueryClientProvider>
}
```



## Advanced Usage
If a user is not using a supported framework, they can use the generated SDK directly.

Here's an example of how to use it with the first 5 operations:

```js
import { createMyProfile, updateMyProfile, updateMyProfilePhoto, getMyProfile, checkUsernameAvailability, getUserProfileById } from '@dataconnect/generated';


// Operation CreateMyProfile:  For variables, look at type CreateMyProfileVars in ../index.d.ts
const { data } = await CreateMyProfile(dataConnect, createMyProfileVars);

// Operation UpdateMyProfile:  For variables, look at type UpdateMyProfileVars in ../index.d.ts
const { data } = await UpdateMyProfile(dataConnect, updateMyProfileVars);

// Operation UpdateMyProfilePhoto:  For variables, look at type UpdateMyProfilePhotoVars in ../index.d.ts
const { data } = await UpdateMyProfilePhoto(dataConnect, updateMyProfilePhotoVars);

// Operation GetMyProfile:  For variables, look at type GetMyProfileVars in ../index.d.ts
const { data } = await GetMyProfile(dataConnect, getMyProfileVars);

// Operation CheckUsernameAvailability:  For variables, look at type CheckUsernameAvailabilityVars in ../index.d.ts
const { data } = await CheckUsernameAvailability(dataConnect, checkUsernameAvailabilityVars);

// Operation GetUserProfileById:  For variables, look at type GetUserProfileByIdVars in ../index.d.ts
const { data } = await GetUserProfileById(dataConnect, getUserProfileByIdVars);


```