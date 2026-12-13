type Intent = { quantity: number; key: string };

const pending = new Map<string, Intent>();

export function pendingIntent(scope: string) {
  return pending.get(scope);
}

export function beginIntent(scope: string, quantity: number) {
  const previous = pending.get(scope);
  if (previous?.quantity === quantity) return previous.key;
  const key = crypto.randomUUID();
  pending.set(scope, { quantity, key });
  return key;
}

export function finishIntent(scope: string, key: string) {
  if (pending.get(scope)?.key === key) pending.delete(scope);
}

export function clearMutationIntents() {
  pending.clear();
}
