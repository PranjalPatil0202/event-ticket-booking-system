import { z } from "zod";

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional();

export const eventVersionSchema = z.string().regex(/^"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z"$/)
  .transform((tag) => tag.slice(1, -1))
  .pipe(z.iso.datetime())
  .optional();
