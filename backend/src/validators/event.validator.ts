import { z } from "zod";
import { Prisma } from "../generated/prisma/client.js";

const requiredText = z.string().trim().min(1).refine((value) => !value.includes("\0"), { error: "Text must not contain NUL characters." });
const eventDateTime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const eventPrice = z.string().regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/, {
  error: "Price must be a nonnegative decimal string with at most ten integer and two fractional digits.",
});

export const eventWriteSchema = z.strictObject({
  eventCode: requiredText.transform((code) => code.toUpperCase()),
  name: requiredText,
  venue: requiredText,
  category: requiredText,
  dateTime: eventDateTime,
  price: eventPrice,
  availableSeats: z.int32().nonnegative(),
});

export type EventWriteInput = z.infer<typeof eventWriteSchema>;

export const eventListingSchema = z.strictObject({});

const searchPrice = eventPrice.transform((value) => new Prisma.Decimal(value));

export const eventSearchSchema = z.strictObject({
  name: requiredText.optional(),
  venue: requiredText.optional(),
  category: requiredText.optional(),
  dateFrom: eventDateTime.optional(),
  dateTo: eventDateTime.optional(),
  minPrice: searchPrice.optional(),
  maxPrice: searchPrice.optional(),
}).refine(({ dateFrom, dateTo }) => !dateFrom || !dateTo || dateFrom <= dateTo)
  .refine(({ minPrice, maxPrice }) =>
    !(minPrice instanceof Prisma.Decimal && maxPrice instanceof Prisma.Decimal) || minPrice.lte(maxPrice));

export type EventSearchInput = z.infer<typeof eventSearchSchema>;

export const eventIdSchema = z.uuid();

export const addSeatsSchema = z.strictObject({ seats: z.int32().positive() });
