import { ShieldCheck } from "lucide-react";
import { EmptyState } from "../components/ui";

export function Admin() {
  return (
    <>
      <h1 className="page-title">Admin dashboard</h1>
      <EmptyState icon={<ShieldCheck size={28} />} title="Event management"
        description="Event and inventory tools will be available here when admin management is connected." />
    </>
  );
}
