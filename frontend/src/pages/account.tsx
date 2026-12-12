import { KeyRound, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card, Input } from "../components/ui";

export function Account({ mode }: { mode: "login" | "register" }) {
  const isLogin = mode === "login";
  const title = isLogin ? "Sign in" : "Create an account";

  return (
    <Card className="account-card">
      <span className="illustration" aria-hidden="true">{isLogin ? <KeyRound size={24} /> : <UserRound size={24} />}</span>
      <h1 className="section-title">{title}</h1>
      <p id="account-status" className="muted">Account access will be available when authentication is connected.</p>
      <form aria-describedby="account-status" className="account-form">
        <fieldset disabled className="grid gap-4">
          {!isLogin && <Input label="Name" autoComplete="name" placeholder="Your name" />}
          <Input label="Email" type="email" autoComplete="email" placeholder="you@example.com" />
          <Input label="Password" type="password" autoComplete={isLogin ? "current-password" : "new-password"} />
          <Button type="submit">{title}</Button>
        </fieldset>
      </form>
      <p className="muted">{isLogin ? "New to Encore?" : "Already have an account?"}{" "}
        <Link className="text-link" to={isLogin ? "/register" : "/login"}>{isLogin ? "Create an account" : "Sign in"}</Link>
      </p>
    </Card>
  );
}
