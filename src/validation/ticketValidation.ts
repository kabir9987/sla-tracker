import { Priority } from "@prisma/client";
import { Errors } from "../errors.js";

const VALID_PRIORITIES = new Set<string>(Object.values(Priority));

export function assertNonEmptyString(value: string, fieldName: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw Errors.validation(`${fieldName} must not be empty.`);
  }
}

export function assertValidPriority(value: string): asserts value is Priority {
  if (!VALID_PRIORITIES.has(value)) {
    throw Errors.invalidPriority(value);
  }
}

export function assertValidTicketInput(input: { title: string; description: string; priority: string }): void {
  assertNonEmptyString(input.title, "title");
  assertNonEmptyString(input.description, "description");
  assertValidPriority(input.priority);
}

export function assertValidComment(content: string): void {
  if (typeof content !== "string" || content.trim().length === 0) {
    throw Errors.invalidComment("Comment content must not be empty.");
  }
}

export function assertValidEmail(email: string): void {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!re.test(email)) {
    throw Errors.validation("A valid email address is required.");
  }
}

export function assertValidPassword(password: string): void {
  if (typeof password !== "string" || password.length < 8) {
    throw Errors.validation("Password must be at least 8 characters long.");
  }
}
