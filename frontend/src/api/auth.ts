import { request } from "./client";
import type { LoginInput, LoginResponse, RegistrationInput, User } from "./contracts";

export function login(input: LoginInput, signal: AbortSignal) {
  return request<LoginResponse>("/auth/login", { method: "POST", json: input, signal });
}

export function register(input: RegistrationInput, signal: AbortSignal) {
  return request<User>("/auth/register", { method: "POST", json: input, signal });
}
