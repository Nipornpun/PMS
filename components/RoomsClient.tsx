"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

export default function RoomsClient() {
  const searchParams = useSearchParams();
  const inited = useRef(false);

  const [db, setDb] = useState("hhakfo");
  const [roomtype, setRoomtype] = useState("");
  const [floorid, setFloorid] = useState("");
  const [building, setBuilding] = useState("");
  const [q, setQ] = useState("");

  const [roomtypes, setRoomtypes] = useState<string[]>([]);
  const [floorids, setFloorids] = useState<string[]>([]);
  const [buildings, setBuildings] = useState<string[]>([]);

  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Hydrate from URL on first load
  useEffect(() => {
    if (inited.current) return;
    const sp = new URLSearchParams(window.location.search);
    setDb(sp.get("db") || "hhakfo");
    inited.current = true;
  }, []);

  // React to external changes in ?db (e.g., global Nav selector)
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || "hhakfo";
    if (spDb !== db) setDb(spDb);
  }, [searchParams, db]);

  async function loadMeta(curDb = db) {
    try {
      const sp = new URLSearchParams();
      if (curDb) sp.set("db", curDb);
      const res = await fetch(`/api/rooms/meta?${sp.toString()}`);
      const d = await res.json();
      if (!d.ok) throw new Error(d.error || "Meta error");
      setRoomtypes(Array.isArray(d.roomtypes) ? d.roomtypes : []);
      setFloorids(Array.isArray(d.floorids) ? d.floorids : []);
      setBuildings(Array.isArray(d.buildings) ? d.buildings : []);
    } catch (e: any) {
      // Keep meta errors non-fatal to room list
      console.warn("Rooms meta load error:", e?.message || String(e));
    }
  }

  async function loadRooms(curDb = db) {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams();
      if (curDb) sp.set("db", curDb);
      if (roomtype) sp.set("roomtype", roomtype);
      if (floorid) sp.set("floorid", floorid);
      if (building) sp.set("building", building);
      if (q) sp.set("q", q);
      const res = await fetch(`/api/rooms?${sp.toString()}`);
      const d = await res.json();
      if (!d.ok) throw new Error(d.error || "Load error");
      setRows(Array.isArray(d.rows) ? d.rows : []);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  // Load meta and initial data when db changes
  useEffect(() => {
    if (!inited.current) return;
    loadMeta(db);
    loadRooms(db);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  const header = useMemo(() => [
    "roomno",
    "roomtype",
    "floorid",
    "rbuilding",
  ], []);

  return (
    <div style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, background: "#fff" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <label>
          Type:
          <select value={roomtype} onChange={(e) => setRoomtype(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="">All</option>
            {roomtypes.map((t) => (
              <option key={t} value={t}>{t}</option>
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
        <label>
          Building:
          <select value={building} onChange={(e) => setBuilding(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="">All</option>
            {buildings.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="roomno contains..." />
        <button onClick={() => loadRooms()} disabled={loading}>Apply</button>
        {loading && <small>Loading...</small>}
        {error && <small style={{ color: "crimson" }}>Error: {error}</small>}
      </div>

      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="table-sticky">
          <thead>
            <tr>
              {header.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx}>
                {header.map((c) => (
                  <td key={c}>{String(r?.[c] ?? "")}</td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={header.length}>No data</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
