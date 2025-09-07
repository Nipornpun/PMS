"use client";
export const dynamic = 'force-dynamic';
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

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

type Room = {
  roomno: string;
  roomtype?: string;
  floorid?: string;
  rbuilding?: string;
};

export default function AvailabilityPage() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState("hhakfo");
  const [start, setStart] = useState(todayIso());
  const [end, setEnd] = useState(addDays(todayIso(), 1));
  const [roomtype, setRoomtype] = useState("");
  const [floorid, setFloorid] = useState("");
  const [building, setBuilding] = useState("");
  const [items, setItems] = useState<Room[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notif, setNotif] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [booking, setBooking] = useState(false);
  const [bookingByRoom, setBookingByRoom] = useState<Record<string, boolean>>({});
  const [createdByRoom, setCreatedByRoom] = useState<Record<string, number>>({});
  // metadata for filters
  const [roomtypes, setRoomtypes] = useState<string[]>([]);
  const [floorids, setFloorids] = useState<string[]>([]);
  const [buildingsList, setBuildingsList] = useState<string[]>([]);
  // quick book inline inputs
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

  // React to external changes in ?db (e.g., from global Nav selector)
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || "hhakfo";
    if (spDb !== db) setDb(spDb);
    // Do not sync other fields to avoid clobbering local edits
  }, [searchParams, db]);

  // Load filter metadata when DB changes
  useEffect(() => {
    if (!inited.current) return;
    (async () => {
      try {
        const sp = new URLSearchParams();
        if (db) sp.set("db", db);
        const res = await fetch(`/api/rooms/meta?${sp.toString()}`);
        const d = await res.json();
        if (res.ok && d?.ok !== false) {
          setRoomtypes((d.roomtypes || []) as string[]);
          setFloorids((d.floorids || []) as string[]);
          setBuildingsList((d.buildings || []) as string[]);
        }
      } catch {
        // ignore meta errors for now
      }
    })();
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
      const res = await fetch(`/api/availability?${sp.toString()}`);
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      setItems((d.items || []) as Room[]);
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

  async function quickBook(roomno: string) {
    if (booking || bookingByRoom[roomno]) return;
    if (!roomno) {
      setNotif({ type: 'error', message: 'Missing room number.' });
      return;
    }
    if (!start || !end || new Date(end) <= new Date(start)) {
      setNotif({ type: 'error', message: 'Invalid date range. End must be after start.' });
      return;
    }
    try {
      const guestName = String(convGuest || '').trim();
      if (!guestName) { setNotif({ type: 'error', message: 'Guest name is required.' }); return; }
      setBooking(true);
      setBookingByRoom((m) => ({ ...m, [roomno]: true }));
      setNotif({ type: 'info', message: 'Creating booking…' });
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/bookings?${sp.toString()}` ,{
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roomno, arrive: start, depart: end, guestName, status: convStatus }),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Create failed (${res.status})`);
      setNotif({ type: 'success', message: `Booking created #${d.id}` });
      setCreatedByRoom((m) => ({ ...m, [roomno]: Number(d.id) || 0 }));
      await load();
    } catch (e: any) {
      setNotif({ type: 'error', message: e?.message || String(e) });
    } finally {
      setBooking(false);
      setBookingByRoom((m) => ({ ...m, [roomno]: false }));
    }
  }

  return (
    <section className="full-bleed page-1080 tight-80 with-left-gap" style={{ ["--left-gap" as any]: "20px" }}>
      <h2>Availability search</h2>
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
          Guest:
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

      <div style={{ marginTop: 12 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Room</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Type</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Floor</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Building</th>
              <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}></th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.roomno}>
                <td>{r.roomno}</td>
                <td>{r.roomtype || ""}</td>
                <td>{r.floorid || ""}</td>
                <td>{r.rbuilding || ""}</td>
                <td>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <button onClick={() => quickBook(r.roomno)} disabled={!!bookingByRoom[r.roomno] || loading}>
                      {bookingByRoom[r.roomno] ? 'Booking…' : 'Book'}
                    </button>
                    {createdByRoom[r.roomno] ? (
                      <small>
                        <Link href={`/bookings/${createdByRoom[r.roomno]}${db ? `?db=${encodeURIComponent(db)}` : ''}`}>
                          View #{createdByRoom[r.roomno]}
                        </Link>
                      </small>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !items.length && (
          <div style={{ marginTop: 8, color: "#666" }}>No available rooms for selected criteria.</div>
        )}
      </div>
    </section>
  );
}
