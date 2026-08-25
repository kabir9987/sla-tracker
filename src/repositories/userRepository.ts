import type { UserRole } from "@prisma/client";
import { prisma } from "../db/client.js";

export const userRepository = {
  findById(id: string) {
    return prisma.user.findUnique({ where: { id } });
  },

  findByEmail(email: string) {
    return prisma.user.findUnique({ where: { email } });
  },

  findMany(role?: UserRole | null) {
    return prisma.user.findMany({
      where: role ? { role } : undefined,
      orderBy: { name: "asc" },
    });
  },

  create(data: { name: string; email: string; passwordHash: string; role: UserRole }) {
    return prisma.user.create({ data });
  },
};
