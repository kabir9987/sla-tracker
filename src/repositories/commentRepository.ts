import { prisma } from "../db/client.js";

export const commentRepository = {
  findByTicketId(ticketId: string) {
    return prisma.comment.findMany({
      where: { ticketId },
      include: { author: true },
      orderBy: { createdAt: "asc" },
    });
  },

  /** The earliest comment on the ticket authored by someone other than the reporter. */
  async findFirstNonReporterComment(ticketId: string, reporterId: string) {
    return prisma.comment.findFirst({
      where: { ticketId, authorId: { not: reporterId } },
      orderBy: { createdAt: "asc" },
    });
  },

  create(data: { ticketId: string; authorId: string; content: string }) {
    return prisma.comment.create({ data, include: { author: true } });
  },
};
