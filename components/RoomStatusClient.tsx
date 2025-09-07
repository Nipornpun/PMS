"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";

function todayIso() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

function addDaysISO(iso: string, days: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function fmtInt(n: number) {
  if (n == null || isNaN(n as any)) return "";
  return n.toLocaleString("en-US");
}

export default function RoomStatusClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const inited = useRef(false);

  const [db, setDb] = useState<string>("hhakfo");
  const [start, setStart] = useState<string>(todayIso());
  const [end, setEnd] = useState<string>(addDaysISO(todayIso(), 14));

  const [roomtype, setRoomtype] = useState("");
  const [floorid, setFloorid] = useState("");
  const [building, setBuilding] = useState("");
  const [roomtypes, setRoomtypes] = useState<string[]>([]);
  const [floorids, setFloorids] = useState<string[]>([]);
  const [buildings, setBuildings] = useState<string[]>([]);

  const [items, setItems] = useState<Array<{ roomno: string; day: string; code: string; remark?: string; id?: number; fromdate: string; todate: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");

  // Create form
  const [cRoom, setCRoom] = useState("");
  const [cFrom, setCFrom] = useState<string>(todayIso());
  const [cTo, setCTo] = useState<string>(todayIso());
  const [cCode, setCCode] = useState<"HU" | "OO" | "OI">("HU");
  const [cRemark, setCRemark] = useState<string>("");
  const [creating, setCreating] = useState(false);

  // Inline edit state
  const [editId, setEditId] = useState<number | null>(null);
  const [eRemark, setERemark] = useState<string>("");
  const [eFrom, setEFrom] = useState<string>("");
  const [eTo, setETo] = useState<string>("");
  const [saving, setSaving] = useState(false);

  // hydrate from URL
  useEffect(() => {
    if (inited.current) return;
    const sp = new URLSearchParams(window.location.search);
    setDb(sp.get("db") || "hhakfo");
    setStart(sp.get("start") || todayIso());
    setEnd(sp.get("end") || addDaysISO(todayIso(), 14));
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
    router.replace(`${pathname}?${sp.toString()}`);
  }, [db, start, end, roomtype, floorid, building, pathname, router]);

  // React to external changes in ?db (from global Nav)
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || "hhakfo";
    if (spDb !== db) setDb(spDb);
  }, [searchParams, db]);

  // Load room meta for dropdowns when DB changes
  useEffect(() => {
    if (!inited.current) return;
    (async () => {
      try {
        const res = await fetch(`/api/rooms/meta?db=${encodeURIComponent(db)}`);
        const d = await res.json();
        if (!res.ok || d?.ok === false) throw new Error(d?.error || `Meta ${res.status}`);
        setRoomtypes(d.roomtypes || []);
        setFloorids((d.floorids || []).map((x: any) => String(x)));
        setBuildings(d.buildings || []);
      } catch (e) {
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
      if (start) sp.set("start", start);
      if (end) sp.set("end", end);
      if (roomtype) sp.set("roomtype", roomtype);
      if (floorid) sp.set("floorid", floorid);
      if (building) sp.set("building", building);
      const res = await fetch(`/api/roomstatus?${sp.toString()}`);
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      setItems((d.items || []) as any[]);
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

  function resetToTodayRange(days = 14) {
    const s = todayIso();
    const e = addDaysISO(s, days);
    setStart(s);
    setEnd(e);
  }

  // Group daily items to ranges for compact display
  type G = { roomno: string; code: string; remark?: string; fromdate: string; todate: string; id?: number; days: number };
  const groups: G[] = useMemo(() => {
    const m = new Map<string, G>();
    for (const it of items) {
      const key = `${it.roomno}|${it.fromdate}|${it.todate}|${it.code}|${it.remark || ""}|${it.id || ""}`;
      if (!m.has(key)) m.set(key, { roomno: it.roomno, code: it.code, remark: it.remark, fromdate: it.fromdate, todate: it.todate, id: it.id, days: 0 });
      m.get(key)!.days += 1;
    }
    return Array.from(m.values()).sort((a, b) => a.roomno.localeCompare(b.roomno) || a.fromdate.localeCompare(b.fromdate));
  }, [items]);

  async function createEntry() {
    if (!cRoom || !cFrom || !cTo || !cCode) return;
    setCreating(true);
    try {
      const res = await fetch(`/api/roomstatus?db=${encodeURIComponent(db)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roomno: cRoom, fromdate: cFrom, todate: cTo, code: cCode, remark: cRemark }),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      await load();
      // reset to next day
      setCRoom("");
      setCRemark("");
    } catch (e: any) {
      alert(e?.message || String(e));
    } finally {
      setCreating(false);
    }
  }

  async function removeEntry(g: G) {
    if (!confirm(`Delete ${g.code} ${g.roomno} ${g.fromdate}..${g.todate}?`)) return;
    try {
      let res: Response;
      if (g.id != null) {
        res = await fetch(`/api/roomstatus/${g.id}?db=${encodeURIComponent(db)}`, { method: "DELETE" });
      } else {
        // composite fallback
        res = await fetch(`/api/roomstatus/0?db=${encodeURIComponent(db)}&roomno=${encodeURIComponent(g.roomno)}&fromdate=${encodeURIComponent(g.fromdate)}&todate=${encodeURIComponent(g.todate)}&code=${encodeURIComponent(g.code)}`, {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ remark: g.remark || "" }),
        });
      }
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      await load();
    } catch (e: any) {
      alert(e?.message || String(e));
    }
  }

  // Inline edit helpers now at component scope
  function beginEdit(g: G) {
    if (g.id == null) {
      alert("Cannot edit this entry because no primary key column (id/recid) is present. You can delete and re-add.");
      return;
    }
    setEditId(g.id);
    setERemark(g.remark || "");
    setEFrom(g.fromdate);
    setETo(g.todate);
  }

  function cancelEdit() {
    setEditId(null);
    setSaving(false);
  }

  async function saveEdit(g: G) {
    if (g.id == null) {
      alert("Cannot edit: missing id");
      return;
    }
    if (!eFrom || !eTo) {
      alert("From and To are required");
      return;
    }
    if (new Date(eFrom) > new Date(eTo)) {
      alert("From date cannot be after To date");
      return;
    }
    const body: any = {};
    if ((g.remark || "") !== eRemark) body.remark = eRemark;
    if (g.fromdate !== eFrom) body.fromdate = eFrom;
    if (g.todate !== eTo) body.todate = eTo;
    if (Object.keys(body).length === 0) {
      setEditId(null);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/roomstatus/${g.id}?db=${encodeURIComponent(db)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      await load();
      setEditId(null);
    } catch (e: any) {
      alert(e?.message || String(e));
    } finally {
      setSaving(false);
    }
  }

  const totalDays = useMemo(() => items.length, [items]);

  return (
    <section>
      <div className="toolbar">
        <label className="group">
          <span>DB</span>
          <select className="select" value={db} onChange={(e) => setDb(e.target.value)}>
            <option value="hhakfo">hhakfo</option>
            <option value="hhakfo_back">hhakfo_back</option>
          </select>
        </label>
        <label className="group">
          <span>Start</span>
          <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="group">
          <span>End</span>
          <input className="input" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label className="group">
          <span>Building</span>
          <select className="select" value={building} onChange={(e) => setBuilding(e.target.value)}>
            <option value="">All</option>
            {buildings.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
        <label className="group">
          <span>Floor</span>
          <select className="select" value={floorid} onChange={(e) => setFloorid(e.target.value)}>
            <option value="">All</option>
            {floorids.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </label>
        <label className="group">
          <span>Roomtype</span>
          <select className="select" value={roomtype} onChange={(e) => setRoomtype(e.target.value)}>
            <option value="">All</option>
            {roomtypes.map((rt) => (
              <option key={rt} value={rt}>{rt}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary" onClick={load} disabled={loading}>Refresh</button>
        <button className="btn" onClick={() => resetToTodayRange(14)} disabled={loading}>Today +14</button>
        {loading && <span className="muted">Loading...</span>}
        {error && <span className="alert error">Error: {error}</span>}
      </div>

      <div style={{ marginTop: 8, padding: 8, border: "1px solid #eee", borderRadius: 8, background: "#fff" }}>
        <strong>Create status</strong>
        <div className="toolbar" style={{ marginTop: 6 }}>
          <label className="group"><span>Room</span><input className="input" value={cRoom} onChange={(e) => setCRoom(e.target.value)} placeholder="e.g. 101" /></label>
          <label className="group"><span>From</span><input className="input" type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} /></label>
          <label className="group"><span>To</span><input className="input" type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} /></label>
          <label className="group"><span>Code</span>
            <select className="select" value={cCode} onChange={(e) => setCCode(e.target.value as any)}>
              <option value="HU">HU (House Use)</option>
              <option value="OO">OO (Out of Order)</option>
              <option value="OI">OI (Out of Inventory)</option>
            </select>
          </label>
          <label className="group" style={{ minWidth: 240, flex: 1 }}><span>Remark</span><input className="input" value={cRemark} onChange={(e) => setCRemark(e.target.value)} placeholder="optional" /></label>
          <button className="btn btn-primary" onClick={createEntry} disabled={creating || !cRoom}>Add</button>
        </div>
      </div>

      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table className="table-sticky">
          <thead>
            <tr>
              <th>Room</th>
              <th>Code</th>
              <th>Remark</th>
              <th>From</th>
              <th>To</th>
              <th className="num">Days</th>
              <th className="num">Action</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={`${g.roomno}|${g.fromdate}|${g.todate}|${g.code}|${g.remark || ""}|${g.id || ""}`}>
                <td>{g.roomno}</td>
                <td>{g.code}</td>
                <td>
                  {editId === g.id ? (
                    <input className="input" value={eRemark} onChange={(e) => setERemark(e.target.value)} />
                  ) : (
                    g.remark || ""
                  )}
                </td>
                <td>
                  {editId === g.id ? (
                    <input className="input" type="date" value={eFrom} onChange={(e) => setEFrom(e.target.value)} />
                  ) : (
                    g.fromdate
                  )}
                </td>
                <td>
                  {editId === g.id ? (
                    <input className="input" type="date" value={eTo} onChange={(e) => setETo(e.target.value)} />
                  ) : (
                    g.todate
                  )}
                </td>
                <td className="num">{fmtInt(g.days)}</td>
                <td className="num">
                  {editId === g.id ? (
                    <>
                      <button className="btn btn-primary" onClick={() => saveEdit(g)} disabled={saving}>Save</button>{' '}
                      <button className="btn" onClick={cancelEdit} disabled={saving}>Cancel</button>{' '}
                      <button className="btn" onClick={() => removeEntry(g)} disabled={saving}>Delete</button>
                    </>
                  ) : (
                    <>
                      <button className="btn" onClick={() => beginEdit(g)} disabled={g.id == null || saving} title={g.id == null ? "No id/recid column; use Delete then Add" : "Edit"}>Edit</button>{' '}
                      <button className="btn" onClick={() => removeEntry(g)} disabled={saving}>Delete</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={5} style={{ textAlign: "right" }}>Total days</th>
              <th className="num">{fmtInt(totalDays)}</th>
              <th></th>
            </tr>
          </tfoot>
        </table>
        {!loading && !groups.length && (
          <div className="muted" style={{ margin: 8 }}>No room status entries found for selected range.</div>
        )}
      </div>
    </section>
  );
}
