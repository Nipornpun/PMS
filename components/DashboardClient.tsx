"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function todayIso() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

type StatsRes = {
  ok: boolean;
  date: string;
  totalRooms: number;
  occupied: number;
  available: number;
  arrivals: number;
  departures: number;
  occupancyRate: number; // 0..1
  error?: string;
};

export default function DashboardClient() {
  const [db, setDb] = useState("hhakfo");
  const [date, setDate] = useState(todayIso());
  const [stats, setStats] = useState<StatsRes | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const inited = useRef(false);
  const searchParams = useSearchParams();

  // Hydrate from URL on first load
  useEffect(() => {
    if (inited.current) return;
    const sp = new URLSearchParams(window.location.search);
    setDb(sp.get("db") || "hhakfo");
    setDate(sp.get("date") || todayIso());
    inited.current = true;
  }, []);

  // Keep URL in sync
  useEffect(() => {
    if (!inited.current) return;
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    if (date) sp.set("date", date);
    const url = `${window.location.pathname}?${sp.toString()}`;
    window.history.replaceState({}, "", url);
  }, [db, date]);

  // React to external changes in ?db or ?date (e.g., global Nav selector)
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || "hhakfo";
    const spDate = searchParams.get("date") || todayIso();
    if (spDb !== db) setDb(spDb);
    if (spDate !== date) setDate(spDate);
  }, [searchParams, db, date]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      if (date) sp.set("date", date);
      const res = await fetch(`/api/stats?${sp.toString()}`);
      const d: StatsRes = await res.json();
      if (!d.ok) throw new Error(d.error || "Stats error");
      setStats(d);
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

  const occupancyPct = useMemo(() => {
    const r = stats?.occupancyRate ?? 0;
    return `${Math.round(r * 100)}%`;
  }, [stats]);

  const nextDate = useMemo(() => {
    const d = new Date(date);
    if (!isNaN(d.getTime())) {
      d.setDate(d.getDate() + 1);
      return d.toISOString().slice(0, 10);
    }
    return date;
  }, [date]);

  return (
    <div>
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

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginTop: 12 }}>
        <Card title="Total rooms" value={stats?.totalRooms ?? 0} />
        <Card title="Occupied" value={stats?.occupied ?? 0} />
        <Card title="Available" value={stats?.available ?? 0} />
        <Card title="Arrivals" value={stats?.arrivals ?? 0} />
        <Card title="Departures" value={stats?.departures ?? 0} />
        <Card title="Occupancy" value={occupancyPct} />
      </div>

      <div style={{ display: "flex", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
        <Link
          href={`/bookings?db=${encodeURIComponent(db)}&start=${encodeURIComponent(date)}&end=${encodeURIComponent(date)}`}
        >
          View bookings (today)
        </Link>
        <Link href={`/roomchart?db=${encodeURIComponent(db)}&start=${encodeURIComponent(date)}&days=7`}>
          View roomchart (7 days)
        </Link>
        <Link href={`/availability?db=${encodeURIComponent(db)}&start=${encodeURIComponent(date)}&end=${encodeURIComponent(nextDate)}`}>
          Availability search
        </Link>
        <Link href={`/board?db=${encodeURIComponent(db)}&date=${encodeURIComponent(date)}`}>
          Arrivals/Departures board
        </Link>
        <Link href={`/db`}>Database explorer</Link>
      </div>
    </div>
  );
}

function Card({ title, value }: { title: string; value: string | number }) {
  return (
    <div style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, background: "#fafafa" }}>
      <div style={{ fontSize: 12, color: "#666" }}>{title}</div>
      <div style={{ fontSize: 24, fontWeight: 600 }}>{value}</div>
    </div>
  );
}
