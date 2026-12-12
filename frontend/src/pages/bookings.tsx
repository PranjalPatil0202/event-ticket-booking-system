import { TicketCheck } from "lucide-react";
import { EmptyState } from "../components/ui";

export function Bookings() {
  return (
    <>
      <h1 className="page-title">My bookings</h1>
      <EmptyState icon={<TicketCheck size={28} />} title="Your tickets"
        description="Booking history will be available here when ticket booking is connected." />
    </>
  );
}
