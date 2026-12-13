import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import { ApiError, request, type RequestOptions } from "../api/client";
import { clearMutationIntents } from "../api/mutation-intent";
import type { LoginResponse, Role } from "../api/contracts";

interface Session extends LoginResponse {
  expiresAt: number;
}

type AuthenticatedRequest = <T>(path: `/${string}`, options?: Omit<RequestOptions, "token">) => Promise<T>;

interface SessionContextValue {
  authenticatedRequest: AuthenticatedRequest;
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

  const authenticatedRequest: AuthenticatedRequest = useCallback(async <T,>(path: `/${string}`, options?: Omit<RequestOptions, "token">) => {
    const expire = () => {
      setState((state) => state.session === session ? { session: null, expired: true } : state);
    };
    if (!session || session.expiresAt <= Date.now()) {
      expire();
      throw new ApiError("Your session expired. Sign in again.", 401);
    }
    try {
      return await request<T>(path, { ...options, token: session.token });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && !options?.signal?.aborted) expire();
      throw error;
    }
  }, [session]);

  function start(response: LoginResponse) {
    clearMutationIntents();
    setState({ session: { ...response, expiresAt: expiry(response) }, expired: false });
  }

  function signOut() {
    clearMutationIntents();
    setState({ session: null, expired: false });
  }

  return <SessionContext.Provider value={{ session, expired, start, signOut, authenticatedRequest }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("SessionProvider is required");
  return context;
}
