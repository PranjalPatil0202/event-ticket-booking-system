import { z } from "zod";
import { Prisma } from "../generated/prisma/client.js";

const requiredText = z.string().trim().min(1);
const eventDateTime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const eventPrice = z.string().regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/, {
    error: "Price must be a nonnegative decimal string with at most ten integer and two fractional digits.",
  });

export const eventCreationSchema = z.strictObject({
  eventCode: requiredText.transform((code) => code.toUpperCase()),
  name: requiredText,
  venue: requiredText,
  category: requiredText,
  dateTime: eventDateTime,
  price: eventPrice,
  availableSeats: z.int32().nonnegative(),
});

export type EventCreationInput = z.infer<typeof eventCreationSchema>;

export const eventListingSchema = z.strictObject({});

export const eventSearchSchema = z.strictObject({
  name: requiredText.optional(),
  venue: requiredText.optional(),
  category: requiredText.optional(),
  dateFrom: eventDateTime.optional(),
  dateTo: eventDateTime.optional(),
  minPrice: eventPrice.optional(),
  maxPrice: eventPrice.optional(),
}).refine(({ dateFrom, dateTo }) => !dateFrom || !dateTo || dateFrom <= dateTo)
  .refine(({ minPrice, maxPrice }) =>
    minPrice === undefined || maxPrice === undefined || new Prisma.Decimal(minPrice).lte(maxPrice));

export type EventSearchInput = z.infer<typeof eventSearchSchema>;
