import { useAuth } from "../../auth/AuthContext";
import { adminHomePath } from "../../auth/homePath";
import { Navigate } from "../../routing/navigation";

/** `/admin` → the panel's start page for the signed-in staff member. */
export function AdminHomeRedirect() {
  const { permissions } = useAuth();
  return <Navigate to={adminHomePath(permissions)} replace />;
}
