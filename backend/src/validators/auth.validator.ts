import { z } from "zod";

export const registrationSchema = z.strictObject({
  name: z.string({ error: "Name must be a string." }).trim().min(1, {
    error: "Name is required.",
  }).refine((value) => !value.includes("\0"), { error: "Name must not contain NUL characters." }),
  email: z.string({ error: "Email must be a string." }).trim().toLowerCase().pipe(
    z.email({ error: "Email must be a valid email address." }),
  ),
  password: z.string({ error: "Password must be a string." }).min(8, {
    error: "Password must be at least eight characters.",
  }).refine((password) => Buffer.byteLength(password, "utf8") <= 72, {
    error: "Password must be at most 72 UTF-8 bytes.",
  }),
  role: z.never({ error: "Role cannot be assigned during public registration." }).optional(),
});

export type RegistrationInput = z.infer<typeof registrationSchema>;

export const loginSchema = z.strictObject({
  email: z.string({ error: "Email must be a string." }).trim().toLowerCase().pipe(
    z.email({ error: "Email must be a valid email address." }),
  ),
  password: z.string({ error: "Password must be a string." }).min(1, {
    error: "Password is required.",
  }).refine((password) => Buffer.byteLength(password, "utf8") <= 72, {
    error: "Password must be at most 72 UTF-8 bytes.",
  }),
});

export type LoginInput = z.infer<typeof loginSchema>;
