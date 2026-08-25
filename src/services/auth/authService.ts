import type { UserRole } from "@prisma/client";
import { userRepository } from "../../repositories/userRepository.js";
import { hashPassword, signToken, verifyPassword } from "../../auth/tokens.js";
import { Errors } from "../../errors.js";
import {
  assertNonEmptyString,
  assertValidEmail,
  assertValidPassword,
} from "../../validation/ticketValidation.js";

export const authService = {
  async register(input: { name: string; email: string; password: string; role: UserRole }) {
    assertNonEmptyString(input.name, "name");
    assertValidEmail(input.email);
    assertValidPassword(input.password);

    const existing = await userRepository.findByEmail(input.email);
    if (existing) {
      throw Errors.validation("An account with this email already exists.");
    }

    const passwordHash = await hashPassword(input.password);
    const user = await userRepository.create({
      name: input.name.trim(),
      email: input.email.toLowerCase().trim(),
      passwordHash,
      role: input.role,
    });

    const token = signToken({ sub: user.id, role: user.role });
    return { token, user };
  },

  async login(email: string, password: string) {
    const user = await userRepository.findByEmail(email.toLowerCase().trim());
    if (!user) {
      throw Errors.validation("Invalid email or password.");
    }
    const valid = await verifyPassword(user.passwordHash, password);
    if (!valid) {
      throw Errors.validation("Invalid email or password.");
    }
    const token = signToken({ sub: user.id, role: user.role });
    return { token, user };
  },
};
