import type { SnapshotEntry, TableInfo } from "../types";
import type { SavedQuery } from "../lib";
import { Star, TableIcon, Tag } from "./icons";

interface Props {
  tables: TableInfo[];
  selected: string | null;
  onSelect: (table: string) => void;
  snapshots: SnapshotEntry[];
  onSnapshot: (s: SnapshotEntry) => void;
  saved: SavedQuery[];
  onSaved: (q: SavedQuery) => void;
}

export default function Sidebar({ tables, selected, onSelect, snapshots, onSnapshot, saved, onSaved }: Props) {
  return (
    <aside className="sidebar">
      <section className="side-section">
        <div className="side-title">
          Tables <span>{tables.length}</span>
        </div>
        <ul className="side-list">
          {tables.length === 0 && <li className="side-empty">No tables yet</li>}
          {tables.map((t) => (
            <li
              key={t.name}
              className={`side-item${selected === t.name ? " active" : ""}`}
              onClick={() => onSelect(t.name)}
            >
              <TableIcon className="icon" />
              <span className="name">{t.name}</span>
              <span className="meta">{t.rowCount}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="side-section">
        <div className="side-title">
          Snapshots <span>{snapshots.length}</span>
        </div>
        <ul className="side-list">
          {snapshots.length === 0 && <li className="side-empty">None yet</li>}
          {snapshots.map((s) => (
            <li key={s.tag} className="side-item" onClick={() => onSnapshot(s)} title="Open in Time Machine">
              <Tag className="icon" />
              <span className="name">{s.tag}</span>
              <span className="meta">v{s.txId}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="side-section">
        <div className="side-title">
          Saved queries <span>{saved.length}</span>
        </div>
        <ul className="side-list">
          {saved.length === 0 && <li className="side-empty">Save a query from the SQL tab</li>}
          {saved.map((q) => (
            <li key={q.id} className="side-item" onClick={() => onSaved(q)} title={q.sql}>
              <Star className="icon" />
              <span className="name">{q.name}</span>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
