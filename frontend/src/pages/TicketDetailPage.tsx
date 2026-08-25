import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  addComment,
  assignTicket,
  changeTicketStatus,
  fetchTicket,
  fetchUsers,
  resolveTicket,
} from "../api/queries";
import { GraphQLRequestError } from "../api/client";
import type { Ticket, TicketStatus, User } from "../types";
import { SlaBadge } from "../components/SlaBadge";
import { ErrorBanner } from "../components/ErrorBanner";

const NEXT_STATUS_OPTIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ["IN_PROGRESS"],
  IN_PROGRESS: ["RESOLVED", "OPEN"],
  RESOLVED: ["CLOSED", "OPEN"],
  CLOSED: ["OPEN"],
};

export function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [agents, setAgents] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [commentText, setCommentText] = useState("");
  const [posting, setPosting] = useState(false);

  const isAgent = user?.role === "AGENT";

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [ticketData, agentsData] = await Promise.all([fetchTicket(id), fetchUsers("AGENT")]);
      if (!ticketData) {
        setError({ message: "Ticket not found.", code: "TICKET_NOT_FOUND" });
      } else {
        setTicket(ticketData);
      }
      setAgents(agentsData);
    } catch (err) {
      if (err instanceof GraphQLRequestError) {
        if (err.code === "UNAUTHORIZED") {
          logout();
          navigate("/login");
          return;
        }
        setError({ message: err.message, code: err.code });
      } else {
        setError({ message: "Failed to load ticket." });
      }
    } finally {
      setLoading(false);
    }
  }, [id, logout, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleAssign(assigneeId: string) {
    if (!ticket || !assigneeId) return;
    setError(null);
    try {
      await assignTicket(ticket.id, assigneeId);
      load();
    } catch (err) {
      if (err instanceof GraphQLRequestError) setError({ message: err.message, code: err.code });
      else setError({ message: "Failed to assign ticket." });
    }
  }

  async function handleStatusChange(status: TicketStatus) {
    if (!ticket) return;
    setError(null);
    try {
      if (status === "RESOLVED") {
        await resolveTicket(ticket.id);
      } else {
        await changeTicketStatus(ticket.id, status);
      }
      load();
    } catch (err) {
      if (err instanceof GraphQLRequestError) setError({ message: err.message, code: err.code });
      else setError({ message: "Failed to change ticket status." });
    }
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    if (!ticket || !commentText.trim()) return;
    setPosting(true);
    setError(null);
    try {
      await addComment(ticket.id, commentText.trim());
      setCommentText("");
      load();
    } catch (err) {
      if (err instanceof GraphQLRequestError) setError({ message: err.message, code: err.code });
      else setError({ message: "Failed to add comment." });
    } finally {
      setPosting(false);
    }
  }

  if (loading) return <div className="page"><p className="loading">Loading ticket...</p></div>;

  if (!ticket) {
    return (
      <div className="page">
        <Link to="/">&larr; Back to tickets</Link>
        {error && <ErrorBanner message={error.message} code={error.code} />}
      </div>
    );
  }

  return (
    <div className="page">
      <Link to="/">&larr; Back to tickets</Link>
      {error && <ErrorBanner message={error.message} code={error.code} />}

      <div className="ticket-detail-header">
        <h1>{ticket.title}</h1>
        <div className="pill-row">
          <span className={`priority-pill priority-${ticket.priority.toLowerCase()}`}>{ticket.priority}</span>
          <span className={`status-pill status-${ticket.status.toLowerCase()}`}>{ticket.status}</span>
        </div>
      </div>

      <p className="ticket-description">{ticket.description}</p>

      <div className="ticket-meta-grid">
        <div>
          <span className="meta-label">Reporter</span>
          <span>{ticket.reporter.name}</span>
        </div>
        <div>
          <span className="meta-label">Assignee</span>
          <span>{ticket.assignee ? ticket.assignee.name : "Unassigned"}</span>
        </div>
        <div>
          <span className="meta-label">Created</span>
          <span>{new Date(ticket.createdAt).toLocaleString()}</span>
        </div>
        <div>
          <span className="meta-label">First response SLA</span>
          <SlaBadge
            state={ticket.sla.firstResponseState}
            remainingMinutes={ticket.sla.firstResponseRemainingMinutes}
            completed={Boolean(ticket.firstResponseAt)}
          />
        </div>
        <div>
          <span className="meta-label">Resolution SLA</span>
          <SlaBadge
            state={ticket.sla.resolutionState}
            remainingMinutes={ticket.sla.resolutionRemainingMinutes}
            completed={Boolean(ticket.resolvedAt)}
          />
        </div>
      </div>

      {isAgent && (
        <div className="agent-actions">
          <label>
            Assign to
            <select value={ticket.assignee?.id ?? ""} onChange={(e) => handleAssign(e.target.value)}>
              <option value="">Unassigned</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <div className="status-actions">
            {NEXT_STATUS_OPTIONS[ticket.status].map((next) => (
              <button key={next} className="secondary" onClick={() => handleStatusChange(next)}>
                {next === "RESOLVED" ? "Resolve" : next === "OPEN" ? "Reopen" : `Move to ${next.replace("_", " ")}`}
              </button>
            ))}
          </div>
        </div>
      )}

      <section className="comments-section">
        <h2>Comments</h2>
        <ul className="comment-list">
          {ticket.comments.map((c) => (
            <li key={c.id} className="comment-item">
              <div className="comment-header">
                <strong>{c.author.name}</strong>
                <span className="role-tag">{c.author.role}</span>
                <span className="muted">{new Date(c.createdAt).toLocaleString()}</span>
              </div>
              <p>{c.content}</p>
            </li>
          ))}
          {ticket.comments.length === 0 && <p className="empty-state">No comments yet.</p>}
        </ul>

        <form className="comment-form" onSubmit={handleAddComment}>
          <textarea
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Add a comment..."
            rows={3}
          />
          <button type="submit" disabled={posting || !commentText.trim()}>
            {posting ? "Posting..." : "Post comment"}
          </button>
        </form>
      </section>
    </div>
  );
}
