import { queryResolvers } from "./query.js";
import { mutationResolvers } from "./mutation.js";
import { ticketResolvers } from "./ticket.js";
import { scalarResolvers } from "./scalars.js";

export const resolvers = {
  ...scalarResolvers,
  Query: queryResolvers,
  Mutation: mutationResolvers,
  Ticket: ticketResolvers,
};
