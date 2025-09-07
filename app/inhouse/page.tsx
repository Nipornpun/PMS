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

export default function InHousePage() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState("hhakfo");
  const [date, setDate] = useState(todayIso());
  const [building, setBuilding] = useState("");
  const [floorid, setFloorid] = useState("");
  const [floorids, setFloorids] = useState<string[]>([]);
  const [buildings, setBuildings] = useState<string[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inited = useRef(false);

  // hydrate from URL
  useEffect(() => {
    if (inited.current) return;
    const sp = new URLSearchParams(window.location.search);
    setDb(sp.get("db") || "hhakfo");
    setDate(sp.get("date") || todayIso());
    setBuilding(sp.get("building") || "");
    setFloorid(sp.get("floorid") || "");
    inited.current = true;
  }, []);

  // keep URL in sync
  useEffect(() => {
    if (!inited.current) return;
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    if (date) sp.set("date", date);
    if (building) sp.set("building", building);
    if (floorid) sp.set("floorid", floorid);
    const url = `${window.location.pathname}?${sp.toString()}`;
    window.history.replaceState({}, "", url);
  }, [db, date, building, floorid]);

  // React to external changes in ?db (from global Nav)
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || "hhakfo";
    if (spDb !== db) setDb(spDb);
  }, [searchParams, db]);

  // load room meta for dropdowns when DB changes
  useEffect(() => {
    if (!inited.current) return;
    (async () => {
      try {
        const res = await fetch(`/api/rooms/meta?db=${encodeURIComponent(db)}`);
        const d = await res.json();
        if (!res.ok || d?.ok === false) throw new Error(d?.error || `Meta ${res.status}`);
        setFloorids((d.floorids || []).map((x: any) => String(x)));
        setBuildings(d.buildings || []);
      } catch (e) {
        // non-fatal
        console.warn("Failed loading rooms meta:", e);
      }
    })();
  }, [db]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      if (date) sp.set("date", date);
      if (building) sp.set("building", building);
      if (floorid) sp.set("floorid", floorid);
      const res = await fetch(`/api/inhouse?${sp.toString()}`);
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
  }, [db, date, building, floorid]);

  async function updateStatus(id: number, status: "checked_out" | "canceled" | "confirmed" | "pending") {
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/bookings/${id}?${sp.toString()}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      await load();
    } catch (e: any) {
      alert(e?.message || String(e));
    }
  }

  return (
    <section className="full-bleed page-1080 tight-80 with-left-gap" style={{ ["--left-gap" as any]: "20px" }}>
      <h2>In-House</h2>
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
        <label>
          Building:
          <select value={building} onChange={(e) => setBuilding(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="">All</option>
            {buildings.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
        <label>
          Floor:
          <select value={floorid} onChange={(e) => setFloorid(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="">All</option>
            {floorids.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </label>
        <button onClick={load} disabled={loading}>Refresh</button>
        {loading && <small>Loading...</small>}
        {error && <small style={{ color: "crimson" }}>Error: {error}</small>}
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
                  <button onClick={() => updateStatus(r.id, "checked_out")} style={{ marginRight: 6 }}>Check-out</button>
                  <button onClick={() => updateStatus(r.id, "canceled")} style={{ color: "crimson" }}>Cancel</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !items.length && (
          <div style={{ marginTop: 8, color: "#666" }}>No in-house guests for {date}.</div>
        )}
      </div>
    </section>
  );
}
