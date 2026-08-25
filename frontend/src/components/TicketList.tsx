import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { Ticket } from "../types";
import { SlaBadge } from "./SlaBadge";

type SortKey = "createdAt" | "priority" | "status";

const PRIORITY_WEIGHT: Record<string, number> = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

export function TicketList({ tickets }: { tickets: Ticket[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const sorted = useMemo(() => {
    const copy = [...tickets];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "createdAt") cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      else if (sortKey === "priority") cmp = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
      else if (sortKey === "status") cmp = a.status.localeCompare(b.status);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [tickets, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  if (tickets.length === 0) {
    return <p className="empty-state">No tickets match the current filters.</p>;
  }

  return (
    <table className="ticket-table">
      <thead>
        <tr>
          <th>ID</th>
          <th>Title</th>
          <th className="sortable" onClick={() => toggleSort("priority")}>
            Priority {sortKey === "priority" ? (sortDir === "asc" ? "\u2191" : "\u2193") : ""}
          </th>
          <th className="sortable" onClick={() => toggleSort("status")}>
            Status {sortKey === "status" ? (sortDir === "asc" ? "\u2191" : "\u2193") : ""}
          </th>
          <th>Assignee</th>
          <th>First response</th>
          <th>Resolution</th>
          <th className="sortable" onClick={() => toggleSort("createdAt")}>
            Created {sortKey === "createdAt" ? (sortDir === "asc" ? "\u2191" : "\u2193") : ""}
          </th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((ticket) => (
          <tr key={ticket.id}>
            <td>
              <Link to={`/tickets/${ticket.id}`}>#{ticket.id.slice(0, 8)}</Link>
            </td>
            <td className="ticket-title-cell">
              <Link to={`/tickets/${ticket.id}`}>{ticket.title}</Link>
            </td>
            <td>
              <span className={`priority-pill priority-${ticket.priority.toLowerCase()}`}>
                {ticket.priority}
              </span>
            </td>
            <td>
              <span className={`status-pill status-${ticket.status.toLowerCase()}`}>{ticket.status}</span>
            </td>
            <td>{ticket.assignee ? ticket.assignee.name : <span className="muted">Unassigned</span>}</td>
            <td>
              <SlaBadge
                state={ticket.sla.firstResponseState}
                remainingMinutes={ticket.sla.firstResponseRemainingMinutes}
                completed={Boolean(ticket.firstResponseAt)}
              />
            </td>
            <td>
              <SlaBadge
                state={ticket.sla.resolutionState}
                remainingMinutes={ticket.sla.resolutionRemainingMinutes}
                completed={Boolean(ticket.resolvedAt)}
              />
            </td>
            <td className="muted">{new Date(ticket.createdAt).toLocaleString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
