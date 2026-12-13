import { CalendarDays, Compass, LayoutDashboard, LogOut, Menu, Plus, Search, TicketCheck, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { dashboardPath, loginPath, useSession } from "../auth/session";
import { Brand } from "./eventora-brand";
import { ServiceStatus } from "./service-status";
import { Button, Dialog } from "./ui";

function PortalNavigation({ admin, includeAttendeeLinks = !admin, onNavigate }: {
  admin: boolean;
  includeAttendeeLinks?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav className="portal-nav" aria-label="Main navigation">
      {admin && <>
        <NavLink end to="/admin" onClick={onNavigate}><LayoutDashboard aria-hidden="true" />Admin dashboard</NavLink>
        <NavLink end to="/admin/events" onClick={onNavigate}><CalendarDays aria-hidden="true" />Manage events</NavLink>
        <NavLink to="/admin/events/new" onClick={onNavigate}><Plus aria-hidden="true" />Create event</NavLink>
        <NavLink to="/admin/seats" onClick={onNavigate}><TicketCheck aria-hidden="true" />Manage seats</NavLink>
      </>}
      {includeAttendeeLinks && <>
        <NavLink to="/dashboard" onClick={onNavigate}><LayoutDashboard aria-hidden="true" />Discover</NavLink>
        <NavLink to="/events" onClick={onNavigate}><Compass aria-hidden="true" />Explore events</NavLink>
        <NavLink to="/bookings" onClick={onNavigate}><TicketCheck aria-hidden="true" />My bookings</NavLink>
      </>}
      <NavLink to="/account" onClick={onNavigate}><UserRound aria-hidden="true" />My account</NavLink>
    </nav>
  );
}

export function Layout() {
  const { session, signOut } = useSession();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [drawer, setDrawer] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const restoreMenuFocus = useRef(false);
  const user = session?.user;
  const admin = user?.role === "ADMIN";
  const adminArea = admin && pathname.startsWith("/admin");
  const searchKey = adminArea ? "q" : "name";

  useEffect(() => {
    if (!drawer && restoreMenuFocus.current) {
      restoreMenuFocus.current = false;
      menu.current?.focus();
    }
  }, [drawer]);

  function closeDrawer() {
    restoreMenuFocus.current = true;
    setDrawer(false);
  }

  function logout() {
    setDrawer(false);
    signOut();
    navigate(loginPath(user?.role), { replace: true });
  }

  function searchEvents(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("eventSearch") ?? "").trim();
    const query = value ? "?" + new URLSearchParams({ [searchKey]: value }) : "";
    navigate((adminArea ? "/admin/events" : "/events") + query);
  }

  function signOutButton() {
    return <Button variant="quiet" className="portal-logout" onClick={logout}><LogOut size={18} aria-hidden="true" />Sign out</Button>;
  }

  if (!user) {
    const authScreen = ["/", "/login", "/register", "/admin/login"].includes(pathname);
    return (
      <>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <main id="main-content" tabIndex={-1} className={authScreen ? undefined : "container main-content"}><Outlet /></main>
        <footer className="site-footer"><div className="container footer-content">
          <ServiceStatus /><Link to="/admin">Admin dashboard</Link>
        </div></footer>
      </>
    );
  }

  const initials = user.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const profile = <span className="portal-user"><span className="portal-avatar" aria-hidden="true">{initials}</span>
    <span><strong>{user.name}</strong><small>{user.email}</small></span></span>;

  return (
    <div className="portal-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="portal-sidebar">
        <div className="portal-sidebar-brand"><Brand to={dashboardPath(user.role)} />
          {admin && <span className="admin-badge">Admin workspace</span>}
        </div>
        <PortalNavigation admin={admin} />
        <div className="portal-sidebar-bottom">{profile}{signOutButton()}</div>
      </aside>
      <div className="portal-main">
        <header className="portal-topbar">
          <div className="portal-mobile-brand">
            <Button ref={menu} variant="secondary" aria-label="Open navigation" aria-expanded={drawer}
              aria-haspopup="dialog" onClick={() => setDrawer(true)}><Menu size={21} aria-hidden="true" /></Button>
            <Brand to={dashboardPath(user.role)} />
          </div>
          <form className="portal-search" key={pathname + search} onSubmit={searchEvents} role="search">
            <input type="search" name="eventSearch" defaultValue={new URLSearchParams(search).get(searchKey) ?? ""}
              aria-label={adminArea ? "Search events by name or code" : "Search events"}
              placeholder={adminArea ? "Search by event name or code" : "Search events by name"} />
            <Button variant="quiet" type="submit" aria-label="Submit event search"><Search size={19} aria-hidden="true" /></Button>
          </form>
          <Link className="portal-account-link" to="/account" aria-label="Account details">{profile}</Link>
        </header>
        <main className="container main-content" id="main-content" tabIndex={-1}><Outlet /></main>
        <footer className="site-footer"><div className="container footer-content">
          <ServiceStatus />{!admin && <Link to="/admin">Admin dashboard</Link>}
        </div></footer>
      </div>
      {drawer && <Dialog title="Navigation" onClose={closeDrawer} className="portal-drawer"
        onKeyDown={(event) => {
          if (event.key === "Escape") { event.preventDefault(); closeDrawer(); }
        }}>
        <PortalNavigation admin={admin} includeAttendeeLinks onNavigate={closeDrawer} />
        {signOutButton()}
      </Dialog>}
    </div>
  );
}
