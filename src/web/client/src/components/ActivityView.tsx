import type { TimelineResponse } from "../types";
import { relativeTime } from "./ui";

/** Every committed version (transaction), newest first. */
export default function ActivityView({ timeline, onOpen }: { timeline: TimelineResponse | null; onOpen: (txId: number) => void }) {
  if (!timeline) return <div className="empty-state">Loading…</div>;
  const tags = new Map(timeline.snapshots.map((s) => [s.txId, s.tag]));
  const items = [...timeline.tx].reverse();
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Activity</h1>
          <p>Every write is a version. Click one to open the Time Machine there.</p>
        </div>
      </div>
      {items.length === 0 ? (
        <div className="empty-state">No writes yet.</div>
      ) : (
        <ul className="activity-list">
          {items.map((t) => (
            <li key={t.tx_id} className="activity-item" style={{ cursor: "pointer" }} onClick={() => onOpen(t.tx_id)}>
              <span className="v">v{t.tx_id}</span>
              <span>
                <span>{t.label ?? "write"}</span>
                {tags.has(t.tx_id) && (
                  <span className="pill neutral" style={{ marginLeft: 8, color: "var(--violet)" }}>
                    {tags.get(t.tx_id)}
                  </span>
                )}
                <div className="who">by {t.changed_by}</div>
              </span>
              <span className="time" title={new Date(t.changed_at).toLocaleString()}>
                {relativeTime(t.changed_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
