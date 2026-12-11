import bcrypt, { hash } from "bcryptjs";
import { DuplicateEmailError } from "../exceptions/duplicate-email.error.js";
import { InvalidCredentialsError } from "../exceptions/invalid-credentials.error.js";
import { createUser, findUserForAuthentication } from "../repositories/user.repository.js";
import type { LoginInput, RegistrationInput } from "../validators/auth.validator.js";

const passwordWorkFactor = 12;
// Compare against a dummy hash at the registration work factor for unknown emails.
const dummyPasswordHash = "$2b$12$gKJPeQhmQGBkREkto0bJ3O8jXTIXOp8xH74YQGwCVGYaTg2XjR7m6";

export async function registerUser({ name, email, password }: RegistrationInput) {
  const passwordHash = await hash(password, passwordWorkFactor);

  const user = await createUser({ name, email, passwordHash });
  if (!user) throw new DuplicateEmailError();

  return user;
}

export async function verifyCredentials({ email, password }: LoginInput) {
  const user = await findUserForAuthentication(email);
  const matches = await bcrypt.compare(password, user?.passwordHash ?? dummyPasswordHash);

  if (!user || !matches) throw new InvalidCredentialsError();

  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
