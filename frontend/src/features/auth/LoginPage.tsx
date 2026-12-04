import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import {
  AuthFormShell,
  AuthPasswordField,
  AuthTextField,
} from "./AuthFormShell";
import {
  clearAuthError,
  loginUser,
  selectAuthError,
  selectCurrentUser,
  selectIsAuthSubmitting,
  selectSessionStatus,
} from "./authSlice";
import {
  readSafeRedirectFromState,
  resolveRoleHomePath,
  validateLoginInput,
} from "./authUtils";
import type { LoginFieldErrors } from "./authUtils";

export function LoginPage() {
  const dispatch = useAppDispatch();
  const location = useLocation();
  const status = useAppSelector(selectSessionStatus);
  const currentUser = useAppSelector(selectCurrentUser);
  const apiError = useAppSelector(selectAuthError);
  const isSubmitting = useAppSelector(selectIsAuthSubmitting);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});

  useEffect(() => {
    dispatch(clearAuthError());
    return () => {
      dispatch(clearAuthError());
    };
  }, [dispatch]);

  if (status === "authenticated" && currentUser) {
    const destination =
      readSafeRedirectFromState(location.state) ??
      resolveRoleHomePath(currentUser.role, currentUser.permissions);
    return <Navigate to={destination} replace />;
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validateLoginInput({ email, password });
    setFieldErrors(validationErrors);
    if (validationErrors.email || validationErrors.password) {
      return;
    }

    void dispatch(loginUser({ email, password }));
  };

  return (
    <AuthFormShell
      title="Sign in to Booking"
      subtitle="Enter your account credentials to open your workspace."
      error={apiError}
      submitLabel="Sign in"
      submittingLabel="Signing in..."
      isSubmitting={isSubmitting}
      isCheckingSession={status === "checking"}
      onSubmit={handleSubmit}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>New to Booking?</span>
          <Link
            to="/register"
            state={location.state}
            className="font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline"
          >
            Create customer account
          </Link>
        </div>
      }
    >
      <AuthTextField
        id="login-email"
        label="Email address"
        type="email"
        value={email}
        autoComplete="email"
        placeholder="name@booking.local"
        error={fieldErrors.email}
        onChange={(value) => {
          setEmail(value);
          if (fieldErrors.email) {
            setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }
        }}
      />

      <AuthPasswordField
        id="login-password"
        label="Password"
        value={password}
        autoComplete="current-password"
        error={fieldErrors.password}
        onChange={(value) => {
          setPassword(value);
          if (fieldErrors.password) {
            setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }
        }}
      />
    </AuthFormShell>
  );
}
