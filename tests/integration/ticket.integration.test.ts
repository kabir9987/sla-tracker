import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../../src/auth/tokens.js";
import { ticketService } from "../../src/services/ticket/ticketService.js";
import { computeDueAt } from "../../src/services/sla/slaEngine.js";
import { DEFAULT_SLA_POLICIES } from "../../src/services/sla/policies.js";

/**
 * Integration test — exercises the real Prisma/PostgreSQL persistence layer.
 * Requires a running Postgres reachable via DATABASE_URL (see docker-compose.yml
 * / README "Running tests"). Nothing here is mocked.
 *
 * Flow: create ticket -> add reporter comment -> add agent comment
 *       -> verify firstResponseAt -> verify persisted SLA information.
 */

const prisma = new PrismaClient();
const TZ = "Asia/Kolkata";
const NO_HOLIDAYS = new Set<string>();

async function resetDb() {
  await prisma.comment.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.holiday.deleteMany();
  await prisma.user.deleteMany();
}

describe("Ticket integration (real Postgres, no mocking)", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDb();
  });

  it("creates a ticket, records first response from an agent comment, and persists SLA fields", async () => {
    const reporter = await prisma.user.create({
      data: {
        name: "Test Reporter",
        email: "int-reporter@example.com",
        passwordHash: await hashPassword("password123"),
        role: "REPORTER",
      },
    });

    const agent = await prisma.user.create({
      data: {
        name: "Test Agent",
        email: "int-agent@example.com",
        passwordHash: await hashPassword("password123"),
        role: "AGENT",
      },
    });

    const slaConfig = { timeZone: TZ, holidays: NO_HOLIDAYS };

    // 1. Create ticket
    const ticket = await ticketService.createTicket(
      reporter,
      { title: "Cannot reset password", description: "Reset link 404s.", priority: "HIGH" },
      slaConfig,
    );

    expect(ticket.id).toBeTruthy();
    expect(ticket.status).toBe("OPEN");
    expect(ticket.firstResponseAt).toBeNull();
    expect(ticket.resolvedAt).toBeNull();

    // Verify persisted due dates match the SLA engine's own calculation.
    const policy = DEFAULT_SLA_POLICIES.HIGH!;
    const expectedFirstResponseDueAt = computeDueAt(ticket.createdAt, policy.firstResponseMinutes, TZ, NO_HOLIDAYS);
    const expectedResolutionDueAt = computeDueAt(ticket.createdAt, policy.resolutionMinutes, TZ, NO_HOLIDAYS);
    expect(ticket.firstResponseDueAt.getTime()).toBe(expectedFirstResponseDueAt.getTime());
    expect(ticket.resolutionDueAt.getTime()).toBe(expectedResolutionDueAt.getTime());

    // 2. Add reporter comment — must NOT count as first response.
    await ticketService.addComment(ticket.id, reporter, "Any update?");

    const afterReporterComment = await ticketService.getTicketOrThrow(ticket.id);
    expect(afterReporterComment.firstResponseAt).toBeNull();

    // 3. Add agent comment — this IS the first response.
    await ticketService.addComment(ticket.id, agent, "Looking into it now.");

    // 4. Verify firstResponseAt was recorded.
    const afterAgentComment = await ticketService.getTicketOrThrow(ticket.id);
    expect(afterAgentComment.firstResponseAt).not.toBeNull();

    // 5. A second agent comment must NOT move firstResponseAt.
    const firstResponseAtSnapshot = afterAgentComment.firstResponseAt!.getTime();
    await ticketService.addComment(ticket.id, agent, "Found the bug, fixing now.");
    const afterSecondAgentComment = await ticketService.getTicketOrThrow(ticket.id);
    expect(afterSecondAgentComment.firstResponseAt!.getTime()).toBe(firstResponseAtSnapshot);

    // Comment thread is persisted with authors, in order.
    const comments = await prisma.comment.findMany({
      where: { ticketId: ticket.id },
      orderBy: { createdAt: "asc" },
      include: { author: true },
    });
    expect(comments).toHaveLength(3);
    expect(comments[0]!.author.id).toBe(reporter.id);
    expect(comments[1]!.author.id).toBe(agent.id);
  });

  it("enforces valid status transitions against the real database", async () => {
    const reporter = await prisma.user.create({
      data: {
        name: "Reporter Two",
        email: "int-reporter2@example.com",
        passwordHash: await hashPassword("password123"),
        role: "REPORTER",
      },
    });

    const ticket = await ticketService.createTicket(
      reporter,
      { title: "Broken link", description: "404 on footer link.", priority: "LOW" },
      { timeZone: TZ, holidays: NO_HOLIDAYS },
    );

    // CLOSED can only be reached via RESOLVED.
    await expect(ticketService.changeStatus(ticket.id, "CLOSED")).rejects.toThrow(
      /cannot transition/i,
    );

    await ticketService.changeStatus(ticket.id, "IN_PROGRESS");
    await ticketService.changeStatus(ticket.id, "RESOLVED");
    const resolved = await ticketService.getTicketOrThrow(ticket.id);
    expect(resolved.resolvedAt).not.toBeNull();

    await ticketService.changeStatus(ticket.id, "CLOSED");

    // CLOSED -> IN_PROGRESS directly is rejected; must reopen via OPEN first.
    await expect(ticketService.changeStatus(ticket.id, "IN_PROGRESS")).rejects.toThrow(
      /cannot transition/i,
    );
  });

  it("rejects assigning a ticket to a non-agent user", async () => {
    const reporter = await prisma.user.create({
      data: {
        name: "Reporter Three",
        email: "int-reporter3@example.com",
        passwordHash: await hashPassword("password123"),
        role: "REPORTER",
      },
    });

    const ticket = await ticketService.createTicket(
      reporter,
      { title: "Test", description: "Test", priority: "MEDIUM" },
      { timeZone: TZ, holidays: NO_HOLIDAYS },
    );

    await expect(ticketService.assignTicket(ticket.id, reporter.id)).rejects.toThrow(
      /only be assigned to agents/i,
    );
  });
});
