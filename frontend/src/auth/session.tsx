import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ApiError } from "../api/client";
import type { LoginResponse, Role } from "../api/contracts";

interface Session extends LoginResponse {
  expiresAt: number;
}

interface SessionContextValue {
  session: Session | null;
  expired: boolean;
  start: (response: LoginResponse) => void;
  signOut: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function dashboardPath(role: Role) {
  return role === "ADMIN" ? "/admin" : "/dashboard";
}

function expiry(response: LoginResponse): number {
  try {
    const parts = response.token.split(".");
    if (parts.length !== 3 || parts.some((part) => !part)) throw new Error();
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(payload));
    const expiresAt = Number(claims.exp) * 1000;
    if (typeof claims.exp !== "number" || !Number.isSafeInteger(expiresAt) ||
        expiresAt <= Date.now() || claims.sub !== response.user.id ||
        claims.role !== response.user.role || !["USER", "ADMIN"].includes(claims.role)) {
      throw new Error();
    }
    return expiresAt;
  } catch {
    throw new ApiError("The server returned an invalid session. Sign in again.");
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [{ session, expired }, setState] = useState<{ session: Session | null; expired: boolean }>({
    session: null, expired: false,
  });

  useEffect(() => {
    if (!session) return;
    const expireIfDue = () => {
      if (Date.now() >= session.expiresAt) {
        setState((state) => state.session === session ? { session: null, expired: true } : state);
      }
    };
    const timer = window.setTimeout(expireIfDue, Math.max(0, session.expiresAt - Date.now()));
    window.addEventListener("focus", expireIfDue);
    document.addEventListener("visibilitychange", expireIfDue);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", expireIfDue);
      document.removeEventListener("visibilitychange", expireIfDue);
    };
  }, [session]);

  function start(response: LoginResponse) {
    setState({ session: { ...response, expiresAt: expiry(response) }, expired: false });
  }

  function signOut() {
    setState({ session: null, expired: false });
  }

  return <SessionContext.Provider value={{ session, expired, start, signOut }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("SessionProvider is required");
  return context;
}
