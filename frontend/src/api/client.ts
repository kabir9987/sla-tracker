const API_URL = import.meta.env.VITE_GRAPHQL_URL ?? "http://localhost:4000/graphql";

export class GraphQLRequestError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

export async function gqlRequest<TData>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<TData> {
  const token = localStorage.getItem("sla_tracker_token");

  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });

  const json = await res.json();

  if (json.errors && json.errors.length > 0) {
    const first = json.errors[0];
    throw new GraphQLRequestError(first.message, first.extensions?.code);
  }

  return json.data as TData;
}
