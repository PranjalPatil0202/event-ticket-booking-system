import { prisma } from "../config/prisma.js";
import { EventConflictError } from "../exceptions/event-conflict.error.js";
import { Prisma } from "../generated/prisma/client.js";

interface Receipt {
  userId: string;
  operation: "book" | "add-seats";
  key: string;
  fingerprint: string;
}

export function withMutationReceipt<T extends Prisma.InputJsonObject>(
  receipt: Receipt | undefined,
  mutate: (transaction?: Prisma.TransactionClient) => Promise<T>,
) {
  if (!receipt) return mutate();
  const { userId, operation, key, fingerprint } = receipt;
  return prisma.$transaction(async (transaction) => {
    // Claim the key before taking the event lock. An identical request waits for the claim to commit.
    const inserted = await transaction.$executeRaw`
      INSERT INTO "MutationReceipt" ("userId", "operation", "key", "fingerprint")
      VALUES (${userId}::uuid, ${operation}, ${key}, ${fingerprint})
      ON CONFLICT ("userId", "operation", "key") DO NOTHING
    `;
    const where = { userId_operation_key: { userId, operation, key } };
    if (!inserted) {
      const existing = await transaction.mutationReceipt.findUniqueOrThrow({ where });
      if (existing.fingerprint !== fingerprint) {
        throw new EventConflictError("Idempotency key was already used for a different request.");
      }
      if (existing.result === null) throw new Error("Mutation receipt is incomplete.");
      return existing.result as T;
    }

    const result = await mutate(transaction);
    await transaction.mutationReceipt.update({ where, data: { result } });
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
