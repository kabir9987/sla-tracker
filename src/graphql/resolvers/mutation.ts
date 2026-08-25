import type { Priority, TicketStatus, UserRole } from "@prisma/client";
import type { GraphQLContext } from "../../auth/context.js";
import { requireAgent, requireUser } from "../../auth/context.js";
import { ticketService } from "../../services/ticket/ticketService.js";
import { authService } from "../../services/auth/authService.js";

export const mutationResolvers = {
  async createTicket(
    _parent: unknown,
    args: { title: string; description: string; priority: Priority },
    ctx: GraphQLContext,
  ) {
    const user = requireUser(ctx);
    const slaConfig = await ctx.getSlaConfig();
    return ticketService.createTicket(user, args, slaConfig);
  },

  async assignTicket(_parent: unknown, args: { ticketId: string; assigneeId: string }, ctx: GraphQLContext) {
    requireAgent(ctx);
    return ticketService.assignTicket(args.ticketId, args.assigneeId);
  },

  async changeTicketStatus(
    _parent: unknown,
    args: { ticketId: string; status: TicketStatus },
    ctx: GraphQLContext,
  ) {
    requireAgent(ctx);
    return ticketService.changeStatus(args.ticketId, args.status);
  },

  async addComment(_parent: unknown, args: { ticketId: string; content: string }, ctx: GraphQLContext) {
    const user = requireUser(ctx);
    return ticketService.addComment(args.ticketId, user, args.content);
  },

  async resolveTicket(_parent: unknown, args: { ticketId: string }, ctx: GraphQLContext) {
    requireAgent(ctx);
    return ticketService.resolveTicket(args.ticketId);
  },

  async register(
    _parent: unknown,
    args: { name: string; email: string; password: string; role: UserRole },
  ) {
    return authService.register(args);
  },

  async login(_parent: unknown, args: { email: string; password: string }) {
    return authService.login(args.email, args.password);
  },
};
