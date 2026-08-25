import type { Prisma, Priority, TicketStatus } from "@prisma/client";
import { prisma } from "../db/client.js";

const ticketInclude = {
  reporter: true,
  assignee: true,
} satisfies Prisma.TicketInclude;

export type TicketWithRelations = Prisma.TicketGetPayload<{ include: typeof ticketInclude }>;

export interface TicketFilters {
  status?: TicketStatus | null;
  priority?: Priority | null;
  assigneeId?: string | null;
}

export const ticketRepository = {
  async findById(id: string): Promise<TicketWithRelations | null> {
    return prisma.ticket.findUnique({ where: { id }, include: ticketInclude });
  },

  /**
   * Cursor-paginated ticket listing. Fetches `take + 1` rows so the caller
   * can determine `hasNextPage` without a separate count query. Ordered by
   * (createdAt desc, id desc) for a stable, unambiguous cursor even when
   * multiple tickets share a createdAt timestamp.
   */
  async findPage(
    filters: TicketFilters,
    take: number,
    cursorId: string | null,
  ): Promise<TicketWithRelations[]> {
    const where: Prisma.TicketWhereInput = {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.priority ? { priority: filters.priority } : {}),
      ...(filters.assigneeId ? { assigneeId: filters.assigneeId } : {}),
    };

    return prisma.ticket.findMany({
      where,
      include: ticketInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    });
  },

  /** Fetches all tickets matching non-SLA filters — used for dashboard/SLA-state aggregation. */
  async findAllForSlaScan(filters: TicketFilters): Promise<TicketWithRelations[]> {
    const where: Prisma.TicketWhereInput = {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.priority ? { priority: filters.priority } : {}),
      ...(filters.assigneeId ? { assigneeId: filters.assigneeId } : {}),
    };
    return prisma.ticket.findMany({ where, include: ticketInclude });
  },

  async create(data: {
    title: string;
    description: string;
    priority: Priority;
    reporterId: string;
    firstResponseDueAt: Date;
    resolutionDueAt: Date;
  }): Promise<TicketWithRelations> {
    return prisma.ticket.create({ data, include: ticketInclude });
  },

  async update(id: string, data: Prisma.TicketUpdateInput): Promise<TicketWithRelations> {
    return prisma.ticket.update({ where: { id }, data, include: ticketInclude });
  },

  async countByStatus(status: TicketStatus): Promise<number> {
    return prisma.ticket.count({ where: { status } });
  },
};
