"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

type PingRes = { ok: boolean; version?: string; db?: string; error?: string };

type TablesRes = { ok: boolean; tables?: string[]; error?: string };

const DBS = [
  { id: "hhakfo", label: "hhakfo (หลัก)" },
  { id: "hhakfo_back", label: "hhakfo_back (สำรอง)" },
];

export default function DbBrowser() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState<string>(DBS[0].id);
  const [ping, setPing] = useState<PingRes | null>(null);
  const [tables, setTables] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");

  const [table, setTable] = useState<string>("");
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [order, setOrder] = useState<string>("");
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const [filterCol, setFilterCol] = useState<string>("");
  const [like, setLike] = useState<string>("");
  const [loadingTable, setLoadingTable] = useState(false);
  const [errorTable, setErrorTable] = useState<string>("");

  const inited = useRef(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [p, t] = await Promise.all([
        fetch(`/api/db/ping?db=${encodeURIComponent(db)}`).then((r) => r.json()),
        fetch(`/api/db/tables?db=${encodeURIComponent(db)}`).then((r) => r.json()),
      ]);
      setPing(p);
      if (!p.ok) setError(p.error || "Ping failed");
      if (t.ok) {
        setTables(t.tables || []);
        // Reset selection if current table not in list
        if (table && !(t.tables || []).includes(table)) {
          setTable("");
          setColumns([]);
          setRows([]);
          setTotal(0);
          setPage(1);
        }
      }
      else setError(t.error || "List tables failed");
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  // Hydrate from URL on first load
  useEffect(() => {
    if (inited.current) return;
    const spDb = searchParams.get("db") || DBS[0].id;
    setDb(spDb);
    inited.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep URL in sync with local db changes
  useEffect(() => {
    if (!inited.current) return;
    const sp = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
    if (db) sp.set("db", db); else sp.delete("db");
    const url = `${typeof window !== "undefined" ? window.location.pathname : "/db"}?${sp.toString()}`;
    if (typeof window !== "undefined") window.history.replaceState({}, "", url);
  }, [db]);

  // React to external changes (Nav) by syncing local db
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || DBS[0].id;
    if (spDb !== db) setDb(spDb);
  }, [searchParams, db]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  async function fetchColumns(tbl: string) {
    setErrorTable("");
    try {
      const res = await fetch(`/api/db/describe?db=${encodeURIComponent(db)}&table=${encodeURIComponent(tbl)}`);
      const d = await res.json();
      if (!d.ok) throw new Error(d.error || "Describe failed");
      const cols: string[] = (d.columns || []).map((c: any) => c.Field).filter(Boolean);
      setColumns(cols);
      // Initialize order/filter if empty
      if (!order && cols.length) setOrder(cols[0]);
      if (!filterCol && cols.length) setFilterCol(cols[0]);
    } catch (e: any) {
      setErrorTable(e?.message || String(e));
    }
  }

  async function fetchRows(opts?: { page?: number }) {
    if (!table) return;
    setLoadingTable(true);
    setErrorTable("");
    try {
      const p = typeof opts?.page === "number" ? opts!.page : page;
      const sp = new URLSearchParams({
        db,
        table,
        page: String(p),
        limit: String(limit),
        order: order || "",
        dir,
      });
      if (filterCol && like) {
        sp.set("col", filterCol);
        sp.set("like", like);
      }
      const res = await fetch(`/api/db/query?${sp.toString()}`);
      const d = await res.json();
      if (!d.ok) throw new Error(d.error || "Query failed");
      setRows(Array.isArray(d.rows) ? d.rows : []);
      setTotal(Number(d.total) || 0);
      if (d.order) setOrder(d.order);
      if (typeof opts?.page === "number") setPage(opts.page!);
    } catch (e: any) {
      setErrorTable(e?.message || String(e));
    } finally {
      setLoadingTable(false);
    }
  }

  function selectTable(tbl: string) {
    setTable(tbl);
    setPage(1);
    setOrder("");
    setDir("asc");
    setFilterCol("");
    setLike("");
    setRows([]);
    setTotal(0);
    fetchColumns(tbl).then(() => fetchRows({ page: 1 }));
  }

  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <label>
          Database:
          <select
            value={db}
            onChange={(e) => setDb(e.target.value)}
            style={{ marginLeft: 8 }}
          >
            {DBS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <button onClick={load} disabled={loading}>
          Refresh
        </button>
        {loading && <small>Loading...</small>}
      </div>

      {error && (
        <p style={{ color: "crimson" }}>
          Error: {error}
        </p>
      )}

      <div style={{ marginTop: 12 }}>
        <h3>Ping</h3>
        <pre style={{ background: "#f7f7f7", padding: 8 }}>
          {JSON.stringify(ping, null, 2)}
        </pre>
      </div>

      <div style={{ marginTop: 12 }}>
        <h3>Tables</h3>
        <ul>
          {tables.map((t) => (
            <li key={t}>
              <button onClick={() => selectTable(t)} style={{ background: "none", border: "none", color: "#1976d2", cursor: "pointer" }}>
                {t}
              </button>
              {table === t && <strong> ← selected</strong>}
            </li>
          ))}
        </ul>
      </div>

      {table && (
        <div style={{ marginTop: 12 }}>
          <h3>Table: {table}</h3>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <label>
              Order:
              <select value={order} onChange={(e) => setOrder(e.target.value)} style={{ marginLeft: 6 }}>
                {columns.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Dir:
              <select value={dir} onChange={(e) => setDir(e.target.value as any)} style={{ marginLeft: 6 }}>
                <option value="asc">ASC</option>
                <option value="desc">DESC</option>
              </select>
            </label>
            <label>
              Filter col:
              <select value={filterCol} onChange={(e) => setFilterCol(e.target.value)} style={{ marginLeft: 6 }}>
                <option value="">-</option>
                {columns.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Like:
              <input value={like} onChange={(e) => setLike(e.target.value)} placeholder="contains..." style={{ marginLeft: 6 }} />
            </label>
            <label>
              Limit:
              <select value={String(limit)} onChange={(e) => setLimit(Number(e.target.value))} style={{ marginLeft: 6 }}>
                {[10,20,50,100].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <button onClick={() => fetchRows({ page: 1 })} disabled={loadingTable}>Apply</button>
            {loadingTable && <small>Loading...</small>}
            {errorTable && <small style={{ color: "crimson" }}>Error: {errorTable}</small>}
          </div>

          <div style={{ marginTop: 8, overflow: "auto" }}>
            <table>
              <thead>
                <tr>
                  {(rows[0] ? Object.keys(rows[0]) : columns).map((c: string) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  <tr key={idx}>
                    {(rows[0] ? Object.keys(rows[0]) : columns).map((c: string) => (
                      <td key={c}>{String(r?.[c] ?? "")}</td>
                    ))}
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={(rows[0] ? Object.keys(rows[0]) : columns).length}>No data</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
            <button onClick={() => fetchRows({ page: Math.max(1, page - 1) })} disabled={loadingTable || page <= 1}>Prev</button>
            <span>Page {page} / {Math.max(1, Math.ceil(total / Math.max(1, limit)))}</span>
            <button onClick={() => fetchRows({ page: page + 1 })} disabled={loadingTable || page >= Math.ceil(total / Math.max(1, limit))}>Next</button>
            <span>Rows: {rows.length} / Total: {total}</span>
          </div>
        </div>
      )}
    </div>
  );
}
