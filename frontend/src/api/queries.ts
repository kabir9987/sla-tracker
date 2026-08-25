import { gqlRequest } from "./client";
import type {
  Priority,
  SLAState,
  Ticket,
  TicketConnection,
  TicketDashboard,
  TicketStatus,
  User,
  UserRole,
  Holiday,
} from "../types";

const TICKET_FIELDS = `
  id
  title
  description
  priority
  status
  createdAt
  firstResponseAt
  resolvedAt
  reporter { id name email role }
  assignee { id name email role }
  sla {
    firstResponseDueAt
    resolutionDueAt
    firstResponseState
    resolutionState
    firstResponseRemainingMinutes
    resolutionRemainingMinutes
  }
`;

export async function fetchTickets(filters: {
  status?: TicketStatus | null;
  priority?: Priority | null;
  assigneeId?: string | null;
  slaState?: SLAState | null;
  take?: number;
  cursor?: string | null;
}): Promise<TicketConnection> {
  const query = `
    query Tickets($status: TicketStatus, $priority: Priority, $assigneeId: ID, $slaState: SLAState, $take: Int, $cursor: String) {
      tickets(status: $status, priority: $priority, assigneeId: $assigneeId, slaState: $slaState, take: $take, cursor: $cursor) {
        nodes { ${TICKET_FIELDS} }
        pageInfo { hasNextPage endCursor }
      }
    }
  `;
  const data = await gqlRequest<{ tickets: TicketConnection }>(query, filters);
  return data.tickets;
}

export async function fetchTicket(id: string): Promise<Ticket | null> {
  const query = `
    query TicketDetail($id: ID!) {
      ticket(id: $id) {
        ${TICKET_FIELDS}
        comments { id content createdAt author { id name role } }
      }
    }
  `;
  const data = await gqlRequest<{ ticket: Ticket | null }>(query, { id });
  return data.ticket;
}

export async function fetchDashboard(): Promise<TicketDashboard> {
  const query = `
    query Dashboard {
      dashboard { openTickets inProgressTickets atRiskTickets breachedTickets }
    }
  `;
  const data = await gqlRequest<{ dashboard: TicketDashboard }>(query);
  return data.dashboard;
}

export async function fetchUsers(role?: UserRole | null): Promise<User[]> {
  const query = `
    query Users($role: UserRole) {
      users(role: $role) { id name email role }
    }
  `;
  const data = await gqlRequest<{ users: User[] }>(query, { role });
  return data.users;
}

export async function fetchHolidays(): Promise<Holiday[]> {
  const query = `query Holidays { holidays { id date name } }`;
  const data = await gqlRequest<{ holidays: Holiday[] }>(query);
  return data.holidays;
}

export async function fetchMe(): Promise<User | null> {
  const query = `query Me { me { id name email role } }`;
  const data = await gqlRequest<{ me: User | null }>(query);
  return data.me;
}

export async function createTicket(input: {
  title: string;
  description: string;
  priority: Priority;
}): Promise<Ticket> {
  const mutation = `
    mutation CreateTicket($title: String!, $description: String!, $priority: Priority!) {
      createTicket(title: $title, description: $description, priority: $priority) { ${TICKET_FIELDS} }
    }
  `;
  const data = await gqlRequest<{ createTicket: Ticket }>(mutation, input);
  return data.createTicket;
}

export async function assignTicket(ticketId: string, assigneeId: string): Promise<Ticket> {
  const mutation = `
    mutation AssignTicket($ticketId: ID!, $assigneeId: ID!) {
      assignTicket(ticketId: $ticketId, assigneeId: $assigneeId) { ${TICKET_FIELDS} }
    }
  `;
  const data = await gqlRequest<{ assignTicket: Ticket }>(mutation, { ticketId, assigneeId });
  return data.assignTicket;
}

export async function changeTicketStatus(ticketId: string, status: TicketStatus): Promise<Ticket> {
  const mutation = `
    mutation ChangeStatus($ticketId: ID!, $status: TicketStatus!) {
      changeTicketStatus(ticketId: $ticketId, status: $status) { ${TICKET_FIELDS} }
    }
  `;
  const data = await gqlRequest<{ changeTicketStatus: Ticket }>(mutation, { ticketId, status });
  return data.changeTicketStatus;
}

export async function resolveTicket(ticketId: string): Promise<Ticket> {
  const mutation = `
    mutation ResolveTicket($ticketId: ID!) {
      resolveTicket(ticketId: $ticketId) { ${TICKET_FIELDS} }
    }
  `;
  const data = await gqlRequest<{ resolveTicket: Ticket }>(mutation, { ticketId });
  return data.resolveTicket;
}

export async function addComment(ticketId: string, content: string) {
  const mutation = `
    mutation AddComment($ticketId: ID!, $content: String!) {
      addComment(ticketId: $ticketId, content: $content) {
        id content createdAt author { id name role }
      }
    }
  `;
  const data = await gqlRequest<{ addComment: { id: string } }>(mutation, { ticketId, content });
  return data.addComment;
}

export async function login(email: string, password: string) {
  const mutation = `
    mutation Login($email: String!, $password: String!) {
      login(email: $email, password: $password) { token user { id name email role } }
    }
  `;
  const data = await gqlRequest<{ login: { token: string; user: User } }>(mutation, { email, password });
  return data.login;
}

export async function register(input: { name: string; email: string; password: string; role: UserRole }) {
  const mutation = `
    mutation Register($name: String!, $email: String!, $password: String!, $role: UserRole!) {
      register(name: $name, email: $email, password: $password, role: $role) {
        token user { id name email role }
      }
    }
  `;
  const data = await gqlRequest<{ register: { token: string; user: User } }>(mutation, input);
  return data.register;
}
