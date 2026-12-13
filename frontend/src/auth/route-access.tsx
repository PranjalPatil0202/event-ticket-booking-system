import { Link, Navigate, Outlet } from "react-router-dom";
import { buttonClass } from "../components/ui";
import { dashboardPath, loginPath, useSession } from "./session";

export function RequireSession({ admin = false }: { admin?: boolean }) {
  const { session, expired, loginRole } = useSession();
  if (!session) {
    return <Navigate to={loginPath(loginRole)} replace state={expired ? undefined : { notice: "Sign in to continue." }} />;
  }
  if (admin && session.user.role !== "ADMIN") {
    return (
      <section className="not-found">
        <h1 className="page-title">Access denied</h1>
        <p className="muted mb-4">This page requires an administrator account.</p>
        <Link to={dashboardPath(session.user.role)} className={buttonClass()}>Back to dashboard</Link>
      </section>
    );
  }
  return <Outlet />;
}

export function GuestOnly() {
  const { session } = useSession();
  return session ? <Navigate to={dashboardPath(session.user.role)} replace /> : <Outlet />;
}
