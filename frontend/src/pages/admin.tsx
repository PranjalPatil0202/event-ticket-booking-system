import { ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, buttonClass } from "../components/ui";

export function Admin() {
  return (
    <>
      <h1 className="page-title">Admin dashboard</h1>
      <EmptyState icon={<ShieldCheck size={28} />} title="Administrator access"
        description="Event and inventory management requires an administrator account.">
        <Link className={buttonClass()} to="/login">Sign in</Link>
      </EmptyState>
    </>
  );
}
