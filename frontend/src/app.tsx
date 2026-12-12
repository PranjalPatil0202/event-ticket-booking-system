import { Link, Navigate, Route, Routes } from "react-router-dom";
import { GuestOnly, RequireSession } from "./auth/route-access";
import { SessionProvider } from "./auth/session";
import { Layout } from "./components/layout";
import { buttonClass } from "./components/ui";
import { Account } from "./pages/account";
import { Admin } from "./pages/admin";
import { Bookings } from "./pages/bookings";
import { Dashboard } from "./pages/dashboard";

export function App() {
  return (
    <SessionProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route element={<RequireSession />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/bookings" element={<Bookings />} />
          </Route>
          <Route element={<RequireSession admin />}>
            <Route path="/admin" element={<Admin />} />
          </Route>
          <Route element={<GuestOnly />}>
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
