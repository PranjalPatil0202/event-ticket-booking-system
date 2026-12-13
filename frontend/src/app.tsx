import { Link, Route, Routes, useSearchParams } from "react-router-dom";
import { GuestOnly, RequireSession } from "./auth/route-access";
import { SessionProvider } from "./auth/session";
import { Layout } from "./components/layout";
import { buttonClass } from "./components/ui";
import { Account } from "./pages/account";
import { Admin } from "./pages/admin";
import { Bookings } from "./pages/bookings";
import { Dashboard } from "./pages/dashboard";
import { Profile } from "./pages/profile";
import { Welcome } from "./pages/welcome";

function Explore() {
  const [params] = useSearchParams();
  const name = params.get("name")?.trim() ?? "";
  return <Dashboard key={name} explore initialName={name} />;
}

export function App() {
  return (
    <SessionProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route element={<RequireSession />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/events" element={<Explore />} />
            <Route path="/events/:eventId" element={<Dashboard explore />} />
            <Route path="/account" element={<Profile />} />
            <Route path="/bookings" element={<Bookings />} />
          </Route>
          <Route element={<RequireSession admin />}>
            <Route path="/admin" element={<Admin key="overview" />} />
            <Route path="/admin/events" element={<Admin key="manage" />} />
            <Route path="/admin/events/new" element={<Admin key="create" />} />
            <Route path="/admin/seats" element={<Admin key="seats" />} />
          </Route>
          <Route element={<GuestOnly />}>
            <Route index element={<Welcome />} />
            <Route path="/admin/login" element={<Account key="admin-login" mode="login" admin />} />
            <Route path="/login" element={<Account key="login" mode="login" />} />
            <Route path="/register" element={<Account key="register" mode="register" />} />
          </Route>
          <Route path="*" element={
            <section className="not-found">
              <h1 className="page-title">Page not found</h1>
              <Link to="/dashboard" className={buttonClass()}>Back to events</Link>
            </section>
          } />
        </Route>
      </Routes>
    </SessionProvider>
  );
}
