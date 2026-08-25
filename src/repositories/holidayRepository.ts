import { prisma } from "../db/client.js";

export const holidayRepository = {
  findAll() {
    return prisma.holiday.findMany({ orderBy: { date: "asc" } });
  },
};
