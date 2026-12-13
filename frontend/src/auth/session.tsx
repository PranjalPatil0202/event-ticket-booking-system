import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import { clearEventDrafts } from "../admin/event-drafts";
import { ApiError, request, type RequestOptions } from "../api/client";
import { clearMutationIntents } from "../api/mutation-intent";
import type { LoginResponse, Role } from "../api/contracts";
import { readTabData, removeTabData, writeTabData } from "./tab-storage";

const sessionKey = "eventora.session.v1";

interface Session extends LoginResponse {
  expiresAt: number;
}

interface SessionState {
  session: Session | null;
  expired: boolean;
  loginRole?: Role;
}

type AuthenticatedRequest = <T>(path: `/${string}`, options?: Omit<RequestOptions, "token">) => Promise<T>;

interface SessionContextValue extends SessionState {
  authenticatedRequest: AuthenticatedRequest;
  start: (response: LoginResponse) => void;
  signOut: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function dashboardPath(role: Role) {
  return role === "ADMIN" ? "/admin" : "/dashboard";
}

export function loginPath(role?: Role) {
  return role === "ADMIN" ? "/admin/login" : "/login";
}

function expiry(response: LoginResponse): number {
  try {
    const parts = response.token.split(".");
    if (parts.length !== 3 || parts.some((part) => !part)) throw new Error();
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(payload));
    const expiresAt = Number(claims.exp) * 1000;
    if (typeof claims.exp !== "number" || !Number.isSafeInteger(expiresAt) ||
        claims.sub !== response.user.id || claims.role !== response.user.role ||
        !["USER", "ADMIN"].includes(claims.role)) throw new Error();
    return expiresAt;
  } catch {
    throw new ApiError("The server returned an invalid session. Sign in again.");
  }
}

function safeUser({ id, name, email, role }: LoginResponse["user"]): LoginResponse["user"] {
  return { id, name, email, role };
}

function restoreSession(): SessionState {
  const saved = readTabData(sessionKey) as Partial<LoginResponse> | null;
  const user = saved?.user;
  if (typeof saved?.token !== "string" || !user || typeof user.id !== "string" ||
      typeof user.name !== "string" || typeof user.email !== "string" ||
      (user.role !== "USER" && user.role !== "ADMIN")) return { session: null, expired: false };

  try {
    const data = { token: saved.token, user: safeUser(user) };
    const expiresAt = expiry(data);
    return expiresAt > Date.now()
      ? { session: { ...data, expiresAt }, expired: false }
      : { session: null, expired: true, loginRole: data.user.role };
  } catch {
    return { session: null, expired: false };
  }
}

function clearSessionData() {
  removeTabData(sessionKey);
  clearEventDrafts();
  clearMutationIntents();
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(restoreSession);
  const { session } = state;

  useEffect(() => {
    if (!session) {
      clearSessionData();
      return;
    }
    const expireIfDue = () => {
      if (Date.now() >= session.expiresAt) {
        setState((current) => current.session === session
          ? { session: null, expired: true, loginRole: session.user.role }
          : current);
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
      setState((current) => current.session === session
        ? { session: null, expired: true, loginRole: session?.user.role ?? current.loginRole }
        : current);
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
    const expiresAt = expiry(response);
    if (expiresAt <= Date.now()) throw new ApiError("The server returned an invalid session. Sign in again.");
    const data = { token: response.token, user: safeUser(response.user) };
    if (session?.user.id !== data.user.id) clearEventDrafts();
    clearMutationIntents();
    writeTabData(sessionKey, data);
    setState({ session: { ...data, expiresAt }, expired: false });
  }

  function signOut() {
    clearSessionData();
    setState({ session: null, expired: false, loginRole: session?.user.role });
  }

  return <SessionContext.Provider value={{ ...state, start, signOut, authenticatedRequest }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("SessionProvider is required");
  return context;
}
