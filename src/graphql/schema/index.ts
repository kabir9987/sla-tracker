import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { resolvers } from "../resolvers/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const typesSdl = readFileSync(join(__dirname, "types.graphql"), "utf-8");
const rootSdl = readFileSync(join(__dirname, "root.graphql"), "utf-8");

export const schema = makeExecutableSchema({
  typeDefs: [typesSdl, rootSdl],
  resolvers,
});
