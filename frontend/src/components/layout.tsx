import { Compass, Ticket, TicketCheck } from "lucide-react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { ServiceStatus } from "./service-status";
import { Button, buttonClass } from "./ui";
import { useSession } from "../auth/session";

function Brand() {
  return <Link className="brand" to="/dashboard"><span aria-hidden="true"><Ticket size={20} /></span>Encore</Link>;
}

export function Layout() {
  const { session, signOut } = useSession();
  const navigate = useNavigate();
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header">
        <div className="container header-content">
          <Brand />
          <nav className="primary-nav" aria-label="Main navigation">
            <NavLink to="/dashboard"><Compass size={17} aria-hidden="true" />Discover</NavLink>
            <NavLink to="/bookings"><TicketCheck size={17} aria-hidden="true" />My bookings</NavLink>
          </nav>
          <div className="account-nav">
            {session ? <Button variant="secondary" onClick={() => { signOut(); navigate("/login", { replace: true }); }}>
              Sign out
            </Button> : <>
              <Link className={buttonClass("quiet")} to="/login">Sign in</Link>
              <Link className={buttonClass()} to="/register">Create account</Link>
            </>}
          </div>
        </div>
      </header>
      <main className="container main-content" id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-content">
          <Brand />
          <ServiceStatus />
          <Link to="/admin">Admin dashboard</Link>
        </div>
      </footer>
    </>
  );
}
