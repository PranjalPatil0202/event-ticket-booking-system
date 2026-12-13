export function readTabData(key: string): unknown {
  try {
    const value = window.sessionStorage.getItem(key);
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}

export function writeTabData(key: string, value: unknown) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable or full. The current page remains usable.
  }
}

export function removeTabData(key: string) {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Storage access can be blocked by browser policy.
  }
}
