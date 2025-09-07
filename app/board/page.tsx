"use client";
export const dynamic = 'force-dynamic';
import { useEffect, useMemo, useRef, useState } from "react";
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
  status: "pending" | "confirmed" | "checked_in" | "checked_out" | "canceled";
};

export default function BoardPage() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState("hhakfo");
  const [date, setDate] = useState(todayIso());
  const [arrivals, setArrivals] = useState<Item[]>([]);
  const [departures, setDepartures] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const inited = useRef(false);

  useEffect(() => {
    if (inited.current) return;
    const sp = new URLSearchParams(window.location.search);
    setDb(sp.get("db") || "hhakfo");
    setDate(sp.get("date") || todayIso());
    inited.current = true;
  }, []);

  useEffect(() => {
    if (!inited.current) return;
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    if (date) sp.set("date", date);
    const url = `${window.location.pathname}?${sp.toString()}`;
    window.history.replaceState({}, "", url);
  }, [db, date]);

  // React to external changes in ?db (e.g., from global Nav selector)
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
      if (date) sp.set("date", date);
      const res = await fetch(`/api/board?${sp.toString()}`);
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Board ${res.status}`);
      setArrivals(d.arrivals || []);
      setDepartures(d.departures || []);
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

  const occupancy = useMemo(() => {
    return {
      arrivals: arrivals.length,
      departures: departures.length,
    };
  }, [arrivals, departures]);

  async function doAction(id: number, action: "checkin" | "checkout") {
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/bookings/${id}/${action}?${sp.toString()}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user: "board" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `${action} failed (${res.status})`);
      await load();
    } catch (e: any) {
      alert(e?.message || String(e));
    }
  }

  return (
    <section className="full-bleed page-1080 tight-80 with-left-gap" style={{ ["--left-gap" as any]: "20px" }}>
      <h2>Arrivals/Departures board</h2>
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
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 12, marginTop: 12 }}>
        <section style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, background: "#fafafa" }}>
          <h3 style={{ marginTop: 0 }}>Arrivals ({occupancy.arrivals})</h3>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Guest</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Room</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Check-in</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Status</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}></th>
              </tr>
            </thead>
            <tbody>
              {arrivals.map((r) => (
                <tr key={`a-${r.id}`}>
                  <td>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <Link href={`/bookings/${r.id}?db=${encodeURIComponent(db)}`}>{r.guestName}</Link>
                      <small>
                        <Link href={`/customers/${r.id}?db=${encodeURIComponent(db)}`}>Customer</Link>
                      </small>
                    </div>
                  </td>
                  <td>{r.room}</td>
                  <td>{r.checkin}</td>
                  <td>{r.status}</td>
                  <td>
                    {r.status !== "checked_in" && r.status !== "canceled" && (
                      <button onClick={() => doAction(r.id, "checkin")}>Check in</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, background: "#fafafa" }}>
          <h3 style={{ marginTop: 0 }}>Departures ({occupancy.departures})</h3>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Guest</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Room</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Check-out</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Status</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}></th>
              </tr>
            </thead>
            <tbody>
              {departures.map((r) => (
                <tr key={`d-${r.id}`}>
                  <td>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <Link href={`/bookings/${r.id}?db=${encodeURIComponent(db)}`}>{r.guestName}</Link>
                      <small>
                        <Link href={`/customers/${r.id}?db=${encodeURIComponent(db)}`}>Customer</Link>
                      </small>
                    </div>
                  </td>
                  <td>{r.room}</td>
                  <td>{r.checkout}</td>
                  <td>{r.status}</td>
                  <td>
                    {r.status !== "checked_out" && r.status !== "canceled" && (
                      <button onClick={() => doAction(r.id, "checkout")}>Check out</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </section>
  );
}
