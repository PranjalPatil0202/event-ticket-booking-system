import { z } from "zod";

export const bookingRequestSchema = z.strictObject({ tickets: z.int32().positive() });

export const myBookingsQuerySchema = z.strictObject({});

export const bookingIdSchema = z.uuid();
export const cancelBookingSchema = z.strictObject({}).optional();
