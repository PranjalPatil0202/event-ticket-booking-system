import { z } from "zod";

const requiredText = z.string().trim().min(1);

export const eventCreationSchema = z.object({
  eventCode: requiredText,
  name: requiredText,
  venue: requiredText,
  category: requiredText,
  dateTime: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  price: z.string(),
  availableSeats: z.number(),
});
