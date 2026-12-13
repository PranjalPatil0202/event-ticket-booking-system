import { ChevronRight, Shield, Ticket } from "lucide-react";
import { Link } from "react-router-dom";
import { AuthLayout } from "../components/auth-layout";

export function Welcome() {
  return (
    <AuthLayout>
      <section className="account-card welcome-card">
        <p className="auth-role">Welcome to Eventora</p>
        <h1 className="section-title">How would you like to continue?</h1>
        <p className="muted">Find your next event or manage your event catalogue.</p>
        <div className="portal-choices">
          <Link to="/login" className="portal-choice">
            <span className="portal-icon"><Ticket aria-hidden="true" size={21} /></span>
            <span><strong>Attendee login</strong><small>Find events, book tickets and manage your bookings.</small></span>
            <ChevronRight aria-hidden="true" size={19} />
          </Link>
          <Link to="/admin/login" className="portal-choice portal-choice--admin">
            <span className="portal-icon"><Shield aria-hidden="true" size={21} /></span>
            <span><strong>Admin login</strong><small>Create events, update details and manage seats.</small></span>
            <ChevronRight aria-hidden="true" size={19} />
          </Link>
        </div>
        <p className="muted">New to Eventora? <Link className="text-link" to="/register">Create an attendee account</Link></p>
      </section>
    </AuthLayout>
  );
}
