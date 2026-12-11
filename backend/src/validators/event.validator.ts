import { z } from "zod";

export const eventCreationSchema = z.object({
  eventCode: z.string(),
  name: z.string(),
  venue: z.string(),
  category: z.string(),
  dateTime: z.string(),
  price: z.string(),
  availableSeats: z.number(),
});
