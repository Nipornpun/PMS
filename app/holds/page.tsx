"use client";
export const dynamic = 'force-dynamic';
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

function todayIso() {
  const d = new Date();
  d.setHours(0,0,0,0);
  return d.toISOString().slice(0,10);
}

function addDays(iso: string, n: number) {
  const d = new Date(iso);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0,10);
}

type Hold = {
  id: number;
  roomno: string;
  arrive: string; // YYYY-MM-DD
  depart: string; // YYYY-MM-DD
  note?: string | null;
};

export default function HoldsPage() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState("hhakfo");
  const [start, setStart] = useState(todayIso());
  const [end, setEnd] = useState(addDays(todayIso(), 1));
  const [roomtype, setRoomtype] = useState("");
  const [floorid, setFloorid] = useState("");
  const [building, setBuilding] = useState("");
  const [items, setItems] = useState<Hold[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notif, setNotif] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // meta dropdowns
  const [roomtypes, setRoomtypes] = useState<string[]>([]);
  const [floorids, setFloorids] = useState<string[]>([]);
  const [buildingsList, setBuildingsList] = useState<string[]>([]);

  // form state for new hold
  const [newRoom, setNewRoom] = useState("");
  const [newArrive, setNewArrive] = useState(todayIso());
  const [newDepart, setNewDepart] = useState(addDays(todayIso(), 1));
  const [newNote, setNewNote] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [convertingId, setConvertingId] = useState<number | null>(null);
  // convert inline inputs
  const [convGuest, setConvGuest] = useState("Walk-in");
  const [convStatus, setConvStatus] = useState("confirm");

  const inited = useRef(false);

  // hydrate from URL
  useEffect(() => {
    if (inited.current) return;
    const sp = new URLSearchParams(window.location.search);
    setDb(sp.get("db") || "hhakfo");
    setStart(sp.get("start") || todayIso());
    setEnd(sp.get("end") || addDays(todayIso(), 1));
    setRoomtype(sp.get("roomtype") || "");
    setFloorid(sp.get("floorid") || "");
    setBuilding(sp.get("building") || "");
    inited.current = true;
  }, []);

  // keep URL in sync
  useEffect(() => {
    if (!inited.current) return;
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    if (start) sp.set("start", start);
    if (end) sp.set("end", end);
    if (roomtype) sp.set("roomtype", roomtype);
    if (floorid) sp.set("floorid", floorid);
    if (building) sp.set("building", building);
    const url = `${window.location.pathname}?${sp.toString()}`;
    window.history.replaceState({}, "", url);
  }, [db, start, end, roomtype, floorid, building]);

  // load room meta for dropdowns
  async function loadMeta() {
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/rooms/meta?${sp.toString()}`);
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      setRoomtypes(d.roomtypes || []);
      setFloorids(d.floorids || []);
      setBuildingsList(d.buildings || []);
    } catch (e) {
      // silent meta error; show minimal info
      console.warn('rooms/meta load error', e);
    }
  }

  // React to external changes in ?db (from global Nav)
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || "hhakfo";
    if (spDb !== db) setDb(spDb);
    // don't sync other fields to avoid clobbering local edits
  }, [searchParams, db]);

  // fetch meta when db changes
  useEffect(() => {
    if (!inited.current) return;
    loadMeta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  async function load() {
    if (!start || !end) return;
    if (new Date(end) <= new Date(start)) {
      setError("End date must be after start date");
      return;
    }
    setLoading(true);
    setError("");
    setNotif(null);
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      sp.set("start", start);
      sp.set("end", end);
      if (roomtype) sp.set("roomtype", roomtype);
      if (floorid) sp.set("floorid", floorid);
      if (building) sp.set("building", building);
      const res = await fetch(`/api/holds?${sp.toString()}`);
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      setItems((d.items || []) as Hold[]);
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
  }, [db, start, end, roomtype, floorid, building]);

  async function createHold() {
    try {
      if (!newRoom) {
        setNotif({ type: 'error', message: 'Room is required' });
        return;
      }
      if (new Date(newDepart) <= new Date(newArrive)) {
        setNotif({ type: 'error', message: 'End date must be after start date' });
        return;
      }
      setCreating(true);
      setNotif({ type: 'info', message: 'Creating hold…' });
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/holds?${sp.toString()}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roomno: newRoom, arrive: newArrive, depart: newDepart, note: newNote || undefined }),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Create failed (${res.status})`);
      setNewRoom("");
      setNewNote("");
      setNotif({ type: 'success', message: `Hold created #${d.id}` });
      await load();
    } catch (e: any) {
      setNotif({ type: 'error', message: e?.message || String(e) });
    } finally {
      setCreating(false);
    }
  }

  async function removeHold(id: number) {
    if (!confirm(`Delete hold #${id}?`)) return;
    try {
      setDeletingId(id);
      setNotif({ type: 'info', message: 'Deleting…' });
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      sp.set("id", String(id));
      const res = await fetch(`/api/holds?${sp.toString()}`, { method: "DELETE" });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Delete failed (${res.status})`);
      setNotif({ type: 'success', message: 'Hold deleted.' });
      await load();
    } catch (e: any) {
      setNotif({ type: 'error', message: e?.message || String(e) });
    } finally {
      setDeletingId(null);
    }
  }

  async function convertHold(id: number) {
    const guestName = (convGuest || "").trim();
    const status = (convStatus || "confirm").trim();
    if (!guestName) {
      setNotif({ type: 'error', message: 'Guest name is required to convert.' });
      return;
    }
    try {
      setConvertingId(id);
      setNotif({ type: 'info', message: 'Converting to booking…' });
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/holds/${id}/convert?${sp.toString()}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ guestName, status }),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Convert failed (${res.status})`);
      setNotif({ type: 'success', message: `Converted to booking #${d.id}` });
      await load();
    } catch (e: any) {
      setNotif({ type: 'error', message: e?.message || String(e) });
    } finally {
      setConvertingId(null);
    }
  }

  return (
    <section className="full-bleed page-1080 tight-80 with-left-gap" style={{ ["--left-gap" as any]: "20px" }}>
      <h2>Holds</h2>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label>
          DB:
          <select value={db} onChange={(e) => setDb(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="hhakfo">hhakfo</option>
            <option value="hhakfo_back">hhakfo_back</option>
          </select>
        </label>
        <label>
          Start:
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} style={{ marginLeft: 6 }} />
        </label>
        <label>
          End:
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} style={{ marginLeft: 6 }} />
        </label>
        <label>
          Room type:
          <select value={roomtype} onChange={(e) => setRoomtype(e.target.value)} style={{ marginLeft: 6, width: 140 }}>
            <option value="">All</option>
            {roomtypes.map(rt => (
              <option key={rt} value={rt}>{rt}</option>
            ))}
          </select>
        </label>
        <label>
          Floor:
          <select value={floorid} onChange={(e) => setFloorid(e.target.value)} style={{ marginLeft: 6, width: 100 }}>
            <option value="">All</option>
            {floorids.map(fl => (
              <option key={fl} value={fl}>{fl}</option>
            ))}
          </select>
        </label>
        <label>
          Building:
          <select value={building} onChange={(e) => setBuilding(e.target.value)} style={{ marginLeft: 6, width: 120 }}>
            <option value="">All</option>
            {buildingsList.map(b => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
        <span style={{ marginLeft: 12 }} />
        <label>
          Convert guest:
          <input value={convGuest} onChange={(e) => setConvGuest(e.target.value)} style={{ marginLeft: 6, width: 160 }} placeholder="Guest name" />
        </label>
        <label>
          Status:
          <select value={convStatus} onChange={(e) => setConvStatus(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="confirm">confirm</option>
            <option value="pending">pending</option>
            <option value="in">in</option>
            <option value="out">out</option>
            <option value="cancel">cancel</option>
          </select>
        </label>
        <button onClick={load} disabled={loading}>Search</button>
        {loading && <small>Loading...</small>}
        {error && <small style={{ color: "crimson" }}>Error: {error}</small>}
        {notif && (
          <small style={{ marginLeft: 8, color: notif.type === 'error' ? 'crimson' : notif.type === 'success' ? 'green' : '#555' }}>
            {notif.message}
          </small>
        )}
      </div>

      <div style={{ marginTop: 12, padding: 8, border: "1px solid #ccc", borderRadius: 4 }}>
        <h3 style={{ marginTop: 0 }}>Create Hold</h3>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label>
            Room:
            <input value={newRoom} onChange={(e) => setNewRoom(e.target.value)} style={{ marginLeft: 6, width: 100 }} placeholder="101" />
          </label>
          <label>
            Arrive:
            <input type="date" value={newArrive} onChange={(e) => setNewArrive(e.target.value)} style={{ marginLeft: 6 }} />
          </label>
          <label>
            Depart:
            <input type="date" value={newDepart} onChange={(e) => setNewDepart(e.target.value)} style={{ marginLeft: 6 }} />
          </label>
          <label>
            Note:
            <input value={newNote} onChange={(e) => setNewNote(e.target.value)} style={{ marginLeft: 6, width: 240 }} placeholder="optional" />
          </label>
          <button onClick={createHold} disabled={creating}>Add</button>
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>ID</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Room</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Arrive</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Depart</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Note</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((h) => (
              <tr key={h.id}>
                <td>{h.id}</td>
                <td>{h.roomno}</td>
                <td>{h.arrive}</td>
                <td>{h.depart}</td>
                <td>{h.note || ""}</td>
                <td>
                  <button onClick={() => convertHold(h.id)} disabled={convertingId === h.id || loading} style={{ marginRight: 6 }}>Convert</button>
                  <button onClick={() => removeHold(h.id)} disabled={deletingId === h.id || loading} style={{ color: "crimson" }}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !items.length && (
          <div style={{ marginTop: 8, color: "#666" }}>No holds found for selected range.</div>
        )}
      </div>
    </section>
  );
}
