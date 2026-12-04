import { combineReducers, configureStore } from "@reduxjs/toolkit";
import { bindAuthSession } from "../api/client";
import {
  accessTokenUpdated,
  authReducer,
  sessionCleared,
} from "../features/auth/authSlice";
import type { AuthState } from "../features/auth/authSlice";
import { appReducer } from "./appSlice";
import type { AppState } from "./appSlice";

const rootReducer = combineReducers({
  app: appReducer,
  auth: authReducer,
});

export interface AppPreloadedState {
  app?: AppState;
  auth?: AuthState;
}

export interface CreateAppStoreOptions {
  bindClient?: boolean;
  preloadedState?: AppPreloadedState;
}

export function createAppStore(options?: CreateAppStoreOptions) {
  const appStore = configureStore({
    reducer: rootReducer,
    preloadedState: options?.preloadedState,
  });

  if (options?.bindClient) {
    bindAuthSession({
      getAccessToken: () => appStore.getState().auth.accessToken,
      onAccessTokenRefreshed: (token) => {
        appStore.dispatch(accessTokenUpdated(token));
      },
      onSessionInvalidated: () => {
        appStore.dispatch(sessionCleared());
      },
    });
  }

  return appStore;
}

export const store = createAppStore({ bindClient: true });

export type AppStore = typeof store;
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
