import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import { resetAuthRefreshState } from "../../api/client";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import {
  fetchMeRequest,
  loginRequest,
  logoutRequest,
  registerRequest,
} from "./authApi";
import type {
  AuthResponse,
  AuthUser,
  LoginPayload,
  RegisterPayload,
  SessionStatus,
} from "./authTypes";

export interface AuthState {
  status: SessionStatus;
  user: AuthUser | null;
  accessToken: string | null;
  isSubmitting: boolean;
  error: ApiErrorInfo | null;
}

interface AuthRootSliceState {
  auth: AuthState;
}

export const initialAuthState: AuthState = {
  status: "idle",
  user: null,
  accessToken: null,
  isSubmitting: false,
  error: null,
};

export const bootstrapSession = createAsyncThunk<
  AuthUser,
  void,
  { state: AuthRootSliceState; rejectValue: ApiErrorInfo }
>(
  "auth/bootstrapSession",
  async (_, { rejectWithValue }) => {
    try {
      return await fetchMeRequest();
    } catch (error: unknown) {
      return rejectWithValue(extractApiError(error));
    }
  },
  {
    condition: (_, { getState }) => getState().auth.status === "idle",
  },
);

export const loginUser = createAsyncThunk<
  AuthResponse,
  LoginPayload,
  { rejectValue: ApiErrorInfo }
>("auth/loginUser", async (payload, { rejectWithValue }) => {
  resetAuthRefreshState();
  try {
    return await loginRequest({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
    });
  } catch (error: unknown) {
    return rejectWithValue(extractApiError(error));
  }
});

export const registerUser = createAsyncThunk<
  AuthResponse,
  RegisterPayload,
  { rejectValue: ApiErrorInfo }
>("auth/registerUser", async (payload, { rejectWithValue }) => {
  resetAuthRefreshState();
  try {
    return await registerRequest({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
      fullName: payload.fullName.trim(),
    });
  } catch (error: unknown) {
    return rejectWithValue(extractApiError(error));
  }
});

export const logoutUser = createAsyncThunk<
  void,
  void,
  { state: AuthRootSliceState }
>("auth/logoutUser", async (_, { getState }) => {
  const hadToken = Boolean(getState().auth.accessToken);
  try {
    if (hadToken) {
      await logoutRequest();
    }
  } catch {
    // Session is always cleared locally on explicit sign-out even if the network call fails.
  } finally {
    resetAuthRefreshState();
  }
});

function clearSessionFields(state: AuthState): void {
  state.status = "unauthenticated";
  state.user = null;
  state.accessToken = null;
  state.isSubmitting = false;
}

const authSlice = createSlice({
  name: "auth",
  initialState: initialAuthState,
  reducers: {
    accessTokenUpdated(state, action: PayloadAction<string>) {
      state.accessToken = action.payload;
    },
    sessionCleared(state) {
      clearSessionFields(state);
    },
    clearAuthError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(bootstrapSession.pending, (state) => {
        if (state.status !== "authenticated") {
          state.status = "checking";
        }
        state.error = null;
      })
      .addCase(bootstrapSession.fulfilled, (state, action) => {
        state.status = "authenticated";
        state.user = action.payload;
        state.error = null;
      })
      .addCase(bootstrapSession.rejected, (state) => {
        if (state.status !== "authenticated") {
          clearSessionFields(state);
        }
        state.error = null;
      })
      .addCase(loginUser.pending, (state) => {
        state.isSubmitting = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.status = "authenticated";
        state.user = action.payload.user;
        state.accessToken = action.payload.accessToken;
        state.isSubmitting = false;
        state.error = null;
      })
      .addCase(loginUser.rejected, (state, action) => {
        clearSessionFields(state);
        state.error = action.payload ?? extractApiError(action.error);
      })
      .addCase(registerUser.pending, (state) => {
        state.isSubmitting = true;
        state.error = null;
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.status = "authenticated";
        state.user = action.payload.user;
        state.accessToken = action.payload.accessToken;
        state.isSubmitting = false;
        state.error = null;
      })
      .addCase(registerUser.rejected, (state, action) => {
        clearSessionFields(state);
        state.error = action.payload ?? extractApiError(action.error);
      })
      .addCase(logoutUser.pending, (state) => {
        state.isSubmitting = true;
        state.error = null;
      })
      .addCase(logoutUser.fulfilled, (state) => {
        clearSessionFields(state);
        state.error = null;
      })
      .addCase(logoutUser.rejected, (state) => {
        clearSessionFields(state);
        state.error = null;
      });
  },
});

export const { accessTokenUpdated, sessionCleared, clearAuthError } =
  authSlice.actions;
export const authReducer = authSlice.reducer;

export const selectAuthState = (state: AuthRootSliceState) => state.auth;
export const selectCurrentUser = (state: AuthRootSliceState) => state.auth.user;
export const selectSessionStatus = (state: AuthRootSliceState) =>
  state.auth.status;
export const selectIsAuthenticated = (state: AuthRootSliceState) =>
  state.auth.status === "authenticated" && state.auth.user !== null;
export const selectAuthError = (state: AuthRootSliceState) => state.auth.error;
export const selectIsAuthSubmitting = (state: AuthRootSliceState) =>
  state.auth.isSubmitting;
