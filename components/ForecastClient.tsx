"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

function todayIso() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

function fmtInt(n: number) {
  if (n == null || isNaN(n as any)) return "";
  return n.toLocaleString("en-US");
}

function fmtMoney(n: number) {
  if (n == null || isNaN(n as any)) return "";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPct01(x: number) {
  if (x == null || !isFinite(x)) return "";
  return (x * 100).toFixed(1) + "%";
}

function addDaysISO(iso: string, days: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function defaultEnd() {
  return addDaysISO(todayIso(), 14);
}

function thaiWeekdayShortFromIso(iso: string) {
  // Use Thai locale short weekday and strip trailing dot (e.g., จ., อ., พ., พฤ., ศ., ส., อา.)
  try {
    const d = new Date(iso + "T00:00:00Z");
    return new Intl.DateTimeFormat("th-TH", { weekday: "short" }).format(d).replace(/\./g, "");
  } catch {
    return "";
  }
}

type Item = {
  date: string;
  totalRooms: number;
  occupied: number;
  available: number;
  arrivals: number;
  departures: number;
  stayovers: number;
  occupancyRate: number; // 0..1
  // legacy KFO 'format 0' fields
  kfo_totalRm: number;
  kfo_stayOver: number;
  kfo_arrive: number;
  kfo_depart: number;
  kfo_occRooms: number;
  kfo_occPercent: number; // 0..1
  kfo_comp: number;
  kfo_hu: number;
  kfo_oo: number;
  kfo_oi: number;
  kfo_avl: number;
  kfo_fTent: number;
  kfo_gTent: number;
  kfo_occPercent2: number; // 0..1
  kfo_avl2: number;
  kfo_adPax: number;
  kfo_chPax: number;
  kfo_totPax: number;
  kfo_occPax: number;
  kfo_rmSold: number;
  kfo_ocrSale: number; // 0..1
  kfo_dayUse: number;
  kfo_defRoomRev: number;
  kfo_defAvgRoomRev: number;
  kfo_tenTotRoomRev: number;
  kfo_tenAvgRoomRev: number;
  kfo_totRoomRev: number;
  kfo_avgRoomRate: number;
};

export default function ForecastClient() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState("hhakfo");
  const [start, setStart] = useState(todayIso());
  const [end, setEnd] = useState(defaultEnd());
  const [roomtype, setRoomtype] = useState("");
  const [floorid, setFloorid] = useState("");
  const [building, setBuilding] = useState("");
  const [roomtypes, setRoomtypes] = useState<string[]>([]);
  const [floorids, setFloorids] = useState<string[]>([]);
  const [buildings, setBuildings] = useState<string[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [totalRooms, setTotalRooms] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inited = useRef(false);
  // revenue toggles following legacy behavior
  const [revInclTentative, setRevInclTentative] = useState(true); // cbRevinclTentative
  const [noShowHideRevenue, setNoShowHideRevenue] = useState(false); // cbNoshowrev

  // hydrate from URL
  useEffect(() => {
    if (inited.current) return;
    const sp = new URLSearchParams(window.location.search);
    setDb(sp.get("db") || "hhakfo");
    setStart(sp.get("start") || todayIso());
    setEnd(sp.get("end") || defaultEnd());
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
        setRoomtypes(d.roomtypes || []);
        setFloorids((d.floorids || []).map((x: any) => String(x)));
        setBuildings(d.buildings || []);
      } catch (e) {
        // non-fatal
        console.warn("Failed loading rooms meta:", e);
      }
    })();
  }, [db]);

  async function load() {
    if (!start || !end) return;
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
      sp.set("format", "0");
      const res = await fetch(`/api/forecast?${sp.toString()}`);
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `Error ${res.status}`);
      setItems((d.items || []) as Item[]);
      setTotalRooms(Number(d.totalRooms || 0));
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

  function exportCsv() {
    // Legacy order: Date + 28 columns
    const header = [
      "Date",
      " Total Rm",
      " Stay over",
      " Arrive",
      " Depart",
      " Occ.",
      " Occ.%",
      " Comp.",
      " H/U",
      " O/O",
      " O/I",
      " Avl.",
      " F.Tent",
      " G.Tent",
      " Occ.%",
      " Avl",
      " Ad. pax",
      " Ch. pax",
      " Tot. pax",
      " Occ. pax",
      " Rm.SOLD",
      " OCR%(Sale)",
      " Day use",
      " Def. room rev",
      " Def avg. room rev",
      " Ten Tot.room rev",
      " Ten avg.room rev",
      " Tot.room rev",
      " Avg.room rate",
    ];
    const lines = [header.join(",")];
    for (const r of items) {
      const base = [
        r.date,
        r.kfo_totalRm,
        r.kfo_stayOver,
        r.kfo_arrive,
        r.kfo_depart,
        r.kfo_occRooms,
        (r.kfo_occPercent * 100).toFixed(1),
        r.kfo_comp,
        r.kfo_hu,
        r.kfo_oo,
        r.kfo_oi,
        r.kfo_avl,
        r.kfo_fTent,
        r.kfo_gTent,
        (r.kfo_occPercent2 * 100).toFixed(1),
        r.kfo_avl2,
        r.kfo_adPax,
        r.kfo_chPax,
        r.kfo_totPax,
        r.kfo_occPax,
        r.kfo_rmSold,
        (r.kfo_ocrSale * 100).toFixed(1),
        r.kfo_dayUse,
      ];
      // revenue section visibility
      const showRevenue = !noShowHideRevenue;
      const showDetailed = revInclTentative;
      const revCols: (number | string)[] = [];
      if (showRevenue) {
        if (showDetailed) {
          revCols.push(
            r.kfo_defRoomRev,
            r.kfo_defAvgRoomRev,
            r.kfo_tenTotRoomRev,
            r.kfo_tenAvgRoomRev,
          );
        } else {
          // push placeholders to keep column count consistent but blank
          revCols.push("", "", "", "");
        }
        revCols.push(r.kfo_totRoomRev, r.kfo_avgRoomRate);
      } else {
        // hide all 6 revenue columns
        revCols.push("", "", "", "", "", "");
      }
      lines.push([...base, ...revCols].join(","));
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `forecast_${db}_${start}_${end}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const totals = items.reduce(
    (acc, r) => {
      acc.kfo_totalRm += r.kfo_totalRm;
      acc.kfo_stayOver += r.kfo_stayOver;
      acc.kfo_arrive += r.kfo_arrive;
      acc.kfo_depart += r.kfo_depart;
      acc.kfo_occRooms += r.kfo_occRooms;
      acc.kfo_comp += r.kfo_comp;
      acc.kfo_hu += r.kfo_hu;
      acc.kfo_oo += r.kfo_oo;
      acc.kfo_oi += r.kfo_oi;
      acc.kfo_avl += r.kfo_avl;
      acc.kfo_fTent += r.kfo_fTent;
      acc.kfo_gTent += r.kfo_gTent;
      acc.kfo_avl2 += r.kfo_avl2;
      acc.kfo_adPax += r.kfo_adPax;
      acc.kfo_chPax += r.kfo_chPax;
      acc.kfo_totPax += r.kfo_totPax;
      acc.kfo_occPax += r.kfo_occPax;
      acc.kfo_rmSold += r.kfo_rmSold;
      acc.kfo_dayUse += r.kfo_dayUse;
      acc.kfo_defRoomRev += r.kfo_defRoomRev;
      acc.kfo_tenTotRoomRev += r.kfo_tenTotRoomRev;
      acc.kfo_totRoomRev += r.kfo_totRoomRev;
      return acc;
    },
    {
      kfo_totalRm: 0,
      kfo_stayOver: 0,
      kfo_arrive: 0,
      kfo_depart: 0,
      kfo_occRooms: 0,
      kfo_comp: 0,
      kfo_hu: 0,
      kfo_oo: 0,
      kfo_oi: 0,
      kfo_avl: 0,
      kfo_fTent: 0,
      kfo_gTent: 0,
      kfo_avl2: 0,
      kfo_adPax: 0,
      kfo_chPax: 0,
      kfo_totPax: 0,
      kfo_occPax: 0,
      kfo_rmSold: 0,
      kfo_dayUse: 0,
      kfo_defRoomRev: 0,
      kfo_tenTotRoomRev: 0,
      kfo_totRoomRev: 0,
    }
  );

  const footOccPct = totals.kfo_totalRm ? totals.kfo_occRooms / totals.kfo_totalRm : 0;
  const footADR = totals.kfo_rmSold ? totals.kfo_totRoomRev / totals.kfo_rmSold : 0;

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
        <button className="btn btn-outline" onClick={exportCsv} disabled={loading || !items.length}>Export CSV</button>
        <label className="group" style={{ marginLeft: 6 }}>
          <input className="checkbox" type="checkbox" checked={revInclTentative} onChange={(e) => setRevInclTentative(e.target.checked)} />
          <span>Rev incl. Tentative</span>
        </label>
        <label className="group">
          <input className="checkbox" type="checkbox" checked={noShowHideRevenue} onChange={(e) => setNoShowHideRevenue(e.target.checked)} />
          <span>Hide revenue (no-show)</span>
        </label>
        {loading && <span className="muted">Loading...</span>}
        {error && <span className="alert error">Error: {error}</span>}
      </div>

      <div className="table-wrap fill-vh">
        <table className="table-sticky">
          <thead>
            <tr>
              <th>Date</th>
              <th className="num"> Total Rm</th>
              <th className="num"> Stay over</th>
              <th className="num"> Arrive</th>
              <th className="num"> Depart</th>
              <th className="num"> Occ.</th>
              <th className="num"> Occ.%</th>
              <th className="num"> Comp.</th>
              <th className="num"> H/U</th>
              <th className="num"> O/O</th>
              <th className="num"> O/I</th>
              <th className="num"> Avl.</th>
              <th className="num"> F.Tent</th>
              <th className="num"> G.Tent</th>
              <th className="num"> Occ.%</th>
              <th className="num"> Avl</th>
              <th className="num"> Ad. pax</th>
              <th className="num"> Ch. pax</th>
              <th className="num"> Tot. pax</th>
              <th className="num"> Occ. pax</th>
              <th className="num"> Rm.SOLD</th>
              <th className="num"> OCR%(Sale)</th>
              <th className="num"> Day use</th>
              {!noShowHideRevenue && (
                <>
                  {revInclTentative && (
                    <>
                      <th className="num"> Def. room rev</th>
                      <th className="num"> Def avg. room rev</th>
                      <th className="num"> Ten Tot.room rev</th>
                      <th className="num"> Ten avg.room rev</th>
                    </>
                  )}
                  <th className="num"> Tot.room rev</th>
                  <th className="num"> Avg.room rate</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.date}>
                <td>{r.date} {thaiWeekdayShortFromIso(r.date)}</td>
                <td className="num">{fmtInt(r.kfo_totalRm)}</td>
                <td className="num">{fmtInt(r.kfo_stayOver)}</td>
                <td className="num">{fmtInt(r.kfo_arrive)}</td>
                <td className="num">{fmtInt(r.kfo_depart)}</td>
                <td className="num">{fmtInt(r.kfo_occRooms)}</td>
                <td className="num">{fmtPct01(r.kfo_occPercent)}</td>
                <td className="num">{fmtInt(r.kfo_comp)}</td>
                <td className="num">{fmtInt(r.kfo_hu)}</td>
                <td className="num">{fmtInt(r.kfo_oo)}</td>
                <td className="num">{fmtInt(r.kfo_oi)}</td>
                <td className="num">{fmtInt(r.kfo_avl)}</td>
                <td className="num">{fmtInt(r.kfo_fTent)}</td>
                <td className="num">{fmtInt(r.kfo_gTent)}</td>
                <td className="num">{fmtPct01(r.kfo_occPercent2)}</td>
                <td className="num">{fmtInt(r.kfo_avl2)}</td>
                <td className="num">{fmtInt(r.kfo_adPax)}</td>
                <td className="num">{fmtInt(r.kfo_chPax)}</td>
                <td className="num">{fmtInt(r.kfo_totPax)}</td>
                <td className="num">{fmtInt(r.kfo_occPax)}</td>
                <td className="num">{fmtInt(r.kfo_rmSold)}</td>
                <td className="num">{fmtPct01(r.kfo_ocrSale)}</td>
                <td className="num">{fmtInt(r.kfo_dayUse)}</td>
                {!noShowHideRevenue && (
                  <>
                    {revInclTentative && (
                      <>
                        <td className="num">{fmtMoney(r.kfo_defRoomRev)}</td>
                        <td className="num">{fmtMoney(r.kfo_defAvgRoomRev)}</td>
                        <td className="num">{fmtMoney(r.kfo_tenTotRoomRev)}</td>
                        <td className="num">{fmtMoney(r.kfo_tenAvgRoomRev)}</td>
                      </>
                    )}
                    <td className="num">{fmtMoney(r.kfo_totRoomRev)}</td>
                    <td className="num">{fmtMoney(r.kfo_avgRoomRate)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Totals</th>
              <th className="num">{fmtInt(totals.kfo_totalRm)}</th>
              <th className="num">{fmtInt(totals.kfo_stayOver)}</th>
              <th className="num">{fmtInt(totals.kfo_arrive)}</th>
              <th className="num">{fmtInt(totals.kfo_depart)}</th>
              <th className="num">{fmtInt(totals.kfo_occRooms)}</th>
              <th className="num">{fmtPct01(footOccPct)}</th>
              <th className="num">{fmtInt(totals.kfo_comp)}</th>
              <th className="num">{fmtInt(totals.kfo_hu)}</th>
              <th className="num">{fmtInt(totals.kfo_oo)}</th>
              <th className="num">{fmtInt(totals.kfo_oi)}</th>
              <th className="num">{fmtInt(totals.kfo_avl)}</th>
              <th className="num">{fmtInt(totals.kfo_fTent)}</th>
              <th className="num">{fmtInt(totals.kfo_gTent)}</th>
              <th className="num">{fmtPct01(footOccPct)}</th>
              <th className="num">{fmtInt(totals.kfo_avl2)}</th>
              <th className="num">{fmtInt(totals.kfo_adPax)}</th>
              <th className="num">{fmtInt(totals.kfo_chPax)}</th>
              <th className="num">{fmtInt(totals.kfo_totPax)}</th>
              <th className="num">{fmtInt(totals.kfo_occPax)}</th>
              <th className="num">{fmtInt(totals.kfo_rmSold)}</th>
              <th className="num">{fmtPct01(footOccPct)}</th>
              <th className="num">{fmtInt(totals.kfo_dayUse)}</th>
              {!noShowHideRevenue && (
                <>
                  {revInclTentative && (
                    <>
                      <th className="num">{fmtMoney(totals.kfo_defRoomRev)}</th>
                      <th className="num">{fmtMoney(footADR)}</th>
                      <th className="num">{fmtMoney(totals.kfo_tenTotRoomRev)}</th>
                      <th className="num">{fmtMoney(0)}</th>
                    </>
                  )}
                  <th className="num">{fmtMoney(totals.kfo_totRoomRev)}</th>
                  <th className="num">{fmtMoney(footADR)}</th>
                </>
              )}
            </tr>
          </tfoot>
        </table>
        {!loading && !items.length && (
          <div className="muted" style={{ margin: 8 }}>No data for selected range.</div>
        )}
      </div>
    </section>
  );
}
