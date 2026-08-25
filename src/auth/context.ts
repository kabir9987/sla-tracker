import type { User } from "@prisma/client";
import { prisma } from "../db/client.js";
import { verifyToken } from "./tokens.js";
import { Errors } from "../errors.js";
import { toHolidaySet } from "../services/sla/businessHours.js";
import { getBusinessTimeZone } from "../services/sla/config.js";
import type { SlaEngineConfig } from "../services/sla/slaEngine.js";
import { holidayRepository } from "../repositories/holidayRepository.js";

export interface GraphQLContext {
  currentUser: User | null;
  /**
   * Returns the SLA engine config (timezone + holiday set) for this request,
   * loading holidays from the DB at most once per request rather than once
   * per resolved ticket.
   */
  getSlaConfig: () => Promise<SlaEngineConfig>;
}

export async function buildContext(request: Request): Promise<GraphQLContext> {
  const authHeader = request.headers.get("authorization") ?? request.headers.get("Authorization");
  let currentUser: User | null = null;

  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice("Bearer ".length).trim();
    const payload = verifyToken(token);
    if (payload) {
      currentUser = await prisma.user.findUnique({ where: { id: payload.sub } });
    }
  }

  let cachedConfig: SlaEngineConfig | null = null;
  const getSlaConfig = async (): Promise<SlaEngineConfig> => {
    if (cachedConfig) return cachedConfig;
    const holidays = await holidayRepository.findAll();
    cachedConfig = {
      timeZone: getBusinessTimeZone(),
      holidays: toHolidaySet(holidays.map((h: { date: Date }) => h.date)),
    };
    return cachedConfig;
  };

  return { currentUser, getSlaConfig };
}

/** Throws UNAUTHORIZED if no user is authenticated; otherwise returns the user. */
export function requireUser(ctx: GraphQLContext): User {
  if (!ctx.currentUser) {
    throw Errors.unauthorized();
  }
  return ctx.currentUser;
}

/** Throws FORBIDDEN if the authenticated user is not an AGENT. */
export function requireAgent(ctx: GraphQLContext): User {
  const user = requireUser(ctx);
  if (user.role !== "AGENT") {
    throw Errors.forbidden("Only agents can perform this action.");
  }
  return user;
}
