import type { Priority, TicketStatus, UserRole } from "@prisma/client";
import type { GraphQLContext } from "../../auth/context.js";
import { requireUser } from "../../auth/context.js";
import { ticketService } from "../../services/ticket/ticketService.js";
import { userRepository } from "../../repositories/userRepository.js";
import { holidayRepository } from "../../repositories/holidayRepository.js";
import type { SlaState } from "../../services/sla/slaEngine.js";

const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 20;

interface TicketsArgs {
  status?: TicketStatus | null;
  priority?: Priority | null;
  assigneeId?: string | null;
  slaState?: SlaState | null;
  take?: number | null;
  cursor?: string | null;
}

export const queryResolvers = {
  async tickets(_parent: unknown, args: TicketsArgs, ctx: GraphQLContext) {
    requireUser(ctx);

    const take = Math.min(Math.max(args.take ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    const slaConfig = await ctx.getSlaConfig();

    const { nodes, hasNextPage, endCursor } = await ticketService.listTickets(
      {
        status: args.status ?? null,
        priority: args.priority ?? null,
        assigneeId: args.assigneeId ?? null,
        slaState: args.slaState ?? null,
      },
      take,
      args.cursor ?? null,
      slaConfig,
    );

    return { nodes, pageInfo: { hasNextPage, endCursor } };
  },

  async ticket(_parent: unknown, args: { id: string }, ctx: GraphQLContext) {
    requireUser(ctx);
    return ticketService.getTicketOrThrow(args.id).catch(() => null);
  },

  async dashboard(_parent: unknown, _args: unknown, ctx: GraphQLContext) {
    requireUser(ctx);
    const slaConfig = await ctx.getSlaConfig();
    return ticketService.getDashboard(slaConfig);
  },

  async users(_parent: unknown, args: { role?: UserRole | null }, ctx: GraphQLContext) {
    requireUser(ctx);
    return userRepository.findMany(args.role ?? null);
  },

  async holidays(_parent: unknown, _args: unknown, ctx: GraphQLContext) {
    requireUser(ctx);
    return holidayRepository.findAll();
  },

  async me(_parent: unknown, _args: unknown, ctx: GraphQLContext) {
    return ctx.currentUser;
  },
};
