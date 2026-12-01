import { useEffect, useState } from "react";
import { api } from "../api";
import type { DiffEntry, TimelineResponse } from "../types";

interface Props {
  table: string;
}

export default function DiffPanel({ table }: Props) {
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [from, setFrom] = useState("v1");
  const [to, setTo] = useState("NOW");
  const [entries, setEntries] = useState<DiffEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.getTimeline().then(setTimeline);
  }, []);

  async function runDiff() {
    setError(null);
    setLoading(true);
    try {
      const res = await api.getDiff(table, from, to);
      setEntries(res.entries);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setEntries(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="toolbar">
        <div className="form-row">
          <label>From</label>
          <input list="tidemark-time-points" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="form-row">
          <label>To</label>
          <input list="tidemark-time-points" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <button className="btn primary" onClick={runDiff} disabled={loading}>
          {loading ? "Diffing…" : "Show diff"}
        </button>
      </div>
      <datalist id="tidemark-time-points">
        <option value="NOW" />
        {timeline?.tx.map((t) => <option key={t.tx_id} value={`v${t.tx_id}`} />)}
        {timeline?.snapshots.map((s) => <option key={s.tag} value={s.tag} />)}
      </datalist>

      {error && <div className="error-banner">{error}</div>}

      {entries && (
        <table className="grid">
          <thead>
            <tr>
              <th>change</th>
              <th>row_id</th>
              <th>column</th>
              <th>old_value</th>
              <th>new_value</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e, i) => (
              <tr key={i} className={`row-${e.change}`}>
                <td>
                  <span className={`pill ${e.change}`}>{e.change}</span>
                </td>
                <td>{e.rowId}</td>
                <td>{e.column}</td>
                <td>{e.oldValue || <em>NULL</em>}</td>
                <td>{e.newValue || <em>NULL</em>}</td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr>
                <td colSpan={5} className="empty-state">
                  No differences between these two points.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
