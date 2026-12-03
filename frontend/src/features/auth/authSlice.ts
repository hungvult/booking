import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import { beginLogoutSession, resetAuthRefreshState } from "../../api/client";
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
  activeBootstrapRequestId?: string | null;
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
  activeBootstrapRequestId: null,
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
    const rotatedToken = await beginLogoutSession();
    const effectiveToken = rotatedToken ?? getState().auth.accessToken;
    if (hadToken || effectiveToken) {
      await logoutRequest(effectiveToken);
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
  state.activeBootstrapRequestId = null;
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
      .addCase(bootstrapSession.pending, (state, action) => {
        if (state.status !== "authenticated") {
          state.status = "checking";
          state.activeBootstrapRequestId = action.meta.requestId;
        }
        state.error = null;
      })
      .addCase(bootstrapSession.fulfilled, (state, action) => {
        if (state.activeBootstrapRequestId !== action.meta.requestId) {
          return;
        }
        state.activeBootstrapRequestId = null;
        state.status = "authenticated";
        state.user = action.payload;
        state.error = null;
      })
      .addCase(bootstrapSession.rejected, (state, action) => {
        if (state.activeBootstrapRequestId !== action.meta.requestId) {
          return;
        }
        if (state.status !== "authenticated") {
          clearSessionFields(state);
        } else {
          state.activeBootstrapRequestId = null;
        }
        state.error = null;
      })
      .addCase(loginUser.pending, (state) => {
        state.activeBootstrapRequestId = null;
        state.isSubmitting = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.activeBootstrapRequestId = null;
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
        state.activeBootstrapRequestId = null;
        state.isSubmitting = true;
        state.error = null;
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.activeBootstrapRequestId = null;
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
        state.activeBootstrapRequestId = null;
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

export const selectCurrentUser = (state: AuthRootSliceState) => state.auth.user;
export const selectSessionStatus = (state: AuthRootSliceState) =>
  state.auth.status;
export const selectIsAuthenticated = (state: AuthRootSliceState) =>
  state.auth.status === "authenticated" && state.auth.user !== null;
export const selectAuthError = (state: AuthRootSliceState) => state.auth.error;
export const selectIsAuthSubmitting = (state: AuthRootSliceState) =>
  state.auth.isSubmitting;
