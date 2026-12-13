import { AlertCircle, LoaderCircle, X } from "lucide-react";
import { useEffect, useId, useRef, type ComponentProps, type KeyboardEventHandler, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "quiet";

export function buttonClass(variant: Variant = "primary") {
  return `button button--${variant}`;
}

export function Button({ variant, className = "", type = "button", ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type={type} className={`${buttonClass(variant)} ${className}`} {...props} />;
}

export function Input({ label, error, showRequired, visualPrefix, ...props }: ComponentProps<"input"> & {
  label: string;
  error?: string;
  showRequired?: boolean;
  visualPrefix?: ReactNode;
}) {
  const id = useId();
  const inputId = props.id ?? id;
  const descriptions = [props["aria-describedby"], error && `${inputId}-error`].filter(Boolean).join(" ");
  const input = <input {...props} id={inputId} aria-invalid={error ? true : props["aria-invalid"]}
    aria-describedby={descriptions || undefined} />;
  return (
    <div className="field">
      <label htmlFor={inputId}>{label}{showRequired && <span className="required-marker" aria-hidden="true" />}</label>
      {visualPrefix ? <div className="field-prefix"><span aria-hidden="true">{visualPrefix}</span>{input}</div> : input}
      {error && <p className="field-error" id={`${inputId}-error`}>{error}</p>}
    </div>
  );
}

export function Card({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={`card ${className}`} {...props} />;
}

export function EmptyState({ icon, title, description, children }: {
  icon: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <Card className="empty-state">
      <span className="illustration" aria-hidden="true">{icon}</span>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </Card>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <span className="feedback" role="status"><LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />{label}</span>;
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return <p className="feedback feedback--error" role="alert"><AlertCircle size={16} aria-hidden="true" />{children}</p>;
}

export function Dialog({ title, onClose, canClose = true, children, className = "", onKeyDown }: {
  title: string;
  onClose: () => void;
  canClose?: boolean;
  children: ReactNode;
  className?: string;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (ref.current && !ref.current.open) {
      ref.current.showModal();
      ref.current.querySelector("button")?.focus();
    }
  }, []);

  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} onKeyDown={onKeyDown} onCancel={(event) => { if (!canClose) event.preventDefault(); }} className={`dialog ${className}`}>
      <header className="flex items-center justify-between gap-4">
        <h2 id={titleId}>{title}</h2>
        <form method="dialog">
          <Button variant="quiet" aria-label="Close dialog" type="submit" disabled={!canClose}><X size={18} aria-hidden="true" /></Button>
        </form>
      </header>
      {children}
    </dialog>
  );
}
