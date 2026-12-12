export function parsePostgresUrl(value: string | undefined) {
  if (!value) return undefined;

  try {
    const url = new URL(value);
    if ((url.protocol === "postgresql:" || url.protocol === "postgres:") && url.hostname && url.pathname.length > 1) {
      return url;
    }
  } catch {
    // Do not surface the URL or credentials in validation errors.
  }
  return undefined;
}

export function requireJwtSecret(env: NodeJS.ProcessEnv = process.env) {
  const secret = env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret.trim(), "utf8") < 32) {
    throw new Error("JWT_SECRET must contain at least 32 bytes.");
  }
  if (env.JWT_EXPIRES_IN !== "1h") {
    throw new Error("JWT_EXPIRES_IN must be set to 1h.");
  }
  return secret;
}

export function validateServerEnvironment(env: NodeJS.ProcessEnv = process.env) {
  if (!parsePostgresUrl(env.DATABASE_URL)) {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }
  requireJwtSecret(env);

  const port = env.PORT ?? "5000";
  if (!/^\d+$/.test(port) || Number(port) > 65535) {
    throw new Error("PORT must be an integer from 0 through 65535.");
  }
  return { port: Number(port) };
}
