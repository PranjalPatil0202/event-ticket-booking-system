import { ArrowRight, CalendarDays } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, Dialog, EmptyState, buttonClass } from "../components/ui";

export function Dashboard() {
  const [guideOpen, setGuideOpen] = useState(false);

  return (
    <>
      <section className="hero" aria-labelledby="dashboard-title">
        <div className="hero-content">
          <h1 id="dashboard-title">Discover <span>events</span></h1>
          <p>Find your next live experience, from the front row to your favorite local venue.</p>
          <div className="flex flex-wrap items-center gap-3">
            <a className={buttonClass()} href="#upcoming">Explore events <ArrowRight size={17} aria-hidden="true" /></a>
            <Button variant="secondary" onClick={() => setGuideOpen(true)}>How it works</Button>
          </div>
        </div>
      </section>
      <section className="upcoming" id="upcoming" aria-labelledby="upcoming-title">
        <h2 id="upcoming-title" className="section-title">Upcoming events</h2>
        <EmptyState
          icon={<CalendarDays size={29} />}
          title="Sign in to browse events"
          description="Use an account to discover upcoming events and keep your tickets in one place."
        >
          <Link className={buttonClass("secondary")} to="/login">Sign in to continue <ArrowRight size={16} aria-hidden="true" /></Link>
        </EmptyState>
      </section>
      {guideOpen && (
        <Dialog title="How Encore works" onClose={() => setGuideOpen(false)}>
          <ol className="guide-list">
            <li>Sign in or create an account.</li>
            <li>Browse upcoming events and choose how many tickets you need.</li>
            <li>Find your tickets and cancellations in My bookings.</li>
          </ol>
        </Dialog>
      )}
    </>
  );
}
