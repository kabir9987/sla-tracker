import type { SLAState } from "../types";

function formatRemaining(minutes: number): string {
  if (minutes <= 0) return "0m";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${mins}m`;
}

const STATE_META: Record<SLAState, { label: string; icon: string; className: string }> = {
  ON_TRACK: { label: "On track", icon: "\u{1F7E2}", className: "sla-badge sla-on-track" },
  AT_RISK: { label: "At risk", icon: "\u{1F7E0}", className: "sla-badge sla-at-risk" },
  BREACHED: { label: "Breached", icon: "\u{1F534}", className: "sla-badge sla-breached" },
};

export function SlaBadge({
  state,
  remainingMinutes,
  completed,
}: {
  state: SLAState;
  remainingMinutes: number;
  completed?: boolean;
}) {
  const meta = STATE_META[state];
  const detail = completed ? "Met" : state === "BREACHED" ? "Breached" : formatRemaining(remainingMinutes);
  return (
    <span className={meta.className} title={meta.label}>
      {meta.icon} {detail}
    </span>
  );
}
