import { z } from "zod";

export const bookingRequestSchema = z.strictObject({ tickets: z.int32().positive() });
