import type { TableInfo } from "../types";

export default function SchemaView({ tables }: { tables: TableInfo[] }) {
  if (tables.length === 0) {
    return <div className="empty-state">No tables yet. Create one from the SQL tab.</div>;
  }
  return (
    <div className="schema-grid">
      {tables.map((t) => (
        <div className="schema-card" key={t.name}>
          <div className="schema-card-header">
            {t.name} <span className="rows">{t.rowCount} rows</span>
          </div>
          <ul>
            {t.columns.map((c) => {
              const fk = t.foreignKeys.find((f) => f.from === c.name);
              return (
                <li key={c.name}>
                  <span className={c.pk ? "pk" : ""}>
                    {c.pk ? "◆ " : ""}
                    {c.name}
                  </span>
                  <span className="type">
                    {c.type || "ANY"}
                    {c.notnull ? " NOT NULL" : ""}
                    {fk && (
                      <span className="fk-note">
                        {" "}
                        → {fk.table}.{fk.to}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
