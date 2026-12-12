import { TicketCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, buttonClass } from "../components/ui";

export function Bookings() {
  return (
    <>
      <h1 className="page-title">My bookings</h1>
      <EmptyState icon={<TicketCheck size={28} />} title="Sign in to view your tickets"
        description="Your confirmed and cancelled bookings will appear here.">
        <Link className={buttonClass()} to="/login">Sign in</Link>
      </EmptyState>
    </>
  );
}
