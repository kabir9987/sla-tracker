import type { TicketDashboard } from "../types";

export function DashboardStats({ stats }: { stats: TicketDashboard }) {
  return (
    <div className="dashboard-stats">
      <div className="stat-card">
        <span className="stat-value">{stats.openTickets}</span>
        <span className="stat-label">Open</span>
      </div>
      <div className="stat-card">
        <span className="stat-value">{stats.inProgressTickets}</span>
        <span className="stat-label">In progress</span>
      </div>
      <div className="stat-card stat-warning">
        <span className="stat-value">{stats.atRiskTickets}</span>
        <span className="stat-label">At risk</span>
      </div>
      <div className="stat-card stat-danger">
        <span className="stat-value">{stats.breachedTickets}</span>
        <span className="stat-label">Breached</span>
      </div>
    </div>
  );
}
