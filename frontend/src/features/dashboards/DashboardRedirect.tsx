import { Navigate } from "react-router-dom";
import { useAppSelector } from "../../app/hooks";
import { selectCurrentUser } from "../auth/authSlice";
import { resolveRoleHomePath } from "../auth/authUtils";

/** Resolves /dashboard to the active user's role/permission home route cleanly. */
export function DashboardRedirect() {
  const currentUser = useAppSelector(selectCurrentUser);
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  const destination = resolveRoleHomePath(
    currentUser.role,
    currentUser.permissions,
  );
  return <Navigate to={destination} replace />;
}
