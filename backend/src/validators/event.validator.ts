import { z } from "zod";

const requiredText = z.string().trim().min(1);

export const eventCreationSchema = z.object({
  eventCode: requiredText,
  name: requiredText,
  venue: requiredText,
  category: requiredText,
  dateTime: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  price: z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/, {
    error: "Price must be a nonnegative decimal string with at most two decimal places.",
  }),
  availableSeats: z.number(),
});
