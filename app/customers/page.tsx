"use client";
export const dynamic = 'force-dynamic';
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

type Row = {
  id: number;
  name: string;
  stays: number;
  lastCheckin: string;
  lastCheckout: string;
};

export default function CustomersPage() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState("hhakfo");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 50;
  const inited = useRef(false);

  // hydrate from URL
  useEffect(() => {
    if (inited.current) return;
    const sp = new URLSearchParams(window.location.search);
    setDb(sp.get("db") || "hhakfo");
    setQ(sp.get("q") || "");
    setPage(Number(sp.get("page") || 1));
    inited.current = true;
  }, []);

  // keep URL in sync
  useEffect(() => {
    if (!inited.current) return;
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    if (q) sp.set("q", q);
    if (page > 1) sp.set("page", String(page));
    const url = `${window.location.pathname}?${sp.toString()}`;
    window.history.replaceState({}, "", url);
  }, [db, q, page]);

  // react to external ?db changes
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || "hhakfo";
    if (spDb !== db) setDb(spDb);
  }, [searchParams, db]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      if (q) sp.set("q", q);
      if (page > 1) sp.set("page", String(page));
      sp.set("limit", String(limit));
      const res = await fetch(`/api/customers?${sp.toString()}`);
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      setItems((d.items || []) as Row[]);
      setTotal(Number(d.total || 0));
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!inited.current) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, q, page]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <section className="full-bleed page-1080 tight-80 with-left-gap" style={{ ["--left-gap" as any]: "20px" }}>
      <h2>Customers</h2>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label>
          DB:
          <select value={db} onChange={(e) => { setDb(e.target.value); setPage(1); }} style={{ marginLeft: 6 }}>
            <option value="hhakfo">hhakfo</option>
            <option value="hhakfo_back">hhakfo_back</option>
          </select>
        </label>
        <label>
          Search:
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Name..." style={{ marginLeft: 6, minWidth: 220 }} />
        </label>
        <button onClick={() => { setPage(1); load(); }} disabled={loading}>Search</button>
        {loading && <small>Loading...</small>}
        {error && <small style={{ color: "crimson" }}>Error: {error}</small>}
      </div>

      <div style={{ marginTop: 12 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Name</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Stays</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Last Check-in</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Last Check-out</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={`${r.id}-${r.name}`}>
                <td>{r.name}</td>
                <td>{r.stays}</td>
                <td>{r.lastCheckin}</td>
                <td>{r.lastCheckout}</td>
                <td>
                  <Link href={`/customers/${r.id}${db ? `?db=${encodeURIComponent(db)}` : ""}`}>View</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !items.length && (
          <div style={{ marginTop: 8, color: "#666" }}>No customers found.</div>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Prev</button>
        <span>Page {page} / {totalPages}</span>
        <button disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</button>
      </div>
    </section>
  );
}
