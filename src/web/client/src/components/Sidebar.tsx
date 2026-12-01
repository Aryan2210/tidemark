import type { TableInfo } from "../types";

interface Props {
  tables: TableInfo[];
  selected: string | null;
  onSelect: (table: string) => void;
}

export default function Sidebar({ tables, selected, onSelect }: Props) {
  return (
    <div className="sidebar">
      <div className="sidebar-header">
        <span className="dot" />
        Tidemark
      </div>
      <ul className="table-list">
        {tables.length === 0 && <li style={{ padding: 10, color: "var(--text-dim)" }}>No tables yet</li>}
        {tables.map((t) => (
          <li
            key={t.name}
            className={`table-list-item${selected === t.name ? " active" : ""}`}
            onClick={() => onSelect(t.name)}
          >
            <span>{t.name}</span>
            <span className="count">{t.rowCount}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
