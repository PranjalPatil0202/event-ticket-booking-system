import { z } from "zod";

const requiredText = z.string().trim().min(1);
const eventDateTime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const eventCreationSchema = z.strictObject({
  eventCode: requiredText.transform((code) => code.toUpperCase()),
  name: requiredText,
  venue: requiredText,
  category: requiredText,
  dateTime: eventDateTime,
  price: z.string().regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/, {
    error: "Price must be a nonnegative decimal string with at most ten integer and two fractional digits.",
  }),
  availableSeats: z.int32().nonnegative(),
});

export type EventCreationInput = z.infer<typeof eventCreationSchema>;

export const eventSearchSchema = z.object({
  name: requiredText.optional(),
  venue: requiredText.optional(),
  category: requiredText.optional(),
  dateFrom: eventDateTime.optional(),
  dateTo: eventDateTime.optional(),
});

export type EventSearchInput = z.infer<typeof eventSearchSchema>;
