"use client";
import { useEffect, useMemo, useState } from "react";

type ApiRes = {
  ok: boolean;
  folio: number;
  page: number;
  limit: number;
  total: number;
  totalAmount: number;
  pageAmount: number;
  order: string;
  dir: "ASC" | "DESC";
  columns: string[];
  like?: string;
  col?: string;
  rows: any[];
  error?: string;
};

export default function FolioTransactionsClient({ id, db, defaultFolio = 0 }: { id: string | number; db?: string; defaultFolio?: number; }) {
  const [folio, setFolio] = useState<number>(defaultFolio);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [order, setOrder] = useState<string>("");
  const [dir, setDir] = useState<"ASC" | "DESC">("DESC");
  const [col, setCol] = useState<string>("");
  const [like, setLike] = useState<string>("");
  const [rows, setRows] = useState<any[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [pageAmount, setPageAmount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  const hasPrev = page > 1;
  const hasNext = page * limit < total;

  const headerCols = useMemo(() => {
    if (rows && rows[0]) return Object.keys(rows[0]);
    return columns || [];
  }, [rows, columns]);

  async function load(p = page) {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams({
        page: String(p),
        limit: String(limit),
        dir,
      });
      if (db) sp.set("db", db);
      if (folio) sp.set("folio", String(folio));
      if (order) sp.set("order", order);
      if (col && like) { sp.set("col", col); sp.set("like", like); }
      const res = await fetch(`/api/bookings/${id}/folio?${sp.toString()}`);
      const d: ApiRes = await res.json();
      if (!d.ok) throw new Error(d.error || `Load failed (${(res as any).status})`);
      setRows(Array.isArray(d.rows) ? d.rows : []);
      setColumns(Array.isArray(d.columns) ? d.columns : []);
      setTotal(d.total || 0);
      setTotalAmount(d.totalAmount || 0);
      setPageAmount(d.pageAmount || 0);
      setPage(d.page || 1);
      setLimit(d.limit || 20);
      if (!order && d.order) setOrder(d.order);
      if (!col && d.col) setCol(d.col);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, db, folio, limit, order, dir]);

  function onClickHeader(c: string) {
    if (order === c) {
      setDir(dir === "ASC" ? "DESC" : "ASC");
    } else {
      setOrder(c);
      setDir("ASC");
    }
  }

  return (
    <div style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, background: "#fff" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <label>
          Folio:
          <select value={String(folio)} onChange={(e) => { setFolio(Number(e.target.value)); setPage(1); }} style={{ marginLeft: 6 }}>
            <option value="0">All</option>
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="4">4</option>
          </select>
        </label>
        <label>
          Limit:
          <select value={String(limit)} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} style={{ marginLeft: 6 }}>
            {[10,20,50,100].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Filter column:
          <select value={col} onChange={(e) => setCol(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="">-</option>
            {columns.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <input value={like} onChange={(e) => setLike(e.target.value)} placeholder="contains..." />
        <button onClick={() => load(1)} disabled={loading}>Apply</button>
        {loading && <small>Loading...</small>}
        {error && <small style={{ color: "crimson" }}>Error: {error}</small>}
      </div>

      <div style={{ marginTop: 8, display: "flex", gap: 12, flexWrap: "wrap" }}>
        <small><strong>Total rows:</strong> {total}</small>
        <small><strong>Total amount:</strong> {totalAmount.toLocaleString?.() ?? totalAmount}</small>
        <small><strong>Page amount:</strong> {pageAmount.toLocaleString?.() ?? pageAmount}</small>
        <small><strong>Order:</strong> {order} {dir}</small>
      </div>

      <div style={{ marginTop: 8, overflow: "auto" }}>
        <table>
          <thead>
            <tr>
              {headerCols.map((c) => (
                <th key={c} style={{ cursor: "pointer" }} onClick={() => onClickHeader(c)}>{c}{order===c? (dir==="ASC"?" ▲":" ▼"):""}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx}>
                {headerCols.map((c) => (
                  <td key={c}>{String(r?.[c] ?? "")}</td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={headerCols.length}>No data</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <button onClick={() => { const p = Math.max(1, page - 1); setPage(p); load(p); }} disabled={!hasPrev || loading}>Prev</button>
        <span>Page {page} / {Math.max(1, Math.ceil(total / Math.max(1, limit)))}</span>
        <button onClick={() => { const p = page + 1; setPage(p); load(p); }} disabled={!hasNext || loading}>Next</button>
      </div>
    </div>
  );
}
