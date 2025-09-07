"use client";
export const dynamic = 'force-dynamic';
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

function todayIso() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

type Item = {
  id: number;
  guestName: string;
  room: string;
  checkin: string;
  checkout: string;
  status: string;
};

export default function DeparturesPage() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState("hhakfo");
  const [date, setDate] = useState(todayIso());
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notif, setNotif] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const inited = useRef(false);

  // hydrate from URL
  useEffect(() => {
    if (inited.current) return;
    const sp = new URLSearchParams(window.location.search);
    setDb(sp.get("db") || "hhakfo");
    setDate(sp.get("date") || todayIso());
    inited.current = true;
  }, []);

  // keep URL in sync
  useEffect(() => {
    if (!inited.current) return;
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    if (date) sp.set("date", date);
    const url = `${window.location.pathname}?${sp.toString()}`;
    window.history.replaceState({}, "", url);
  }, [db, date]);

  // React to external changes in ?db (from global Nav)
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || "hhakfo";
    if (spDb !== db) setDb(spDb);
  }, [searchParams, db]);

  async function load() {
    setLoading(true);
    setError("");
    setNotif(null);
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      if (date) sp.set("date", date);
      const res = await fetch(`/api/departures?${sp.toString()}`);
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      setItems((d.items || []) as Item[]);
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
  }, [db, date]);

  async function updateStatus(id: number, status: "checked_out" | "canceled" | "confirmed" | "pending") {
    try {
      setUpdatingId(id);
      setNotif({ type: 'info', message: 'Updating status…' });
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/bookings/${id}?${sp.toString()}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      setNotif({ type: 'success', message: 'Status updated.' });
      await load();
    } catch (e: any) {
      setNotif({ type: 'error', message: e?.message || String(e) });
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <section className="full-bleed page-1080 tight-80 with-left-gap" style={{ ["--left-gap" as any]: "20px" }}>
      <h2>Departures</h2>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label>
          DB:
          <select value={db} onChange={(e) => setDb(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="hhakfo">hhakfo</option>
            <option value="hhakfo_back">hhakfo_back</option>
          </select>
        </label>
        <label>
          Date:
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ marginLeft: 6 }} />
        </label>
        <button onClick={load} disabled={loading}>Refresh</button>
        {loading && <small>Loading...</small>}
        {error && <small style={{ color: "crimson" }}>Error: {error}</small>}
        {notif && (
          <small style={{ marginLeft: 8, color: notif.type === 'error' ? 'crimson' : notif.type === 'success' ? 'green' : '#555' }}>
            {notif.message}
          </small>
        )}
      </div>

      <div style={{ marginTop: 12 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Room</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Guest</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Check-in</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Check-out</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Status</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td>{r.room}</td>
                <td>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <Link href={`/bookings/${r.id}${db ? `?db=${encodeURIComponent(db)}` : ""}`}>{r.guestName}</Link>
                    <small>
                      <Link href={`/customers/${r.id}${db ? `?db=${encodeURIComponent(db)}` : ""}`}>Customer</Link>
                    </small>
                  </div>
                </td>
                <td>{r.checkin}</td>
                <td>{r.checkout}</td>
                <td>{r.status}</td>
                <td>
                  <button onClick={() => updateStatus(r.id, "checked_out")} disabled={updatingId === r.id || loading} style={{ marginRight: 6 }}>Check-out</button>
                  <button onClick={() => updateStatus(r.id, "canceled")} disabled={updatingId === r.id || loading} style={{ color: "crimson" }}>Cancel</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !items.length && (
          <div style={{ marginTop: 8, color: "#666" }}>No departures for {date}.</div>
        )}
      </div>
    </section>
  );
}
