import type { ReactNode } from "react";
import { Brand, eventoraAsset } from "./eventora-brand";

export function AuthLayout({ admin = false, children }: { admin?: boolean; children: ReactNode }) {
  const suffix = admin ? "-admin" : "";
  return (
    <div className={`auth-layout${admin ? " auth-layout--admin" : ""}`}>
      <div className="auth-art" style={{ backgroundImage: `url("${eventoraAsset(`illustrations/crowd-background${suffix}.svg`)}")` }}>
        <Brand light />
        <img className="auth-tickets" src={eventoraAsset(`illustrations/floating-tickets${suffix}.svg`)} alt="" />
        <div className="auth-tagline">
          <p>{admin ? <>Run every event<br />from one place.</> : <>Discover. Book.<br />Experience.</>}</p>
          <span>{admin ? "Create events, update details and keep seat inventory in check." : "Concerts, conferences, sports and theatre, booked in a few taps."}</span>
        </div>
      </div>
      <div className="auth-content">{children}</div>
    </div>
  );
}
