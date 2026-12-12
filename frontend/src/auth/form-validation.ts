type AccountFields = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export type FieldErrors = Partial<Record<keyof AccountFields, string>>;

export function readAccountFields(form: HTMLFormElement): AccountFields {
  const data = new FormData(form);
  return {
    name: String(data.get("name") ?? "").trim(),
    email: String(data.get("email") ?? "").trim().toLowerCase(),
    password: String(data.get("password") ?? ""),
    confirmPassword: String(data.get("confirmPassword") ?? ""),
  };
}

export function validateAccount(fields: AccountFields, mode: "login" | "register"): FieldErrors {
  const errors: FieldErrors = {};
  const registering = mode === "register";

  if (registering && !fields.name) errors.name = "Enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) errors.email = "Enter a valid email address.";
  if (!fields.password) errors.password = "Enter your password.";
  else if (registering && fields.password.length < 8) errors.password = "Use at least eight characters.";
  else if (new TextEncoder().encode(fields.password).length > 72) errors.password = "Use at most 72 UTF-8 bytes.";

  if (registering) {
    if (!fields.confirmPassword) errors.confirmPassword = "Confirm your password.";
    else if (fields.confirmPassword !== fields.password) errors.confirmPassword = "Passwords do not match.";
  }
  return errors;
}
