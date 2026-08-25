import "dotenv/config";
import { PrismaClient, Priority } from "@prisma/client";
import { hashPassword } from "../src/auth/tokens.js";
import { computeDueAt } from "../src/services/sla/slaEngine.js";
import { DEFAULT_SLA_POLICIES } from "../src/services/sla/policies.js";
import { getBusinessTimeZone } from "../src/services/sla/config.js";
import { toHolidaySet } from "../src/services/sla/businessHours.js";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding database...");

  const reporterPassword = await hashPassword("password123");
  const agentPassword = await hashPassword("password123");
  const agent2Password = await hashPassword("password123");

  const reporter = await prisma.user.upsert({
    where: { email: "reporter@example.com" },
    update: {},
    create: {
      name: "Riya Reporter",
      email: "reporter@example.com",
      passwordHash: reporterPassword,
      role: "REPORTER",
    },
  });

  const agent = await prisma.user.upsert({
    where: { email: "agent@example.com" },
    update: {},
    create: {
      name: "Alex Agent",
      email: "agent@example.com",
      passwordHash: agentPassword,
      role: "AGENT",
    },
  });

  await prisma.user.upsert({
    where: { email: "agent2@example.com" },
    update: {},
    create: {
      name: "Priya Patel",
      email: "agent2@example.com",
      passwordHash: agent2Password,
      role: "AGENT",
    },
  });

  const holidayDate = new Date(Date.UTC(2026, 9, 2)); // 2026-10-02, Gandhi Jayanti
  await prisma.holiday.upsert({
    where: { date: holidayDate },
    update: {},
    create: { date: holidayDate, name: "Gandhi Jayanti" },
  });

  const timeZone = getBusinessTimeZone();
  const holidayRows = await prisma.holiday.findMany();
  const holidays = toHolidaySet(holidayRows.map((h: { date: Date }) => h.date));

  const ticketSeeds: Array<{ title: string; description: string; priority: Priority }> = [
    {
      title: "Payment gateway returning 500 errors",
      description: "Customers report checkout fails intermittently with a 500 error from the payment provider.",
      priority: "URGENT",
    },
    {
      title: "Login page throws error on Safari",
      description: "Users on Safari 17 cannot log in; console shows a CORS error on the auth endpoint.",
      priority: "HIGH",
    },
    {
      title: "Dashboard chart labels overlap on mobile",
      description: "On small screens the revenue chart's axis labels overlap and become unreadable.",
      priority: "MEDIUM",
    },
    {
      title: "Typo in welcome email subject line",
      description: "The welcome email subject says 'Welcome to Oure App' instead of 'Our App'.",
      priority: "LOW",
    },
  ];

  for (const seed of ticketSeeds) {
    const now = new Date();
    const policy = DEFAULT_SLA_POLICIES[seed.priority]!;
    const firstResponseDueAt = computeDueAt(now, policy.firstResponseMinutes, timeZone, holidays);
    const resolutionDueAt = computeDueAt(now, policy.resolutionMinutes, timeZone, holidays);

    const ticket = await prisma.ticket.create({
      data: {
        title: seed.title,
        description: seed.description,
        priority: seed.priority,
        reporterId: reporter.id,
        firstResponseDueAt,
        resolutionDueAt,
      },
    });

    if (seed.priority === "URGENT") {
      // Demonstrate an assigned, in-progress, responded-to ticket.
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { assigneeId: agent.id, status: "IN_PROGRESS" },
      });
      await prisma.comment.create({
        data: { ticketId: ticket.id, authorId: agent.id, content: "Looking into this now — pulling logs." },
      });
      await prisma.ticket.update({ where: { id: ticket.id }, data: { firstResponseAt: new Date() } });
    }
  }

  console.log("Seed complete.");
  console.log("Reporter login: reporter@example.com / password123");
  console.log("Agent login:    agent@example.com / password123");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
