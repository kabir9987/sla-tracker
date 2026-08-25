import type { GraphQLContext } from "../../auth/context.js";
import type { TicketWithRelations } from "../../repositories/ticketRepository.js";
import { commentRepository } from "../../repositories/commentRepository.js";
import { computeTicketSla } from "../../services/sla/slaEngine.js";

export const ticketResolvers = {
  async sla(parent: TicketWithRelations, _args: unknown, ctx: GraphQLContext) {
    const slaConfig = await ctx.getSlaConfig();
    return computeTicketSla(parent, slaConfig);
  },

  async comments(parent: TicketWithRelations) {
    return commentRepository.findByTicketId(parent.id);
  },
};
