import { ArrowLeft, Eye, EyeOff, LoaderCircle, Shield, Ticket } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { login, register } from "../api/auth";
import { ApiError } from "../api/client";
import { readAccountFields, validateAccount, type FieldErrors } from "../auth/form-validation";
import { useSession } from "../auth/session";
import { AuthLayout } from "../components/auth-layout";
import { Button, ErrorMessage, Input } from "../components/ui";

function submissionMessage(error: unknown, isLogin: boolean) {
  if (!(error instanceof ApiError)) return "The request could not be completed. Try again.";
  if (error.status === 429 && error.retryAfter && /^\d+$/.test(error.retryAfter)) {
    const seconds = Number(error.retryAfter);
    return `Too many requests. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
  }
  if (!isLogin && error.outcomeUnknown) return "The registration outcome is unknown. Try signing in before submitting again.";
  return error.message;
}

export function Account({ mode, admin = false }: { mode: "login" | "register"; admin?: boolean }) {
  const isLogin = mode === "login";
  const title = isLogin ? "Sign in" : "Create an account";
  const navigate = useNavigate();
  const { state } = useLocation();
  const { expired, start } = useSession();
  const formRef = useRef<HTMLFormElement>(null);
  const attempt = useRef<AbortController | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const notice = state?.notice ?? (expired && isLogin ? "Your session expired. Sign in again." : undefined);

  useEffect(() => {
    if (Object.keys(errors).length > 0) formRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
  }, [errors]);

  useEffect(() => () => attempt.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (attempt.current) return;

    const fields = readAccountFields(event.currentTarget);
    const validation = validateAccount(fields, mode);
    setErrors(validation);
    setSubmitError(undefined);
    if (Object.keys(validation).length > 0) return;

    const controller = new AbortController();
    attempt.current = controller;
    setPending(true);
    const { name, email, password } = fields;
    try {
      if (isLogin) {
        const session = await login({ email, password }, controller.signal);
        if (!controller.signal.aborted) start(session);
      } else {
        await register({ name, email, password }, controller.signal);
        if (!controller.signal.aborted) {
          navigate("/login", { replace: true, state: { email, notice: "Account created. Sign in to continue." } });
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) setSubmitError(submissionMessage(error, isLogin));
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <AuthLayout admin={admin}>
      <section className="account-card">
      <Link className="auth-back" to="/"><ArrowLeft aria-hidden="true" size={17} />Back</Link>
      <span className={admin ? "auth-role auth-role--admin" : "auth-role"}>{admin ? <Shield size={14} aria-hidden="true" /> : <Ticket size={14} aria-hidden="true" />}{admin ? "Admin portal" : "Attendee"}</span>
      <h1 className="section-title">{admin ? "Admin sign in" : title}</h1>
      <p className="muted">{admin ? "Manage events and seat inventory." : isLogin ? "Sign in to book tickets and manage your bookings." : "Create an attendee account to book your next event."}</p>
      {typeof notice === "string" && <p className="account-notice" role="status">{notice}</p>}
      <form ref={formRef} className="account-form" onSubmit={submit} noValidate aria-busy={pending}>
        {submitError && <ErrorMessage>{submitError}</ErrorMessage>}
        <fieldset disabled={pending} className="grid gap-4">
          {!isLogin && <Input label="Name" name="name" autoComplete="name" placeholder="Your name" error={errors.name} required />}
          <Input label="Email" name="email" type="email" autoComplete="email" placeholder="you@example.com"
            defaultValue={isLogin && typeof state?.email === "string" ? state.email : undefined} error={errors.email} required />
          <div className="password-field">
            <Input label="Password" name="password" type={showPassword ? "text" : "password"} autoComplete={isLogin ? "current-password" : "new-password"}
              aria-describedby={isLogin ? undefined : "password-requirements"} error={errors.password} required />
            <Button variant="quiet" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</Button>
          </div>
          {!isLogin && <>
            <p id="password-requirements" className="field-hint">Use at least eight characters and at most 72 UTF-8 bytes.</p>
            <Input label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password"
              error={errors.confirmPassword} required />
          </>}
          <Button type="submit">
            {pending && <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" />}
            {pending ? (isLogin ? "Signing in…" : "Creating account…") : title}
          </Button>
        </fieldset>
      </form>
      {!admin && <p className="muted">{isLogin ? "New to Eventora?" : "Already have an account?"}{" "}
        <Link className="text-link" to={isLogin ? "/register" : "/login"}>{isLogin ? "Create an account" : "Sign in"}</Link>
      </p>}
      {isLogin ? <Link className="auth-switch" to={admin ? "/login" : "/admin/login"}>
        {admin ? "Attendee login" : "Running events? Go to admin login"}
      </Link> : <p className="auth-switch">Admin accounts are provisioned separately.</p>}
      </section>
    </AuthLayout>
  );
}
