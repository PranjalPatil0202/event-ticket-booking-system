import { KeyRound, LoaderCircle, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { login, register } from "../api/auth";
import { ApiError } from "../api/client";
import { readAccountFields, validateAccount, type FieldErrors } from "../auth/form-validation";
import { useSession } from "../auth/session";
import { Button, Card, ErrorMessage, Input } from "../components/ui";

function submissionMessage(error: unknown, isLogin: boolean) {
  if (!(error instanceof ApiError)) return "The request could not be completed. Try again.";
  if (error.status === 429 && error.retryAfter && /^\d+$/.test(error.retryAfter)) {
    const seconds = Number(error.retryAfter);
    return `Too many requests. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
  }
  if (!isLogin && error.outcomeUnknown) return "The registration outcome is unknown. Try signing in before submitting again.";
  return error.message;
}

export function Account({ mode }: { mode: "login" | "register" }) {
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
    <Card className="account-card">
      <span className="illustration" aria-hidden="true">{isLogin ? <KeyRound size={24} /> : <UserRound size={24} />}</span>
      <h1 className="section-title">{title}</h1>
      {typeof notice === "string" && <p className="account-notice" role="status">{notice}</p>}
      <form ref={formRef} className="account-form" onSubmit={submit} noValidate aria-busy={pending}>
        {submitError && <ErrorMessage>{submitError}</ErrorMessage>}
        <fieldset disabled={pending} className="grid gap-4">
          {!isLogin && <Input label="Name" name="name" autoComplete="name" placeholder="Your name" error={errors.name} required />}
          <Input label="Email" name="email" type="email" autoComplete="email" placeholder="you@example.com"
            defaultValue={isLogin && typeof state?.email === "string" ? state.email : undefined} error={errors.email} required />
          <Input label="Password" name="password" type="password" autoComplete={isLogin ? "current-password" : "new-password"}
            aria-describedby={isLogin ? undefined : "password-requirements"} error={errors.password} required />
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
      <p className="muted">{isLogin ? "New to Encore?" : "Already have an account?"}{" "}
        <Link className="text-link" to={isLogin ? "/register" : "/login"}>{isLogin ? "Create an account" : "Sign in"}</Link>
      </p>
    </Card>
  );
}
