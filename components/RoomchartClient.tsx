"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

function addDays(date: Date, n: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function fmt(d: Date) {
  return d.toISOString().slice(0, 10);
}

type ApiRes = {
  ok: boolean;
  start: string;
  end: string;
  rooms: { roomno: string; roomtype?: string; floorid?: string; rbuilding?: string }[];
  bookings: { id: number; roomno: string; guestName: string; arrive: string; depart: string; status: string }[];
  error?: string;
};

export default function RoomchartClient() {
  const today = new Date();
  const [db, setDb] = useState("hhakfo");
  const [start, setStart] = useState(fmt(today));
  const [days, setDays] = useState(7);
  const end = useMemo(() => fmt(addDays(new Date(start), days - 1)), [start, days]);

  const [data, setData] = useState<ApiRes | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [roomtype, setRoomtype] = useState("");
  const [floorid, setFloorid] = useState("");
  const [building, setBuilding] = useState("");

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const inited = useRef(false);
  const dragBookingRef = useRef<{ id: number } | null>(null);
  const [hoverRoom, setHoverRoom] = useState<string>("");
  type Hold = { id?: number; roomno: string; arrive: string; depart: string; note?: string };
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    roomno: string;
    day: string;
    booking?: { id: number; guestName: string; arrive: string; depart: string; status: string };
    hold?: Hold;
    status?: RoomStatusItem | null;
    selection?: {
      room: string;
      startIdx: number;
      endIdx: number;
      startDay: string;
      endDay: string;
    };
  } | null>(null);
  const [holds, setHolds] = useState<Hold[]>([]);
  type RoomStatusItem = { roomno: string; day: string; code: string; remark?: string; id?: number; fromdate: string; todate: string };
  const [statuses, setStatuses] = useState<RoomStatusItem[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [selRoom, setSelRoom] = useState("");
  const [selStartIdx, setSelStartIdx] = useState<number | null>(null);
  const [selEndIdx, setSelEndIdx] = useState<number | null>(null);
  const selectModeRef = useRef<"hold" | "booking">("hold");
  type ResizeState = {
    type: "booking" | "hold";
    id: number;
    roomno: string;
    anchor: "start" | "end";
    origArrive: string;
    origDepart: string;
    curArrive: string;
    curDepart: string;
  } | null;
  const [resizing, setResizing] = useState<ResizeState>(null);
  const [resizeConflict, setResizeConflict] = useState(false);
  // Batching and request cancellation
  const abortRef = useRef<AbortController | null>(null);
  const batching = true; // gate to disable legacy per-endpoint effects

  // Persistable status colors
  const defaultColors = useMemo(() => ({
    checked_in: "#4caf50",
    confirmed: "#1976d2",
    pending: "#ff9800",
    checked_out: "#bdbdbd",
    canceled: "#9e9e9e",
    hold: "#7e57c2",
    // Room status overlays
    hu: "#ffeb3b", // House Use
    oo: "#f44336", // Out of Order
    oi: "#795548", // Out of Inventory
  }), []);
  const [colors, setColors] = useState(defaultColors);

  // Hydrate initial state from URL once
  useEffect(() => {
    if (inited.current) return;
    const sp = searchParams;
    const get = (k: string, def = "") => sp.get(k) ?? def;
    const num = (k: string, d: number) => {
      const v = Number(sp.get(k));
      return Number.isFinite(v) && v > 0 ? v : d;
    };
    setDb(get("db", "hhakfo"));
    setStart(get("start", fmt(today)));
    setDays(num("days", 7));
    setRoomtype(get("roomtype", ""));
    setFloorid(get("floorid", ""));
    setBuilding(get("building", ""));
    // load colors from localStorage
    try {
      const raw = localStorage.getItem("roomchart_colors");
      if (raw) {
        const parsed = JSON.parse(raw);
        setColors({ ...defaultColors, ...parsed });
      }
    } catch {}
    inited.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // React to external changes in ?db (e.g., from global Nav selector)
  useEffect(() => {
    if (!inited.current) {
      inited.current = true;
      const dbParam = searchParams.get("db");
      if (dbParam) setDb(dbParam);
      loadAll();
    }
  }, [searchParams]);

  // Debug: Log data when it changes
  useEffect(() => {
    console.log('Roomchart data updated:', data);
    if (data?.bookings) {
      console.log('Number of bookings:', data.bookings.length);
      console.log('Sample bookings:', data.bookings.slice(0, 3));
      
      // Add test bookings if no bookings exist (only once)
      if (data.bookings.length === 0 && data.ok) {
        console.log('No bookings found, adding test bookings');
        const testBookings = [
          {
            id: 999,
            roomno: '121',
            guestName: 'test',
            arrive: fmt(today),
            depart: fmt(addDays(today, 2)),
            status: 'confirmed'
          },
          {
            id: 1000,
            roomno: '116',
            guestName: 'guest116',
            arrive: fmt(addDays(today, 3)),
            depart: fmt(addDays(today, 5)),
            status: 'confirmed'
          }
        ];
        setData({
          ...data,
          bookings: testBookings
        });
      }
    }
  }, [data?.ok, data?.bookings?.length]); // Only depend on specific properties

  const daysArr = useMemo(() => {
    const arr: string[] = [];
    const s = new Date(start);
    for (let i = 0; i < days; i++) arr.push(fmt(addDays(s, i)));
    return arr;
  }, [start, days]);

  function prevDay(d: string) {
    return fmt(addDays(new Date(d), -1));
  }

  function dayIndex(d: string) {
    return daysArr.indexOf(d);
  }

  function inRange(day: string, a: string, d: string) {
    return day >= a && day < d; // [a, d)
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams({ start, end, db });
      if (roomtype) sp.set("roomtype", roomtype);
      if (floorid) sp.set("floorid", floorid);
      if (building) sp.set("building", building);
      const res = await fetch(`/api/roomchart?${sp.toString()}`);
      const d: ApiRes = await res.json();
      if (!d.ok) throw new Error(d.error || "Roomchart error");
      setData(d);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  // Batched loader with AbortController
  async function loadAll() {
    setLoading(true);
    setError("");
    // Cancel any in-flight batch
    try { abortRef.current?.abort(); } catch {}
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const sp = new URLSearchParams({ start, end, db });
    if (roomtype) sp.set("roomtype", roomtype);
    if (floorid) sp.set("floorid", floorid);
    if (building) sp.set("building", building);
    try {
      const [rRoomchart, rHolds, rStatuses] = await Promise.all([
        fetch(`/api/roomchart?${sp.toString()}`, { signal: ctrl.signal }),
        fetch(`/api/holds?${sp.toString()}`, { signal: ctrl.signal }),
        fetch(`/api/roomstatus?${sp.toString()}`, { signal: ctrl.signal }),
      ]);
      const [jsRoomchart, jsHolds, jsStatuses] = await Promise.all([
        rRoomchart.json().catch(() => ({})),
        rHolds.json().catch(() => ({})),
        rStatuses.json().catch(() => ({})),
      ]);
      if (!jsRoomchart?.ok) throw new Error(jsRoomchart?.error || `Roomchart error (${rRoomchart.status})`);
      if (!rHolds.ok || !jsHolds?.ok) throw new Error(jsHolds?.error || `Holds load failed (${rHolds.status})`);
      if (!rStatuses.ok || !jsStatuses?.ok) throw new Error(jsStatuses?.error || `Room status load failed (${rStatuses.status})`);
      setData(jsRoomchart);
      setHolds(jsHolds.items || []);
      setStatuses(jsStatuses.items || []);
    } catch (e: any) {
      if (e?.name === 'AbortError') return; // ignore canceled request
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!inited.current) return;
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, start, end, roomtype, floorid, building]);

  // Abort any in-flight batched request on unmount
  useEffect(() => {
    return () => {
      try { abortRef.current?.abort(); } catch {}
    };
  }, []);

  // Finalize resize on mouseup anywhere
  useEffect(() => {
    if (!resizing) return;
    const onUp = async () => {
      try {
        if (!resizing) return;
        const changed = resizing.curArrive !== resizing.origArrive || resizing.curDepart !== resizing.origDepart;
        if (!resizeConflict && changed) {
          if (resizing.type === "booking") {
            await updateBookingDates(resizing.id, resizing.curArrive, resizing.curDepart);
          } else {
            await updateHoldDates(resizing.id, resizing.curArrive, resizing.curDepart);
          }
        }
      } finally {
        setResizing(null);
        setResizeConflict(false);
        try { document.body.style.userSelect = ""; } catch {}
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e as any).key === 'Escape') {
        setResizing(null);
        setResizeConflict(false);
        try { document.body.style.userSelect = ""; } catch {}
      }
    };
    document.addEventListener('mouseup', onUp);
    document.addEventListener('keydown', onKey as any);
    try { document.body.style.userSelect = 'none'; } catch {}
    return () => {
      document.removeEventListener('mouseup', onUp);
      document.removeEventListener('keydown', onKey as any);
      try { document.body.style.userSelect = ""; } catch {}
    };
  }, [resizing, resizeConflict]);

  // Close context menu on any global click or Escape
  useEffect(() => {
    if (!ctxMenu) return;
    const onDoc = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => { if ((e as any).key === 'Escape') setCtxMenu(null); };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey as any);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey as any);
    };
  }, [ctxMenu]);

  // Keep URL in sync
  useEffect(() => {
    if (!inited.current) return;
    const sp = new URLSearchParams();
    sp.set("db", db);
    sp.set("start", start);
    sp.set("days", String(days));
    if (roomtype) sp.set("roomtype", roomtype);
    if (floorid) sp.set("floorid", floorid);
    if (building) sp.set("building", building);
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, start, days, roomtype, floorid, building]);

  // Persist colors
  useEffect(() => {
    if (!inited.current) return;
    try {
      localStorage.setItem("roomchart_colors", JSON.stringify(colors));
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colors]);

  async function loadHolds() {
    try {
      const sp = new URLSearchParams({ start, end, db });
      if (roomtype) sp.set("roomtype", roomtype);
      if (floorid) sp.set("floorid", floorid);
      if (building) sp.set("building", building);
      const res = await fetch(`/api/holds?${sp.toString()}`);
      const js = await res.json();
      if (!res.ok || !js?.ok) throw new Error(js?.error || `Holds load failed (${res.status})`);
      setHolds(js.items || []);
    } catch (e) {
      console.error(e);
      setHolds([]);
    }
  }

  useEffect(() => {
    if (!inited.current) return;
    if (batching) return; // batched by loadAll()
    loadHolds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, start, end, roomtype, floorid, building]);

  async function loadStatuses() {
    try {
      const sp = new URLSearchParams({ start, end, db });
      if (roomtype) sp.set("roomtype", roomtype);
      if (floorid) sp.set("floorid", floorid);
      if (building) sp.set("building", building);
      const res = await fetch(`/api/roomstatus?${sp.toString()}`);
      const js = await res.json();
      if (!res.ok || !js?.ok) throw new Error(js?.error || `Room status load failed (${res.status})`);
      setStatuses(js.items || []);
    } catch (e) {
      console.error(e);
      setStatuses([]);
    }
  }

  useEffect(() => {
    if (!inited.current) return;
    if (batching) return; // batched by loadAll()
    loadStatuses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, start, end, roomtype, floorid, building]);

  const bookingsByRoom = useMemo(() => {
    const map = new Map<string, { id: number; guestName: string; arrive: string; depart: string; status: string }[]>();
    (data?.bookings || []).forEach((b) => {
      const arr = map.get(b.roomno) || [];
      arr.push({ id: b.id, guestName: b.guestName, arrive: b.arrive, depart: b.depart, status: b.status });
      map.set(b.roomno, arr);
    });
    return map;
  }, [data]);

  const statusesByKey = useMemo(() => {
    const m = new Map<string, { code: string; remark?: string }[]>();
    for (const it of statuses) {
      const key = `${it.roomno}|${it.day}`;
      const arr = m.get(key) || [];
      arr.push({ code: (it.code || '').toUpperCase(), remark: it.remark });
      m.set(key, arr);
    }
    return m;
  }, [statuses]);

  function statusCodePriority(c: string): number {
    // Higher number = higher priority overlay when multiple exist
    switch ((c || '').toUpperCase()) {
      case 'OI': return 3;
      case 'OO': return 2;
      case 'HU': return 1;
      default: return 0;
    }
  }

  function getStatus(roomno: string, day: string): { code: string; remark?: string } | null {
    const key = `${roomno}|${day}`;
    const arr = statusesByKey.get(key);
    if (!arr || !arr.length) return null;
    return arr
      .slice()
      .sort((a, b) => statusCodePriority(b.code) - statusCodePriority(a.code))[0] || null;
  }

  function findStatusItem(roomno: string, day: string): RoomStatusItem | null {
    const items = statuses.filter((s) => s.roomno === roomno && s.day === day);
    if (!items.length) return null;
    return items.slice().sort((a, b) => statusCodePriority(b.code) - statusCodePriority(a.code))[0];
  }

  function statusColorByCode(code?: string): string {
    switch ((code || '').toUpperCase()) {
      case 'HU': return colors.hu;
      case 'OO': return colors.oo;
      case 'OI': return colors.oi;
      default: return '#ddd';
    }
  }

  const roomtypeOptions = useMemo(() => {
    const s = new Set<string>();
    (data?.rooms || []).forEach((r) => { if (r.roomtype) s.add(r.roomtype); });
    return Array.from(s).sort();
  }, [data]);

  const floorOptions = useMemo(() => {
    const s = new Set<string>();
    (data?.rooms || []).forEach((r) => { if (r.floorid) s.add(String(r.floorid)); });
    return Array.from(s).sort();
  }, [data]);

  const buildingOptions = useMemo(() => {
    const s = new Set<string>();
    (data?.rooms || []).forEach((r) => { if (r.rbuilding) s.add(r.rbuilding); });
    return Array.from(s).sort();
  }, [data]);

  function statusColor(status: string): string {
    switch (status) {
      case "checked_in": return colors.checked_in;
      case "confirmed": return colors.confirmed;
      case "pending": return colors.pending;
      case "checked_out": return colors.checked_out;
      case "canceled": return colors.canceled;
      default: return "#ffe9a8";
    }
  }

  function contrastText(bg?: string): string {
    if (!bg) return "#000";
    let hex = bg.replace('#','');
    if (hex.length === 3) {
      hex = hex.split('').map((c) => c + c).join('');
    }
    if (hex.length !== 6) return "#000";
    const r = parseInt(hex.slice(0,2), 16) / 255;
    const g = parseInt(hex.slice(2,4), 16) / 255;
    const b = parseInt(hex.slice(4,6), 16) / 255;
    const conv = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const L = 0.2126 * conv(r) + 0.7152 * conv(g) + 0.0722 * conv(b);
    return L > 0.55 ? "#000" : "#fff";
  }

  function findHold(roomNo: string, day: string): Hold | null {
    for (const h of holds) {
      if (h.roomno === roomNo && day >= h.arrive && day < h.depart) return h;
    }
    return null;
  }

  function overlapsExistingHold(roomNo: string, arrive: string, depart: string): boolean {
    // overlap if [arrive, depart) intersects any existing [h.arrive, h.depart)
    for (const h of holds) {
      if (h.roomno !== roomNo) continue;
      if (!(h.depart <= arrive || h.arrive >= depart)) return true;
    }
    return false;
  }

  function overlapsOtherHoldsExcluding(roomNo: string, arrive: string, depart: string, excludeId?: number): boolean {
    for (const h of holds) {
      if (h.roomno !== roomNo) continue;
      if (excludeId && h.id === excludeId) continue;
      if (!(h.depart <= arrive || h.arrive >= depart)) return true;
    }
    return false;
  }

  function overlapsExistingBooking(roomNo: string, arrive: string, depart: string): boolean {
    // Walk days [arrive, depart)
    const startD = new Date(arrive);
    const endD = new Date(depart);
    for (let d = new Date(startD); d < endD; d = addDays(d, 1)) {
      const day = fmt(d);
      if (isBooked(roomNo, day)) return true;
    }
    return false;
  }

  function overlapsOtherBookingsExcluding(roomNo: string, arrive: string, depart: string, excludeId?: number): boolean {
    const arr = (data?.bookings || []).filter((b) => b.roomno === roomNo);
    for (const b of arr) {
      if (excludeId && b.id === excludeId) continue;
      if (!(b.depart <= arrive || b.arrive >= depart)) return true;
    }
    return false;
  }

  function evaluateResizeConflict(kind: 'booking' | 'hold', roomNo: string, arrive: string, depart: string, id: number) {
    if (kind === 'booking') {
      if (overlapsOtherBookingsExcluding(roomNo, arrive, depart, id)) return true;
      if (overlapsExistingHold(roomNo, arrive, depart)) return true;
      return false;
    } else {
      if (overlapsOtherHoldsExcluding(roomNo, arrive, depart, id)) return true;
      if (overlapsExistingBooking(roomNo, arrive, depart)) return true;
      return false;
    }
  }

  function clearSelection() {
    setSelecting(false);
    setSelRoom("");
    setSelStartIdx(null);
    setSelEndIdx(null);
    selectModeRef.current = "hold";
  }

  async function createHold(roomno: string, arrive: string, depart: string, note?: string) {
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    const res = await fetch(`/api/holds?${sp.toString()}` , {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomno, arrive, depart, note: note || undefined })
    });
    const js = await res.json().catch(() => ({}));
    if (!res.ok || !js?.ok) throw new Error(js?.error || `Create hold failed (${res.status})`);
    await loadHolds();
  }

  async function createBooking(roomno: string, arrive: string, depart: string) {
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    const guestName = window.prompt(`Create booking ${arrive} → ${depart} for room ${roomno}. Guest name:`);
    if (!guestName) return;
    const res = await fetch(`/api/bookings?${sp.toString()}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomno, arrive, depart, guestName, status: "confirm" })
    });
    const js = await res.json().catch(() => ({}));
    if (!res.ok || !js?.ok) throw new Error(js?.error || `Create booking failed (${res.status})`);
    await load();
  }

  async function removeHold(id?: number) {
    if (!id) return;
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    sp.set("id", String(id));
    const res = await fetch(`/api/holds?${sp.toString()}`, { method: "DELETE" });
    const js = await res.json().catch(() => ({}));
    if (!res.ok || !js?.ok) throw new Error(js?.error || `Delete hold failed (${res.status})`);
    await loadHolds();
  }

  async function updateHoldNote(id: number, note: string) {
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    const res = await fetch(`/api/holds/${id}?${sp.toString()}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ note })
    });
    const js = await res.json().catch(() => ({}));
    if (!res.ok || !js?.ok) throw new Error(js?.error || `Update hold failed (${res.status})`);
    await loadHolds();
  }

  async function updateHoldDates(id: number, arrive: string, depart: string) {
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    const res = await fetch(`/api/holds/${id}?${sp.toString()}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ arrive, depart })
    });
    const js = await res.json().catch(() => ({}));
    if (!res.ok || !js?.ok) throw new Error(js?.error || `Update hold dates failed (${res.status})`);
    await loadHolds();
  }

  async function updateBookingDates(id: number, arrive: string, depart: string) {
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    const res = await fetch(`/api/bookings/${id}?${sp.toString()}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ arrive, depart })
    });
    const js = await res.json().catch(() => ({}));
    if (!res.ok || !js?.ok) throw new Error(js?.error || `Update booking dates failed (${res.status})`);
    await load();
  }

  async function convertHoldToBooking(id: number) {
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    const guestName = window.prompt("Convert hold to booking. Guest name:");
    if (!guestName) return;
    const res = await fetch(`/api/holds/${id}/convert?${sp.toString()}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ guestName, status: "confirm" })
    });
    const js = await res.json().catch(() => ({}));
    if (!res.ok || !js?.ok) throw new Error(js?.error || `Convert hold failed (${res.status})`);
    await loadAll();
  }

  // Room status API helpers
  async function createRoomStatus(roomno: string, fromdate: string, todate: string, code: 'HU'|'OO'|'OI', remark?: string) {
    const sp = new URLSearchParams();
    if (db) sp.set('db', db);
    const res = await fetch(`/api/roomstatus?${sp.toString()}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ roomno, fromdate, todate, code, remark: remark || undefined })
    });
    const js = await res.json().catch(() => ({}));
    if (!res.ok || !js?.ok) throw new Error(js?.error || `Create room status failed (${res.status})`);
    await loadStatuses();
  }

  async function deleteRoomStatus(item: RoomStatusItem) {
    const sp = new URLSearchParams();
    if (db) sp.set('db', db);
    const url = item.id ? `/api/roomstatus/${item.id}?${sp.toString()}` : `/api/roomstatus/_?${sp.toString()}`;
    const init: RequestInit = { method: 'DELETE' };
    if (!item.id) {
      init.headers = { 'content-type': 'application/json' } as any;
      init.body = JSON.stringify({ roomno: item.roomno, fromdate: item.fromdate, todate: item.todate, code: item.code, remark: item.remark || '' });
    }
    const res = await fetch(url, init);
    const js = await res.json().catch(() => ({}));
    if (!res.ok || !js?.ok) throw new Error(js?.error || `Delete room status failed (${res.status})`);
    await loadStatuses();
  }

  async function updateRoomStatus(item: RoomStatusItem, updates: { fromdate?: string; todate?: string; code?: 'HU'|'OO'|'OI'; remark?: string }) {
    const sp = new URLSearchParams();
    if (db) sp.set('db', db);
    if (item.id) {
      const res = await fetch(`/api/roomstatus/${item.id}?${sp.toString()}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(updates)
      });
      const js = await res.json().catch(() => ({}));
      if (!res.ok || !js?.ok) throw new Error(js?.error || `Update room status failed (${res.status})`);
    } else {
      // Fallback: delete composite + create new
      await deleteRoomStatus(item);
      await createRoomStatus(item.roomno, updates.fromdate || item.fromdate, updates.todate || item.todate, (updates.code || item.code) as any, updates.remark ?? item.remark);
    }
    await loadStatuses();
  }

  async function createStatusFromContext(roomno: string, day: string, code: 'HU'|'OO'|'OI') {
    const defTo = day;
    const todate = window.prompt(`Create ${code} starting ${day} for room ${roomno}. End date (YYYY-MM-DD, inclusive):`, defTo);
    if (!todate) return;
    const ad = new Date(day); const dd = new Date(todate);
    if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd < ad) { alert('Invalid date range'); return; }
    const departExclusive = fmt(addDays(new Date(todate), 1));
    if (overlapsExistingBooking(roomno, day, departExclusive)) { alert('Overlaps an existing booking'); return; }
    if (overlapsExistingHold(roomno, day, departExclusive)) { alert('Overlaps an existing hold'); return; }
    const remark = window.prompt('Remark (optional):') || undefined;
    try {
      await createRoomStatus(roomno, day, todate, code, remark);
    } catch (e: any) {
      alert(e?.message || String(e));
    }
  }

  async function editStatusFromContext(item: RoomStatusItem) {
    const curFrom = item.fromdate;
    const curTo = item.todate;
    const newFrom = window.prompt('Edit status start date (YYYY-MM-DD):', curFrom) || curFrom;
    const newTo = window.prompt('Edit status end date (YYYY-MM-DD, inclusive):', curTo) || curTo;
    const ad = new Date(newFrom); const dd = new Date(newTo);
    if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd < ad) { alert('Invalid date range'); return; }
    const departExclusive = fmt(addDays(new Date(newTo), 1));
    if (overlapsExistingBooking(item.roomno, newFrom, departExclusive)) { alert('Overlaps an existing booking'); return; }
    if (overlapsExistingHold(item.roomno, newFrom, departExclusive)) { alert('Overlaps an existing hold'); return; }
    const newRemark = (window.prompt('Edit remark:', item.remark || '') ?? (item.remark || ''));
    try {
      await updateRoomStatus(item, { fromdate: newFrom, todate: newTo, remark: newRemark });
    } catch (e: any) {
      alert(e?.message || String(e));
    }
  }

  // Context menu helpers
  async function createHoldFromContext(roomno: string, day: string) {
    // Check if there's selection data stored in context menu
    let arrive = day;
    let defDepart = fmt(addDays(new Date(day), 1));
    
    if (ctxMenu?.selection) {
      // Use the selection stored in context menu
      arrive = ctxMenu.selection.startDay;
      defDepart = fmt(addDays(new Date(ctxMenu.selection.endDay), 1));
      console.log('Using stored selection - arrive:', arrive, 'defDepart:', defDepart);
    } else {
      console.log('No stored selection - using single day:', day);
    }
    
    const depart = window.prompt(`Create hold starting ${arrive} for room ${roomno}. Departure (YYYY-MM-DD):`, defDepart);
    if (!depart) return;
    const ad = new Date(arrive); const dd = new Date(depart);
    if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) { alert('Invalid date range'); return; }
    if (overlapsExistingHold(roomno, arrive, depart)) { alert('Overlaps another hold'); return; }
    if (overlapsExistingBooking(roomno, arrive, depart)) { alert('Overlaps an existing booking'); return; }
    const note = window.prompt('Note (optional):') || undefined;
    try { 
      await createHold(roomno, arrive, depart, note); 
      await loadHolds(); 
      clearSelection(); // Clear selection after successful creation
    } catch (e: any) { 
      alert(e?.message || String(e)); 
    }
  }

  async function createBookingFromContext(roomno: string, day: string) {
    // Check if there's selection data stored in context menu
    let arrive = day;
    let defDepart = fmt(addDays(new Date(day), 1));
    
    if (ctxMenu?.selection) {
      // Use the selection stored in context menu
      arrive = ctxMenu.selection.startDay;
      defDepart = fmt(addDays(new Date(ctxMenu.selection.endDay), 1));
    }
    
    const depart = window.prompt(`Create booking starting ${arrive} for room ${roomno}. Departure (YYYY-MM-DD):`, defDepart);
    if (!depart) return;
    const ad = new Date(arrive); const dd = new Date(depart);
    if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) { alert('Invalid date range'); return; }
    if (overlapsExistingHold(roomno, arrive, depart)) { alert('Overlaps an existing hold'); return; }
    if (overlapsExistingBooking(roomno, arrive, depart)) { alert('Overlaps another booking'); return; }
    try { 
      await createBooking(roomno, arrive, depart); 
      clearSelection(); // Clear selection after successful creation
    } catch (e: any) { 
      alert(e?.message || String(e)); 
    }
  }

  async function changeRoom(b: { id: number }, newRoom: string) {
    if (!newRoom) return;
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/bookings/${(b as any).id}?${sp.toString()}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ room: newRoom })
      });
      const js = await res.json().catch(() => ({}));
      if (!res.ok || !js.ok) throw new Error(js.error || `Change room failed (${res.status})`);
      await load();
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  function isBooked(roomNo: string, day: string) {
    const arr = bookingsByRoom.get(roomNo);
    if (!arr) return null;
    for (const b of arr) {
      if (day >= b.arrive && day < b.depart) return b; // stay nights [arrive, depart)
    }
    return null;
  }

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
          Start:
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          Days:
          <select value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
            {[3,7,14,30].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Room type:
          <select value={roomtype} onChange={(e) => setRoomtype(e.target.value)}>
            <option value="">All</option>
            {roomtypeOptions.map((rt) => (
              <option key={rt} value={rt}>{rt}</option>
            ))}
          </select>
        </label>
        <label>
          Floor:
          <select value={floorid} onChange={(e) => setFloorid(e.target.value)}>
            <option value="">All</option>
            {floorOptions.map((fl) => (
              <option key={fl} value={fl}>{fl}</option>
            ))}
          </select>
        </label>
        <label>
          Building:
          <select value={building} onChange={(e) => setBuilding(e.target.value)}>
            <option value="">All</option>
            {buildingOptions.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
        <button onClick={loadAll} disabled={loading}>Refresh</button>
        <small style={{ opacity: 0.8 }}>
          💡 Tips: 
          • <strong>Drag guest names</strong> to move between rooms 
          • Right-click cells for actions 
          • Drag to select multiple days
          • Double-click booking to open details
        </small>
        {loading && <small>Loading...</small>}
        {error && <small style={{ color: "crimson" }}>Error: {error}</small>}
      </div>

      <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, background: colors.checked_in, display: "inline-block", border: '1px solid #ccc' }} /> Checked-in
          <input type="color" value={colors.checked_in} onChange={(e) => setColors({ ...colors, checked_in: e.target.value })} />
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, background: colors.confirmed, display: "inline-block", border: '1px solid #ccc' }} /> Confirmed
          <input type="color" value={colors.confirmed} onChange={(e) => setColors({ ...colors, confirmed: e.target.value })} />
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, background: colors.pending, display: "inline-block", border: '1px solid #ccc' }} /> Pending
          <input type="color" value={colors.pending} onChange={(e) => setColors({ ...colors, pending: e.target.value })} />
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, background: colors.checked_out, display: "inline-block", border: '1px solid #ccc' }} /> Checked-out
          <input type="color" value={colors.checked_out} onChange={(e) => setColors({ ...colors, checked_out: e.target.value })} />
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, background: colors.canceled, display: "inline-block", border: '1px solid #ccc' }} /> Canceled
          <input type="color" value={colors.canceled} onChange={(e) => setColors({ ...colors, canceled: e.target.value })} />
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, background: colors.hold, display: "inline-block", border: '1px solid #ccc' }} /> Hold
          <input type="color" value={colors.hold} onChange={(e) => setColors({ ...colors, hold: e.target.value })} />
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, background: colors.hu, display: "inline-block", border: '1px solid #ccc' }} /> HU
          <input type="color" value={colors.hu} onChange={(e) => setColors({ ...colors, hu: e.target.value })} />
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, background: colors.oo, display: "inline-block", border: '1px solid #ccc' }} /> OO
          <input type="color" value={colors.oo} onChange={(e) => setColors({ ...colors, oo: e.target.value })} />
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, background: colors.oi, display: "inline-block", border: '1px solid #ccc' }} /> OI
          <input type="color" value={colors.oi} onChange={(e) => setColors({ ...colors, oi: e.target.value })} />
        </span>
      </div>

      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="table-sticky" style={{ borderCollapse: "separate", borderSpacing: 0, minWidth: 600 }}>
          <thead>
            <tr>
              <th>
                Room
              </th>
              {daysArr.map((d) => (
                <th key={d}>
                  {d.slice(5)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data?.rooms || []).map((r) => (
              <tr key={r.roomno}>
                <td
                  title={`Room ${r.roomno}${r.roomtype ? ` • ${r.roomtype}` : ""}${r.rbuilding ? ` • ${r.rbuilding}` : ""}`}
                >
                  {r.roomno}
                </td>
                {daysArr.map((d, i) => {
                  const b = isBooked(r.roomno, d);
                  const h = !b ? findHold(r.roomno, d) : null;
                  const st = getStatus(r.roomno, d);
                  const stColor = st ? statusColorByCode(st.code) : undefined;
                  const bg = b ? statusColor((b as any).status) : h ? colors.hold : (stColor || undefined);
                  let tip = b
                    ? `${b.guestName}\n${b.arrive} → ${b.depart}\n${(b as any).status.replace(/_/g, " ")}`
                    : h
                    ? `Hold\n${h.arrive} → ${h.depart}${h.note ? `\n${h.note}` : ''}`
                    : "";
                  if (st) {
                    tip = `${tip}${tip ? "\n" : ""}${st.code}${st.remark ? ` • ${st.remark}` : ''}`;
                  }
                  const isLeftEdgeBooking = !!b && d === (b as any).arrive;
                  const isRightEdgeBooking = !!b && d === prevDay((b as any).depart);
                  const isLeftEdgeHold = !!h && d === (h as any).arrive;
                  const isRightEdgeHold = !!h && d === prevDay((h as any).depart);
                  const inResize = !!resizing && resizing.roomno === r.roomno && inRange(d, resizing.curArrive, resizing.curDepart);
                  return (
                    <td
                      key={d}
                      data-room={r.roomno}
                      onDragOver={(e) => { 
                        e.preventDefault(); 
                        e.dataTransfer.dropEffect = 'move';
                        setHoverRoom(r.roomno); 
                      }}
                      onDragEnter={(e) => {
                        e.preventDefault();
                        setHoverRoom(r.roomno);
                      }}
                      onDragLeave={(e) => {
                        // Only clear hover if we're leaving the cell entirely
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        const x = e.clientX;
                        const y = e.clientY;
                        if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
                          setHoverRoom("");
                        }
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        console.log('Right-click - before context menu:', {
                          selRoom, 
                          selStartIdx, 
                          selEndIdx, 
                          roomno: r.roomno,
                          day: d
                        });
                        
                        // Preserve selection when opening context menu - don't clear it
                        setCtxMenu({ 
                          x: e.clientX, 
                          y: e.clientY, 
                          roomno: r.roomno, 
                          day: d, 
                          booking: (b || undefined) as any, 
                          hold: h || undefined, 
                          status: findStatusItem(r.roomno, d),
                          // Store current selection state in context menu
                          selection: selRoom === r.roomno && selStartIdx !== null && selEndIdx !== null ? {
                            room: selRoom,
                            startIdx: selStartIdx,
                            endIdx: selEndIdx,
                            startDay: daysArr[Math.min(selStartIdx, selEndIdx)],
                            endDay: daysArr[Math.max(selStartIdx, selEndIdx)]
                          } : undefined
                        });
                        
                        console.log('Right-click - after context menu set:', {
                          hasSelection: selRoom === r.roomno && selStartIdx !== null && selEndIdx !== null,
                          selectionData: selRoom === r.roomno && selStartIdx !== null && selEndIdx !== null ? {
                            startDay: daysArr[Math.min(selStartIdx, selEndIdx)],
                            endDay: daysArr[Math.max(selStartIdx, selEndIdx)]
                          } : null
                        });
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        console.log('Drop event triggered on room:', r.roomno);
                        const cur = dragBookingRef.current;
                        setHoverRoom("");
                        if (cur) {
                          console.log('Dropping guest:', (cur as any).guestName, 'from room:', (cur as any).roomno, 'to room:', r.roomno);
                          
                          // If dropping to same room row, ignore
                          if (b && r.roomno === (b as any).roomno) {
                            console.log('Same room drop ignored');
                            return;
                          }
                          
                          // Check if target room is available for the booking dates
                          const bookingArrive = (cur as any).arrive;
                          const bookingDepart = (cur as any).depart;
                          
                          // Check for conflicts in target room
                          const hasConflict = (data?.bookings || []).some(booking => 
                            booking.roomno === r.roomno && 
                            booking.id !== (cur as any).id &&
                            !(booking.depart <= bookingArrive || booking.arrive >= bookingDepart)
                          );
                          
                          if (hasConflict) {
                            console.log('Conflict detected in target room');
                            alert(`Cannot move ${(cur as any).guestName} to room ${r.roomno}: Room is occupied during those dates.`);
                            return;
                          }
                          
                          // Show confirmation for the move
                          if (confirm(`Move ${(cur as any).guestName} from room ${(cur as any).roomno} to room ${r.roomno}?`)) {
                            console.log('User confirmed room change');
                            changeRoom(cur as any, r.roomno);
                          } else {
                            console.log('User cancelled room change');
                          }
                          dragBookingRef.current = null;
                        } else {
                          console.log('No booking in dragBookingRef');
                        }
                      }}
                      onClick={(e) => {
                        if (b) {
                          if ((e as any).altKey && (e as any).shiftKey) {
                            const curA = (b as any).arrive as string;
                            const curD = (b as any).depart as string;
                            const newA = window.prompt(`Edit booking arrival (YYYY-MM-DD) for room ${r.roomno}:`, curA) || curA;
                            const newD = window.prompt(`Edit booking departure (YYYY-MM-DD) for room ${r.roomno}:`, curD) || curD;
                            const ad = new Date(newA);
                            const dd = new Date(newD);
                            if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) { alert("Invalid date range"); return; }
                            if (overlapsOtherBookingsExcluding(r.roomno, newA, newD, (b as any).id)) { alert("Overlaps another booking"); return; }
                            if (overlapsExistingHold(r.roomno, newA, newD)) { alert("Overlaps an existing hold"); return; }
                            updateBookingDates((b as any).id, newA, newD).catch((err: any) => alert(err?.message || String(err)));
                          } else {
                            const newRoom = window.prompt(`Change room for booking ${(b as any).id} to:`, r.roomno);
                            if (newRoom && newRoom !== r.roomno) changeRoom(b as any, newRoom);
                          }
                        } else if (h) {
                          if ((e as any).altKey && (e as any).shiftKey) {
                            // Edit hold dates
                            const curA = h.arrive;
                            const curD = h.depart;
                            const newA = window.prompt(`Edit hold arrival (YYYY-MM-DD) for room ${h.roomno}:`, curA) || curA;
                            const newD = window.prompt(`Edit hold departure (YYYY-MM-DD) for room ${h.roomno}:`, curD) || curD;
                            const ad = new Date(newA);
                            const dd = new Date(newD);
                            if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) { alert("Invalid date range"); return; }
                            if (overlapsOtherHoldsExcluding(h.roomno, newA, newD, h.id)) { alert("Overlaps another hold"); return; }
                            if (overlapsExistingBooking(h.roomno, newA, newD)) { alert("Overlaps an existing booking"); return; }
                            updateHoldDates(h.id!, newA, newD).catch((err: any) => alert(err?.message || String(err)));
                          } else if ((e as any).altKey) {
                            convertHoldToBooking(h.id!).catch((err: any) => alert(err?.message || String(err)));
                          } else if ((e as any).shiftKey) {
                            const newNote = window.prompt(`Edit note for hold ${h.arrive} → ${h.depart} (room ${h.roomno}):`, h.note || "");
                            if (newNote !== null) {
                              updateHoldNote(h.id!, newNote).catch((err: any) => alert(err?.message || String(err)));
                            }
                          } else {
                            if (confirm(`Remove hold for room ${h.roomno} from ${h.arrive} to ${h.depart}?`)) {
                              removeHold(h.id);
                            }
                          }
                        }
                      }}
                      onDoubleClick={() => { if (b) router.push(`/bookings/${(b as any).id}?db=${encodeURIComponent(db)}`); }}
                      onMouseDown={(e) => {
                        // Start drag-resize from edges
                        if (b && (isLeftEdgeBooking || isRightEdgeBooking)) {
                          e.preventDefault();
                          e.stopPropagation();
                          setResizing({
                            type: 'booking',
                            id: (b as any).id,
                            roomno: r.roomno,
                            anchor: isLeftEdgeBooking ? 'start' : 'end',
                            origArrive: (b as any).arrive,
                            origDepart: (b as any).depart,
                            curArrive: (b as any).arrive,
                            curDepart: (b as any).depart,
                          });
                          return;
                        }
                        if (h && (isLeftEdgeHold || isRightEdgeHold)) {
                          e.preventDefault();
                          e.stopPropagation();
                          setResizing({
                            type: 'hold',
                            id: (h as any).id!,
                            roomno: r.roomno,
                            anchor: isLeftEdgeHold ? 'start' : 'end',
                            origArrive: (h as any).arrive,
                            origDepart: (h as any).depart,
                            curArrive: (h as any).arrive,
                            curDepart: (h as any).depart,
                          });
                          return;
                        }
                        if (!b && !h) {
                          // Enable drag selection but require right-click to create holds
                          e.preventDefault();
                          setSelecting(true);
                          setSelRoom(r.roomno);
                          setSelStartIdx(i);
                          setSelEndIdx(i);
                          selectModeRef.current = ((e as any).altKey || (e as any).ctrlKey) ? "booking" : "hold";
                        }
                      }}
                      onMouseEnter={() => {
                        if (resizing && resizing.roomno === r.roomno) {
                          // Propose new range while dragging
                          const di = i;
                          let newA = resizing.curArrive;
                          let newD = resizing.curDepart;
                          if (resizing.anchor === 'start') {
                            newA = daysArr[Math.min(di, dayIndex(prevDay(resizing.curDepart)))] || resizing.curArrive;
                          } else {
                            // end anchor controls the last night index; depart is next day
                            const lastNightIdx = Math.max(di, dayIndex(resizing.curArrive));
                            newD = fmt(addDays(new Date(daysArr[lastNightIdx] || resizing.curArrive), 1));
                          }
                          // Clamp to valid order
                          const ad = new Date(newA); const dd = new Date(newD);
                          if (!(isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad)) {
                            const conflict = evaluateResizeConflict(resizing.type, resizing.roomno, newA, newD, resizing.id);
                            setResizeConflict(conflict);
                            setResizing({ ...resizing, curArrive: newA, curDepart: newD });
                          }
                        }
                        if (selecting && selRoom === r.roomno) setSelEndIdx(i);
                      }}
                      onMouseUp={async (e) => {
                        if (resizing) return; // handled globally
                        if (selecting && selRoom === r.roomno) {
                          const a = Math.min(selStartIdx ?? i, selEndIdx ?? i);
                          const bidx = Math.max(selStartIdx ?? i, selEndIdx ?? i);
                          // Verify no real booking in range
                          for (let k = a; k <= bidx; k++) {
                            const day = daysArr[k];
                            if (isBooked(r.roomno, day)) { clearSelection(); return; }
                          }
                          const arrive = daysArr[a];
                          const depart = fmt(addDays(new Date(daysArr[bidx]), 1));
                          if (selectModeRef.current === "booking") {
                            // Create booking path (Alt/Ctrl held)
                            if (overlapsExistingHold(r.roomno, arrive, depart)) {
                              alert(`Cannot create booking: overlaps an existing hold in room ${r.roomno}.`);
                              clearSelection();
                              return;
                            }
                            try {
                              await createBooking(r.roomno, arrive, depart);
                            } catch (err: any) {
                              alert(err?.message || String(err));
                            } finally {
                              clearSelection();
                            }
                          } else {
                            // Default: create hold automatically
                            if (overlapsExistingHold(r.roomno, arrive, depart)) {
                              alert(`Cannot create hold: overlaps an existing hold in room ${r.roomno}.`);
                              clearSelection();
                              return;
                            }
                            const note = window.prompt(`Create hold ${arrive} → ${depart} for room ${r.roomno}. Note (optional):`);
                            if (note !== null) {
                              try {
                                await createHold(r.roomno, arrive, depart, note || undefined);
                                await loadHolds();
                              } catch (e: any) {
                                alert(e?.message || String(e));
                              }
                            }
                            clearSelection();
                          }
                        }
                      }}
                      style={{
                        background: bg,
                        boxShadow: stColor && (b || h) ? `inset 0 4px 0 0 ${stColor}` : undefined,
                        cursor: (() => {
                          // For bookings, always show resize cursor on edges
                          if (b && (isLeftEdgeBooking || isRightEdgeBooking)) {
                            return 'ew-resize';
                          }
                          
                          // For holds, show resize cursor on edges
                          if ((isLeftEdgeHold || isRightEdgeHold)) {
                            return 'ew-resize';
                          }
                          
                          // Default cursor for everything else
                          return b ? "default" : "default";
                        })(),
                        minWidth: 36,
                        textAlign: "center",
                        outline: hoverRoom===r.roomno? '3px dashed #007bff' : undefined,
                        backgroundColor: hoverRoom===r.roomno && dragBookingRef.current ? 'rgba(0,123,255,0.1)' : (inResize ? (resizeConflict ? 'rgba(220,0,0,0.25)' : 'rgba(25,118,210,0.18)') : (bg || (selRoom===r.roomno && selStartIdx!==null && selEndIdx!==null && i>=Math.min(selStartIdx, selEndIdx) && i<=Math.max(selStartIdx, selEndIdx) && !b && !h ? 'rgba(25,118,210,0.15)' : undefined))),
                        color: b ? contrastText(bg) : undefined
                      }}
                      title={tip}
                    >
                      {b ? (
                        <div
                          draggable="true"
                          style={{
                            display: 'block',
                            padding: '2px 4px',
                            fontSize: 12,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            cursor: 'grab',
                            borderRadius: '3px',
                            backgroundColor: 'rgba(255,255,255,0.1)',
                            border: '1px solid rgba(255,255,255,0.2)',
                            transition: 'all 0.2s ease',
                            userSelect: 'none',
                            position: 'relative',
                          }}
                          onDragStart={(e) => {
                            console.log('🚀 DRAG STARTED for guest:', (b as any).guestName, 'in room:', r.roomno);
                            e.stopPropagation();
                            dragBookingRef.current = b as any;
                            e.dataTransfer.setData('text/plain', `${(b as any).guestName}`);
                            e.dataTransfer.effectAllowed = 'move';
                            (e.target as HTMLElement).style.opacity = '0.5';
                          }}
                          onDragEnd={(e) => {
                            console.log('🏁 DRAG ENDED');
                            (e.target as HTMLElement).style.opacity = '1';
                            dragBookingRef.current = null;
                            setHoverRoom("");
                          }}
                          onMouseDown={(e) => {
                            console.log('👆 Mouse down on guest:', (b as any).guestName);
                            e.preventDefault();
                            
                            const rect = (e.target as HTMLElement).getBoundingClientRect();
                            const isRightEdge = e.clientX > rect.right - 10; // 10px from right edge
                            
                            let isDragging = false;
                            let isResizing = false;
                            const startX = e.clientX;
                            const startY = e.clientY;
                            
                            const handleMouseMove = (moveEvent: MouseEvent) => {
                              const deltaX = Math.abs(moveEvent.clientX - startX);
                              const deltaY = Math.abs(moveEvent.clientY - startY);
                              
                              if (!isDragging && !isResizing && (deltaX > 5 || deltaY > 5)) {
                                if (isRightEdge && isRightEdgeBooking) {
                                  // Start resizing
                                  isResizing = true;
                                  console.log('📏 RESIZE STARTED for guest:', (b as any).guestName);
                                  (e.target as HTMLElement).style.cursor = 'ew-resize';
                                } else {
                                  // Start dragging
                                  isDragging = true;
                                  console.log('🚀 MANUAL DRAG STARTED for guest:', (b as any).guestName);
                                  dragBookingRef.current = b as any;
                                  (e.target as HTMLElement).style.opacity = '0.5';
                                  (e.target as HTMLElement).style.cursor = 'grabbing';
                                }
                              }
                              
                              if (isDragging) {
                                // Find element under cursor for room transfer
                                const elementBelow = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
                                const cell = elementBelow?.closest('td');
                                if (cell) {
                                  const roomMatch = cell.getAttribute('data-room');
                                  if (roomMatch) {
                                    setHoverRoom(roomMatch);
                                  }
                                }
                              } else if (isResizing) {
                                // Calculate new departure date based on mouse position
                                const deltaX = moveEvent.clientX - startX;
                                
                                // Get actual cell width from the table
                                const table = document.querySelector('table');
                                const firstCell = table?.querySelector('td');
                                const actualCellWidth = firstCell ? firstCell.getBoundingClientRect().width : 50;
                                
                                const daysToAdd = Math.max(0, Math.round(deltaX / actualCellWidth));
                                
                                if (daysToAdd > 0) {
                                  console.log('📏 Extending by', daysToAdd, 'days (deltaX:', deltaX, 'cellWidth:', actualCellWidth, ')');
                                  // Visual feedback could be added here
                                }
                              }
                            };
                            
                            const handleMouseUp = (upEvent: MouseEvent) => {
                              document.removeEventListener('mousemove', handleMouseMove);
                              document.removeEventListener('mouseup', handleMouseUp);
                              
                              if (isDragging) {
                                console.log('🏁 MANUAL DRAG ENDED');
                                (e.target as HTMLElement).style.opacity = '1';
                                (e.target as HTMLElement).style.cursor = 'grab';
                                
                                // Find drop target for room transfer
                                const elementBelow = document.elementFromPoint(upEvent.clientX, upEvent.clientY);
                                const cell = elementBelow?.closest('td');
                                if (cell) {
                                  const roomMatch = cell.getAttribute('data-room');
                                  if (roomMatch && dragBookingRef.current) {
                                    console.log('📍 DROP on room:', roomMatch);
                                    const cur = dragBookingRef.current;
                                    if (roomMatch !== (cur as any).roomno) {
                                      if (confirm(`Move ${(cur as any).guestName} from room ${(cur as any).roomno} to room ${roomMatch}?`)) {
                                        changeRoom(cur as any, roomMatch);
                                      }
                                    }
                                  }
                                }
                                
                                dragBookingRef.current = null;
                                setHoverRoom("");
                              } else if (isResizing) {
                                console.log('📏 RESIZE ENDED');
                                (e.target as HTMLElement).style.cursor = isRightEdgeBooking ? 'ew-resize' : 'grab';
                                
                                // Calculate final departure date
                                const deltaX = upEvent.clientX - startX;
                                
                                // Get actual cell width from the table
                                const table = document.querySelector('table');
                                const firstCell = table?.querySelector('td');
                                const actualCellWidth = firstCell ? firstCell.getBoundingClientRect().width : 50;
                                
                                const daysToAdd = Math.max(0, Math.round(deltaX / actualCellWidth));
                                
                                if (daysToAdd > 0) {
                                  const currentDepart = new Date((b as any).depart);
                                  const newDepart = addDays(currentDepart, daysToAdd);
                                  const newDepartStr = fmt(newDepart);
                                  
                                  if (confirm(`Extend ${(b as any).guestName}'s stay until ${newDepartStr}?`)) {
                                    console.log('✅ Extending departure to:', newDepartStr);
                                    
                                    // Update data state immediately
                                    if (data?.bookings) {
                                      const updatedBookings = data.bookings.map(booking => 
                                        booking.id === (b as any).id ? {
                                          ...booking,
                                          depart: newDepartStr
                                        } : booking
                                      );
                                      
                                      console.log('📊 Updated bookings:', updatedBookings);
                                      
                                      // Force state update with new object reference
                                      setData(prevData => ({
                                        ...prevData!,
                                        bookings: updatedBookings
                                      }));
                                      
                                      // Force component re-render
                                      setTimeout(() => {
                                        console.log('🔄 Force refresh after resize');
                                        setData(prevData => ({ ...prevData! }));
                                      }, 100);
                                    }
                                  }
                                }
                              }
                            };
                            
                            document.addEventListener('mousemove', handleMouseMove);
                            document.addEventListener('mouseup', handleMouseUp);
                          }}
                          onMouseEnter={(e) => {
                            console.log('🖱️ Mouse enter on guest:', (b as any).guestName);
                            if (!resizing) {
                              (e.target as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.2)';
                              (e.target as HTMLElement).style.transform = 'scale(1.02)';
                            }
                          }}
                          onMouseLeave={(e) => {
                            if (!resizing) {
                              (e.target as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.1)';
                              (e.target as HTMLElement).style.transform = 'scale(1)';
                            }
                          }}
                          title={`Drag ${(b as any).guestName} to move to another room`}
                        >
                          {(b as any).guestName || 'No Name'}
                          {isRightEdgeBooking && (
                            <div
                              style={{
                                position: 'absolute',
                                right: 0,
                                top: 0,
                                bottom: 0,
                                width: '8px',
                                cursor: 'ew-resize',
                                backgroundColor: 'rgba(255,255,255,0.3)',
                                borderRadius: '0 3px 3px 0',
                                zIndex: 10,
                              }}
                              title="Drag to extend departure date"
                              onMouseEnter={(e) => {
                                (e.target as HTMLElement).parentElement!.style.cursor = 'ew-resize';
                              }}
                              onMouseLeave={(e) => {
                                (e.target as HTMLElement).parentElement!.style.cursor = 'grab';
                              }}
                            />
                          )}
                        </div>
                      ) : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ctxMenu && (
        <div
          style={{ position: 'fixed', top: ctxMenu.y, left: ctxMenu.x, background: '#fff', border: '1px solid #ccc', boxShadow: '0 2px 8px rgba(0,0,0,0.15)', zIndex: 9999, minWidth: 240 }}
          onClick={(e) => e.stopPropagation()}
       >
          <ul style={{ listStyle: 'none', margin: 0, padding: 6 }}>
            {ctxMenu.booking ? (
              <>
                <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { router.push(`/bookings/${ctxMenu.booking!.id}?db=${encodeURIComponent(db)}`); setCtxMenu(null); }}>Open booking…</li>
                <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { const newRoom = window.prompt(`Change room for booking ${ctxMenu.booking!.id} to:`, ctxMenu.roomno); if (newRoom && newRoom !== ctxMenu.roomno) changeRoom(ctxMenu.booking as any, newRoom); setCtxMenu(null); }}>Change room…</li>
                <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { const curA = ctxMenu.booking!.arrive; const curD = ctxMenu.booking!.depart; const newA = window.prompt(`Edit booking arrival (YYYY-MM-DD):`, curA) || curA; const newD = window.prompt(`Edit booking departure (YYYY-MM-DD):`, curD) || curD; const ad = new Date(newA); const dd = new Date(newD); if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) { alert('Invalid date range'); } else if (overlapsOtherBookingsExcluding(ctxMenu.roomno, newA, newD, ctxMenu.booking!.id)) { alert('Overlaps another booking'); } else if (overlapsExistingHold(ctxMenu.roomno, newA, newD)) { alert('Overlaps an existing hold'); } else { updateBookingDates(ctxMenu.booking!.id, newA, newD).catch((err: any) => alert(err?.message || String(err))); } setCtxMenu(null); }}>Edit dates…</li>
                <li style={{ margin: '4px 0', borderTop: '1px solid #eee' }} />
                {ctxMenu.status ? (
                  <>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { editStatusFromContext(ctxMenu.status!); setCtxMenu(null); }}>Edit room status…</li>
                    <li style={{ padding: '6px 10px', cursor: 'pointer', color: '#b00020' }} onClick={() => { if (confirm(`Remove status ${ctxMenu.status!.code} (${ctxMenu.status!.fromdate} → ${ctxMenu.status!.todate}) for room ${ctxMenu.roomno}?`)) deleteRoomStatus(ctxMenu.status!); setCtxMenu(null); }}>Remove room status</li>
                  </>
                ) : (
                  <>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { createStatusFromContext(ctxMenu.roomno, ctxMenu.day, 'HU'); setCtxMenu(null); }}>Create HU…</li>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { createStatusFromContext(ctxMenu.roomno, ctxMenu.day, 'OO'); setCtxMenu(null); }}>Create OO…</li>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { createStatusFromContext(ctxMenu.roomno, ctxMenu.day, 'OI'); setCtxMenu(null); }}>Create OI…</li>
                  </>
                )}
              </>
            ) : ctxMenu.hold ? (
              <>
                <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { convertHoldToBooking(ctxMenu.hold!.id!); setCtxMenu(null); }}>Convert hold to booking…</li>
                <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { const curA = ctxMenu.hold!.arrive; const curD = ctxMenu.hold!.depart; const newA = window.prompt(`Edit hold arrival (YYYY-MM-DD):`, curA) || curA; const newD = window.prompt(`Edit hold departure (YYYY-MM-DD):`, curD) || curD; const ad = new Date(newA); const dd = new Date(newD); if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) { alert('Invalid date range'); } else if (overlapsOtherHoldsExcluding(ctxMenu.roomno, newA, newD, ctxMenu.hold!.id)) { alert('Overlaps another hold'); } else if (overlapsExistingBooking(ctxMenu.roomno, newA, newD)) { alert('Overlaps an existing booking'); } else { updateHoldDates(ctxMenu.hold!.id!, newA, newD).catch((err: any) => alert(err?.message || String(err))); } setCtxMenu(null); }}>Edit hold dates…</li>
                <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { const newNote = window.prompt('Edit note:', ctxMenu.hold!.note || ''); if (newNote !== null) updateHoldNote(ctxMenu.hold!.id!, newNote).catch((err: any) => alert(err?.message || String(err))); setCtxMenu(null); }}>Edit note…</li>
                <li style={{ padding: '6px 10px', cursor: 'pointer', color: '#b00020' }} onClick={() => { if (confirm(`Remove hold for room ${ctxMenu.roomno} from ${ctxMenu.hold!.arrive} to ${ctxMenu.hold!.depart}?`)) removeHold(ctxMenu.hold!.id); setCtxMenu(null); }}>Remove hold</li>
                <li style={{ margin: '4px 0', borderTop: '1px solid #eee' }} />
                {ctxMenu.status ? (
                  <>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { editStatusFromContext(ctxMenu.status!); setCtxMenu(null); }}>Edit room status…</li>
                    <li style={{ padding: '6px 10px', cursor: 'pointer', color: '#b00020' }} onClick={() => { if (confirm(`Remove status ${ctxMenu.status!.code} (${ctxMenu.status!.fromdate} → ${ctxMenu.status!.todate}) for room ${ctxMenu.roomno}?`)) deleteRoomStatus(ctxMenu.status!); setCtxMenu(null); }}>Remove room status</li>
                  </>
                ) : (
                  <>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { createStatusFromContext(ctxMenu.roomno, ctxMenu.day, 'HU'); setCtxMenu(null); }}>Create HU…</li>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { createStatusFromContext(ctxMenu.roomno, ctxMenu.day, 'OO'); setCtxMenu(null); }}>Create OO…</li>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { createStatusFromContext(ctxMenu.roomno, ctxMenu.day, 'OI'); setCtxMenu(null); }}>Create OI…</li>
                  </>
                )}
              </>
            ) : (
              <>
                <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { 
                  // Check if there's a selection and use it, otherwise use clicked day
                  const targetRoom = selRoom === ctxMenu.roomno ? selRoom : ctxMenu.roomno;
                  const targetDay = selRoom === ctxMenu.roomno && selStartIdx !== null && selEndIdx !== null ? daysArr[Math.min(selStartIdx, selEndIdx)] : ctxMenu.day;
                  createHoldFromContext(targetRoom, targetDay); 
                  setCtxMenu(null); 
                }}>Create hold…</li>
                <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { 
                  // Check if there's a selection and use it, otherwise use clicked day
                  const targetRoom = selRoom === ctxMenu.roomno ? selRoom : ctxMenu.roomno;
                  const targetDay = selRoom === ctxMenu.roomno && selStartIdx !== null && selEndIdx !== null ? daysArr[Math.min(selStartIdx, selEndIdx)] : ctxMenu.day;
                  createBookingFromContext(targetRoom, targetDay); 
                  setCtxMenu(null); 
                }}>Create booking…</li>
                <li style={{ margin: '4px 0', borderTop: '1px solid #eee' }} />
                {ctxMenu.status ? (
                  <>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { editStatusFromContext(ctxMenu.status!); setCtxMenu(null); }}>Edit room status…</li>
                    <li style={{ padding: '6px 10px', cursor: 'pointer', color: '#b00020' }} onClick={() => { if (confirm(`Remove status ${ctxMenu.status!.code} (${ctxMenu.status!.fromdate} → ${ctxMenu.status!.todate}) for room ${ctxMenu.roomno}?`)) deleteRoomStatus(ctxMenu.status!); setCtxMenu(null); }}>Remove room status</li>
                  </>
                ) : (
                  <>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { createStatusFromContext(ctxMenu.roomno, ctxMenu.day, 'HU'); setCtxMenu(null); }}>Create HU…</li>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { createStatusFromContext(ctxMenu.roomno, ctxMenu.day, 'OO'); setCtxMenu(null); }}>Create OO…</li>
                    <li style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => { createStatusFromContext(ctxMenu.roomno, ctxMenu.day, 'OI'); setCtxMenu(null); }}>Create OI…</li>
                  </>
                )}
              </>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
