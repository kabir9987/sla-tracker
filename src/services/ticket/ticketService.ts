import type { Priority, TicketStatus, User } from "@prisma/client";
import { ticketRepository, type TicketFilters, type TicketWithRelations } from "../../repositories/ticketRepository.js";
import { commentRepository } from "../../repositories/commentRepository.js";
import { userRepository } from "../../repositories/userRepository.js";
import { assertValidTicketInput, assertValidComment } from "../../validation/ticketValidation.js";
import { assertValidTransition } from "./statusTransitions.js";
import { computeDueAt, computeTicketSla, type SlaEngineConfig, type SlaState } from "../sla/slaEngine.js";
import { Errors } from "../../errors.js";

export interface CreateTicketInput {
  title: string;
  description: string;
  priority: Priority;
}

export const ticketService = {
  async createTicket(reporter: User, input: CreateTicketInput, slaConfig: SlaEngineConfig) {
    assertValidTicketInput(input);

    const now = slaConfig.now ? slaConfig.now() : new Date();
    const { DEFAULT_SLA_POLICIES } = await import("../sla/policies.js");
    const policy = DEFAULT_SLA_POLICIES[input.priority]!;

    const firstResponseDueAt = computeDueAt(now, policy.firstResponseMinutes, slaConfig.timeZone, slaConfig.holidays);
    const resolutionDueAt = computeDueAt(now, policy.resolutionMinutes, slaConfig.timeZone, slaConfig.holidays);

    return ticketRepository.create({
      title: input.title.trim(),
      description: input.description.trim(),
      priority: input.priority,
      reporterId: reporter.id,
      firstResponseDueAt,
      resolutionDueAt,
    });
  },

  async getTicketOrThrow(id: string): Promise<TicketWithRelations> {
    const ticket = await ticketRepository.findById(id);
    if (!ticket) throw Errors.ticketNotFound(id);
    return ticket;
  },

  async assignTicket(ticketId: string, assigneeId: string): Promise<TicketWithRelations> {
    await this.getTicketOrThrow(ticketId);
    const assignee = await userRepository.findById(assigneeId);
    if (!assignee) throw Errors.userNotFound(assigneeId);
    if (assignee.role !== "AGENT") {
      throw Errors.validation("Tickets can only be assigned to agents.");
    }
    return ticketRepository.update(ticketId, { assignee: { connect: { id: assigneeId } } });
  },

  async changeStatus(ticketId: string, newStatus: TicketStatus): Promise<TicketWithRelations> {
    const ticket = await this.getTicketOrThrow(ticketId);
    assertValidTransition(ticket.status, newStatus);

    const data: { status: TicketStatus; resolvedAt?: Date | null } = { status: newStatus };
    if (newStatus === "RESOLVED" && !ticket.resolvedAt) {
      data.resolvedAt = new Date();
    }
    if (newStatus === "OPEN") {
      // Explicit reopen clears the resolution completion so the SLA clock
      // reflects that the ticket is active again. First-response is a
      // one-time event tied to the comment thread and is never cleared.
      data.resolvedAt = null;
    }
    return ticketRepository.update(ticketId, data);
  },

  async resolveTicket(ticketId: string): Promise<TicketWithRelations> {
    return this.changeStatus(ticketId, "RESOLVED");
  },

  async addComment(ticketId: string, author: User, content: string, now: Date = new Date()) {
    assertValidComment(content);
    const ticket = await this.getTicketOrThrow(ticketId);

    const comment = await commentRepository.create({ ticketId, authorId: author.id, content: content.trim() });

    if (!ticket.firstResponseAt && author.id !== ticket.reporterId) {
      // This is the first non-reporter comment: record it and freeze the
      // first-response SLA clock. We re-check via the DB to avoid a race
      // where two non-reporter comments land concurrently.
      const firstNonReporter = await commentRepository.findFirstNonReporterComment(ticketId, ticket.reporterId);
      if (firstNonReporter && firstNonReporter.id === comment.id) {
        await ticketRepository.update(ticketId, { firstResponseAt: comment.createdAt ?? now });
      }
    }

    return comment;
  },

  async listTickets(
    filters: TicketFilters & { slaState?: SlaState | null },
    take: number,
    cursor: string | null,
    slaConfig: SlaEngineConfig,
  ) {
    const { slaState, ...dbFilters } = filters;

    if (!slaState) {
      const page = await ticketRepository.findPage(dbFilters, take, cursor);
      const hasNextPage = page.length > take;
      const nodes = hasNextPage ? page.slice(0, take) : page;
      return {
        nodes,
        hasNextPage,
        endCursor: nodes.length > 0 ? nodes[nodes.length - 1]!.id : null,
      };
    }

    // SLA-state filtering requires evaluating business-hour math per ticket
    // (it isn't expressible as a plain SQL predicate given an arbitrary
    // holiday calendar), so we scan matching tickets in the app layer. This
    // is documented as a known tradeoff in the README — for a production
    // system with large ticket volumes, this would move to a materialized
    // "current SLA state" column recomputed on a schedule + on clock events.
    const all = await ticketRepository.findAllForSlaScan(dbFilters);
    const filtered = all.filter((ticket) => {
      const sla = computeTicketSla(ticket, slaConfig);
      return sla.resolutionState === slaState || sla.firstResponseState === slaState;
    });
    filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const cursorIndex = cursor ? filtered.findIndex((t) => t.id === cursor) : -1;
    const startIndex = cursorIndex >= 0 ? cursorIndex + 1 : 0;
    const page = filtered.slice(startIndex, startIndex + take + 1);
    const hasNextPage = page.length > take;
    const nodes = hasNextPage ? page.slice(0, take) : page;

    return {
      nodes,
      hasNextPage,
      endCursor: nodes.length > 0 ? nodes[nodes.length - 1]!.id : null,
    };
  },

  async getDashboard(slaConfig: SlaEngineConfig) {
    const [openTickets, inProgressTickets, allActive] = await Promise.all([
      ticketRepository.countByStatus("OPEN"),
      ticketRepository.countByStatus("IN_PROGRESS"),
      ticketRepository.findAllForSlaScan({}),
    ]);

    let atRiskTickets = 0;
    let breachedTickets = 0;
    for (const ticket of allActive) {
      if (ticket.status === "CLOSED") continue;
      const sla = computeTicketSla(ticket, slaConfig);
      const states = [sla.firstResponseState, sla.resolutionState];
      if (states.includes("BREACHED")) breachedTickets++;
      else if (states.includes("AT_RISK")) atRiskTickets++;
    }

    return { openTickets, inProgressTickets, atRiskTickets, breachedTickets };
  },
};
