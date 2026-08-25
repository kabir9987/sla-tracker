import { GraphQLError } from "graphql";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "TICKET_NOT_FOUND"
  | "USER_NOT_FOUND"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "INVALID_STATUS_TRANSITION"
  | "INVALID_PRIORITY"
  | "INVALID_COMMENT";

/**
 * Throw this from services/resolvers for any expected business error. The
 * Yoga error formatter (see server.ts) turns these into well-formed GraphQL
 * errors with a stable `code` in `extensions`, instead of leaking a raw
 * 500/Internal Server Error for anything that isn't a genuine bug.
 */
export class AppError extends GraphQLError {
  constructor(code: ErrorCode, message: string) {
    super(message, { extensions: { code } });
  }
}

export const Errors = {
  validation: (message: string) => new AppError("VALIDATION_ERROR", message),
  ticketNotFound: (id: string) => new AppError("TICKET_NOT_FOUND", `Ticket ${id} not found.`),
  userNotFound: (id: string) => new AppError("USER_NOT_FOUND", `User ${id} not found.`),
  unauthorized: (message = "Authentication required.") => new AppError("UNAUTHORIZED", message),
  forbidden: (message = "You are not allowed to perform this action.") =>
    new AppError("FORBIDDEN", message),
  invalidStatusTransition: (from: string, to: string) =>
    new AppError(
      "INVALID_STATUS_TRANSITION",
      `Ticket cannot transition from ${from} to ${to}.`,
    ),
  invalidPriority: (value: string) => new AppError("INVALID_PRIORITY", `Invalid priority: ${value}.`),
  invalidComment: (message: string) => new AppError("INVALID_COMMENT", message),
};
