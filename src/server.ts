import "dotenv/config";
import { createServer } from "node:http";
import { createYoga } from "graphql-yoga";
import { schema } from "./graphql/schema/index.js";
import { buildContext } from "./auth/context.js";
import { AppError } from "./errors.js";

const yoga = createYoga({
  schema,
  context: async ({ request }) => buildContext(request),
  graphqlEndpoint: "/graphql",
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
  maskedErrors: {
    // Anything that isn't one of our known AppErrors is masked as a generic
    // internal error (so raw stack traces / DB errors never leak to
    // clients), while AppErrors keep their code + message intact.
    isDev: process.env.NODE_ENV !== "production",
    maskError(error, message) {
      if (error instanceof AppError) return error;
      const original = (error as { originalError?: unknown })?.originalError;
      if (original instanceof AppError) return original;
      console.error(error);
      return new Error(message);
    },
  },
});

const server = createServer(yoga);
const port = Number(process.env.PORT ?? 4000);

server.listen(port, () => {
  console.log(`GraphQL Yoga server running at http://localhost:${port}/graphql`);
});
