import { Link, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/layout";
import { buttonClass } from "./components/ui";
import { Account } from "./pages/account";
import { Admin } from "./pages/admin";
import { Bookings } from "./pages/bookings";
import { Dashboard } from "./pages/dashboard";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/bookings" element={<Bookings />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/login" element={<Account mode="login" />} />
        <Route path="/register" element={<Account mode="register" />} />
        <Route path="*" element={
          <section className="not-found">
            <h1 className="page-title">Page not found</h1>
            <Link to="/dashboard" className={buttonClass()}>Back to events</Link>
          </section>
        } />
      </Route>
    </Routes>
  );
}
