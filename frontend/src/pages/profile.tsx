import { Mail, Shield, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { loginPath, useSession } from "../auth/session";
import { useBookingHistory } from "../bookings/use-booking-history";
import { Button, Card, ErrorMessage, Loading } from "../components/ui";

export function Profile() {
  const { session, signOut } = useSession();
  const navigate = useNavigate();
  const { bookings, loading, error, refresh } = useBookingHistory();
  if (!session) return null;

  const { name, email, role } = session.user;
  const roleLabel = role === "ADMIN" ? "Administrator" : "Attendee";
  const cancelled = bookings.filter(({ status }) => status === "CANCELLED").length;
  const upcoming = bookings.filter(({ status, event }) => status === "CONFIRMED" && Date.parse(event.dateTime) > Date.now()).length;

  return (
    <>
      <header className="portal-heading">
        <h1 className="page-title">My account</h1>
        <p className="muted">Your profile and account details.</p>
      </header>
      <div className="profile-grid">
        <Card className="profile-card">
          <span className="portal-avatar portal-avatar--large" aria-hidden="true">{name.trim().slice(0, 1).toUpperCase()}</span>
          <h2>{name}</h2>
          <p className="muted">{email}</p>
          <span className="auth-role">{roleLabel}</span>
          <Button variant="secondary" onClick={() => { signOut(); navigate(loginPath(role), { replace: true }); }}>Log out</Button>
        </Card>
        <div className="profile-details">
          <Card className="profile-info">
            <h2>Account information</h2>
            <dl>
              <div><UserRound size={20} aria-hidden="true" /><dt>Full name</dt><dd>{name}</dd></div>
              <div><Mail size={20} aria-hidden="true" /><dt>Email address</dt><dd>{email}</dd></div>
              <div><Shield size={20} aria-hidden="true" /><dt>Account role</dt><dd>{roleLabel}</dd></div>
            </dl>
          </Card>
          <Card className="profile-info">
            <h2>Your activity</h2>
            {loading ? <Loading label="Loading activity…" /> :
              error ? <><ErrorMessage>{error}</ErrorMessage><Button variant="secondary" onClick={refresh}>Try again</Button></> :
                <dl className="profile-stats">
                  <div><dt>Total bookings</dt><dd>{bookings.length}</dd></div>
                  <div><dt>Upcoming</dt><dd>{upcoming}</dd></div>
                  <div><dt>Cancelled</dt><dd>{cancelled}</dd></div>
                </dl>}
          </Card>
        </div>
      </div>
    </>
  );
}
