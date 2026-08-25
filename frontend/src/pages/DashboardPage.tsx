import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { fetchDashboard, fetchTickets, fetchUsers } from "../api/queries";
import { GraphQLRequestError } from "../api/client";
import type { Priority, SLAState, Ticket, TicketDashboard, TicketStatus, User } from "../types";
import { DashboardStats } from "../components/DashboardStats";
import { TicketList } from "../components/TicketList";
import { CreateTicketModal } from "../components/CreateTicketModal";
import { ErrorBanner } from "../components/ErrorBanner";

export function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [stats, setStats] = useState<TicketDashboard | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [agents, setAgents] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [statusFilter, setStatusFilter] = useState<TicketStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<Priority | "">("");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("");
  const [slaFilter, setSlaFilter] = useState<SLAState | "">("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashboardData, ticketsData, agentsData] = await Promise.all([
        fetchDashboard(),
        fetchTickets({
          status: statusFilter || null,
          priority: priorityFilter || null,
          assigneeId: assigneeFilter || null,
          slaState: slaFilter || null,
          take: 50,
        }),
        fetchUsers("AGENT"),
      ]);
      setStats(dashboardData);
      setTickets(ticketsData.nodes);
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
        setError({ message: "Failed to load tickets." });
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, assigneeFilter, slaFilter, logout, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="page">
      <header className="app-header">
        <h1>Support Ticket &amp; SLA Tracker</h1>
        <div className="header-right">
          <span className="current-user">
            {user?.name} <span className="role-tag">{user?.role}</span>
          </span>
          <button className="secondary" onClick={() => { logout(); navigate("/login"); }}>
            Log out
          </button>
        </div>
      </header>

      {error && <ErrorBanner message={error.message} code={error.code} />}

      {stats && <DashboardStats stats={stats} />}

      <div className="toolbar">
        <div className="filters">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as TicketStatus | "")}>
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as Priority | "")}
          >
            <option value="">All priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
          <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
            <option value="">All assignees</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <select value={slaFilter} onChange={(e) => setSlaFilter(e.target.value as SLAState | "")}>
            <option value="">All SLA states</option>
            <option value="ON_TRACK">On track</option>
            <option value="AT_RISK">At risk</option>
            <option value="BREACHED">Breached</option>
          </select>
        </div>
        <button onClick={() => setShowCreate(true)}>+ New ticket</button>
      </div>

      {loading ? <p className="loading">Loading tickets...</p> : <TicketList tickets={tickets} />}

      {showCreate && (
        <CreateTicketModal
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            load();
          }}
        />
      )}
    </div>
  );
}
