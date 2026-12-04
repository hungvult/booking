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
  registerUser,
  selectAuthError,
  selectCurrentUser,
  selectIsAuthSubmitting,
  selectSessionStatus,
} from "./authSlice";
import {
  readSafeRedirectFromState,
  resolveRoleHomePath,
  validateRegisterInput,
} from "./authUtils";
import type { RegisterFieldErrors } from "./authUtils";

export function RegisterPage() {
  const dispatch = useAppDispatch();
  const location = useLocation();
  const status = useAppSelector(selectSessionStatus);
  const currentUser = useAppSelector(selectCurrentUser);
  const apiError = useAppSelector(selectAuthError);
  const isSubmitting = useAppSelector(selectIsAuthSubmitting);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});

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
    const validationErrors = validateRegisterInput({
      fullName,
      email,
      password,
    });
    setFieldErrors(validationErrors);
    if (
      validationErrors.fullName ||
      validationErrors.email ||
      validationErrors.password
    ) {
      return;
    }

    void dispatch(registerUser({ fullName, email, password }));
  };

  return (
    <AuthFormShell
      title="Create a customer account"
      subtitle="Self-registration provisions standard Customer booking access."
      error={apiError}
      submitLabel="Create account"
      submittingLabel="Creating account..."
      isSubmitting={isSubmitting}
      isCheckingSession={status === "checking"}
      onSubmit={handleSubmit}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Already have an account?</span>
          <Link
            to="/login"
            state={location.state}
            className="font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline"
          >
            Sign in
          </Link>
        </div>
      }
    >
      <AuthTextField
        id="register-full-name"
        label="Full name"
        type="text"
        value={fullName}
        autoComplete="name"
        placeholder="Alex Nguyen"
        error={fieldErrors.fullName}
        onChange={(value) => {
          setFullName(value);
          if (fieldErrors.fullName) {
            setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
          }
        }}
      />

      <AuthTextField
        id="register-email"
        label="Email address"
        type="email"
        value={email}
        autoComplete="email"
        placeholder="alex@booking.local"
        error={fieldErrors.email}
        onChange={(value) => {
          setEmail(value);
          if (fieldErrors.email) {
            setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }
        }}
      />

      <AuthPasswordField
        id="register-password"
        label="Password"
        value={password}
        autoComplete="new-password"
        helperText="Minimum 8 characters, maximum 72 UTF-8 bytes."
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
