import { isIP } from "node:net";

function positiveInteger(value: string | undefined, fallback: number, maximum: number, name: string) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1 || number > maximum) {
    throw new Error(name + " must be a positive integer within the supported range.");
  }
  return number;
}

function isProxyAddress(value: string) {
  const [address, prefix, extra] = value.split("/");
  const version = isIP(address);
  if (!version || address.includes("%") || extra !== undefined) return false;
  if (prefix === undefined) return true;
  return /^\d+$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128);
}

export function readHttpConfig(env: NodeJS.ProcessEnv = process.env) {
  const proxies = env.TRUSTED_PROXY_CIDRS?.trim();
  const trustedProxies = proxies ? proxies.split(",").map((value) => value.trim()) : [];
  if (!trustedProxies.every(isProxyAddress)) {
    throw new Error("TRUSTED_PROXY_CIDRS must contain only IP addresses or CIDRs.");
  }

  return {
    trustedProxies,
    authWindowMs: 1000 * positiveInteger(env.AUTH_RATE_LIMIT_WINDOW_SECONDS, 900, 2_147_483, "AUTH_RATE_LIMIT_WINDOW_SECONDS"),
    registerLimit: positiveInteger(env.AUTH_REGISTER_RATE_LIMIT, 5, Number.MAX_SAFE_INTEGER, "AUTH_REGISTER_RATE_LIMIT"),
    loginLimit: positiveInteger(env.AUTH_LOGIN_RATE_LIMIT, 10, Number.MAX_SAFE_INTEGER, "AUTH_LOGIN_RATE_LIMIT"),
  };
}
