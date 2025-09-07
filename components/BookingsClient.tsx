"use client";
import { useEffect, useRef, useState } from "react";
import type { Booking } from "../lib/types";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export default function BookingsClient() {
  type ApiRes = { items: Booking[]; total: number; page: number; limit: number } | Booking[];

  const [items, setItems] = useState<Booking[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(true);

  const [db, setDb] = useState<string>("hhakfo");
  const [q, setQ] = useState("");
  const [qInput, setQInput] = useState("");
  const [room, setRoom] = useState("");
  const [status, setStatus] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [sort, setSort] = useState<"id"|"guest"|"room"|"checkin"|"checkout"|"status">("checkin");
  const [dir, setDir] = useState<"asc"|"desc">("desc");
  const [showId, setShowId] = useState(true);
  const [showGuest, setShowGuest] = useState(true);
  const [showRoom, setShowRoom] = useState(true);
  const [showCheckin, setShowCheckin] = useState(true);
  const [showCheckout, setShowCheckout] = useState(true);
  const [showStatus, setShowStatus] = useState(true);

  // Inline edit state
  const STATUS_OPTIONS: Booking["status"][] = [
    "pending",
    "confirmed",
    "checked_in",
    "checked_out",
    "canceled",
  ];
  const [editRoom, setEditRoom] = useState<Record<number, string>>({});
  const [editStatus, setEditStatus] = useState<Record<number, Booking["status"]>>({});
  const [saving, setSaving] = useState<Record<number, boolean>>({});
  const [saveMsg, setSaveMsg] = useState<Record<number, string>>({});

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const inited = useRef(false);

  // Hydrate initial state from URL once
  useEffect(() => {
    if (inited.current) return;
    const sp = searchParams;
    const get = (k: string) => sp.get(k) ?? "";
    const num = (k: string, d: number) => {
      const v = Number(sp.get(k));
      return Number.isFinite(v) && v > 0 ? v : d;
    };
    const p = num("page", 1);
    const l = num("limit", 20);
    const dbq = sp.get("db") || "hhakfo";
    const qv = get("q");
    const srt = (sp.get("sort") || "checkin").toLowerCase();
    const dr = (sp.get("dir") || "desc").toLowerCase();
    setDb(dbq);
    setQ(qv);
    setQInput(qv);
    setRoom(get("room"));
    setStatus(get("status"));
    setStart(get("start"));
    setEnd(get("end"));
    setPage(p);
    setLimit(l);
    if (["id","guest","room","checkin","checkout","status"].includes(srt)) setSort(srt as any);
    if (["asc","desc"].includes(dr)) setDir(dr as any);
    inited.current = true;
    // trigger initial load based on URL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // React to external changes in ?db (e.g., from global Nav selector)
  useEffect(() => {
    if (!inited.current) return;
    const spDb = searchParams.get("db") || "hhakfo";
    if (spDb !== db) setDb(spDb);
    // Do not sync other filters to avoid clobbering local edits
  }, [searchParams, db]);

  // Debounce search input -> q
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput), 300);
    return () => clearTimeout(t);
  }, [qInput]);

  function makeUrl(p = page) {
    const sp = new URLSearchParams();
    sp.set("page", String(p));
    sp.set("limit", String(limit));
    if (db) sp.set("db", db);
    if (q) sp.set("q", q);
    if (room) sp.set("room", room);
    if (status) sp.set("status", status);
    if (start) sp.set("start", start);
    if (end) sp.set("end", end);
    if (sort) sp.set("sort", sort);
    if (dir) sp.set("dir", dir);
    return `/api/bookings?${sp.toString()}`;
  }

  async function load(p = page) {
    setLoading(true);
    try {
      const res = await fetch(makeUrl(p));
      const d: ApiRes = await res.json();
      if (Array.isArray(d)) {
        setItems(d);
        setTotal(d.length);
        setPage(1);
        setLimit(d.length || 20);
      } else {
        setItems(d.items || []);
        setTotal(d.total || 0);
        setPage(d.page || 1);
        setLimit(d.limit || 20);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // reset to first page when filters change
    if (!inited.current) return; // wait for initial hydration
    setPage(1);
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, q, room, status, start, end, limit, sort, dir]);

  // Keep URL in sync with current state (including page)
  useEffect(() => {
    if (!inited.current) return;
    const sp = new URLSearchParams();
    sp.set("page", String(page));
    sp.set("limit", String(limit));
    if (db) sp.set("db", db);
    if (q) sp.set("q", q);
    if (room) sp.set("room", room);
    if (status) sp.set("status", status);
    if (start) sp.set("start", start);
    if (end) sp.set("end", end);
    if (sort) sp.set("sort", sort);
    if (dir) sp.set("dir", dir);
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, q, room, status, start, end, limit, page, sort, dir]);

  function onSort(col: "id"|"guest"|"room"|"checkin"|"checkout"|"status") {
    setPage(1);
    if (sort === col) {
      setDir(dir === "asc" ? "desc" : "asc");
    } else {
      setSort(col);
      setDir(col === "id" || col === "checkin" || col === "checkout" ? "desc" : "asc");
    }
  }

  function exportCsv() {
    const url = makeUrl(1) + (makeUrl(1).includes("?") ? "&" : "?") + "format=csv";
    window.open(url, "_blank");
  }

  function getEditedRoom(b: Booking) {
    const v = editRoom[b.id];
    return typeof v === "string" ? v : b.room || "";
  }
  function getEditedStatus(b: Booking) {
    const v = editStatus[b.id];
    return (v as any) || b.status;
  }

  function hasChanges(b: Booking) {
    return getEditedRoom(b) !== (b.room || "") || getEditedStatus(b) !== b.status;
  }

  async function saveRow(b: Booking) {
    if (!hasChanges(b)) return;
    setSaving((s) => ({ ...s, [b.id]: true }));
    setSaveMsg((m) => ({ ...m, [b.id]: "" }));
    try {
      const body: any = {};
      const newRoom = getEditedRoom(b);
      const newStatus = getEditedStatus(b);
      if (newRoom !== (b.room || "")) body.room = newRoom;
      if (newStatus !== b.status) body.status = newStatus;
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/bookings/${b.id}?${sp.toString()}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) throw new Error(d.error || `Save failed (${res.status})`);
      // Update current list
      setItems((arr) => arr.map((it) => (it.id === b.id ? { ...it, room: newRoom, status: newStatus } : it)));
      setSaveMsg((m) => ({ ...m, [b.id]: "Saved" }));
    } catch (e: any) {
      setSaveMsg((m) => ({ ...m, [b.id]: e?.message || String(e) }));
    } finally {
      setSaving((s) => ({ ...s, [b.id]: false }));
    }
  }

  function resetRow(b: Booking) {
    setEditRoom((m) => { const { [b.id]: _, ...rest } = m; return rest; });
    setEditStatus((m) => { const { [b.id]: _, ...rest } = m; return rest; });
    setSaveMsg((m) => { const { [b.id]: _, ...rest } = m; return rest; });
  }

  const hasPrev = page > 1;
  const hasNext = page * limit < total;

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
        <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search name/room..." />
        <input value={room} onChange={(e) => setRoom(e.target.value)} placeholder="Room" style={{ width: 90 }} />
        <label>
          Status:
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="">All</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="checked_in">Checked-in</option>
            <option value="checked_out">Checked-out</option>
            <option value="canceled">Canceled</option>
          </select>
        </label>
        <label>
          Start:
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          End:
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label>
          Page size:
          <select value={String(limit)} onChange={(e) => setLimit(Number(e.target.value))}>
            {[10,20,50,100,200].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <button onClick={() => load()} disabled={loading}>Refresh</button>
        <button onClick={exportCsv} disabled={loading}>Export CSV</button>
        <small>{loading ? "Loading..." : `${total} total`}</small>
      </div>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 6 }}>
        <strong>Columns:</strong>
        <label><input type="checkbox" checked={showId} onChange={(e) => setShowId(e.target.checked)} /> ID</label>
        <label><input type="checkbox" checked={showGuest} onChange={(e) => setShowGuest(e.target.checked)} /> Guest</label>
        <label><input type="checkbox" checked={showRoom} onChange={(e) => setShowRoom(e.target.checked)} /> Room</label>
        <label><input type="checkbox" checked={showCheckin} onChange={(e) => setShowCheckin(e.target.checked)} /> Check-in</label>
        <label><input type="checkbox" checked={showCheckout} onChange={(e) => setShowCheckout(e.target.checked)} /> Check-out</label>
        <label><input type="checkbox" checked={showStatus} onChange={(e) => setShowStatus(e.target.checked)} /> Status</label>
      </div>

      <table>
        <thead>
          <tr>
            {showId && (
              <th style={{ textAlign: "right", cursor: "pointer" }} onClick={() => onSort("id")}>
                ID {sort==="id" ? (dir==="asc"?"▲":"▼") : ""}
              </th>
            )}
            {showGuest && (
              <th style={{ cursor: "pointer" }} onClick={() => onSort("guest")}>
                Guest {sort==="guest" ? (dir==="asc"?"▲":"▼") : ""}
              </th>
            )}
            {showRoom && (
              <th style={{ cursor: "pointer" }} onClick={() => onSort("room")}>
                Room {sort==="room" ? (dir==="asc"?"▲":"▼") : ""}
              </th>
            )}
            {showCheckin && (
              <th style={{ cursor: "pointer" }} onClick={() => onSort("checkin")}>
                Check-in {sort==="checkin" ? (dir==="asc"?"▲":"▼") : ""}
              </th>
            )}
            {showCheckout && (
              <th style={{ cursor: "pointer" }} onClick={() => onSort("checkout")}>
                Check-out {sort==="checkout" ? (dir==="asc"?"▲":"▼") : ""}
              </th>
            )}
            {showStatus && (
              <th style={{ cursor: "pointer" }} onClick={() => onSort("status")}>
                Status {sort==="status" ? (dir==="asc"?"▲":"▼") : ""}
              </th>
            )}
            <th>New room</th>
            <th>New status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((b) => (
            <tr key={b.id}>
              {showId && <td style={{ textAlign: "right" }}>{b.id}</td>}
              {showGuest && (
                <td>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <Link href={`/bookings/${b.id}${db ? `?db=${encodeURIComponent(db)}` : ""}`}>
                      {b.guestName}
                    </Link>
                    <small>
                      <Link href={`/customers/${b.id}${db ? `?db=${encodeURIComponent(db)}` : ""}`}>Customer</Link>
                    </small>
                  </div>
                </td>
              )}
              {showRoom && <td>{b.room}</td>}
              {showCheckin && <td>{b.checkin}</td>}
              {showCheckout && <td>{b.checkout}</td>}
              {showStatus && <td>{b.status}</td>}
              <td>
                <input
                  value={getEditedRoom(b)}
                  onChange={(e) => setEditRoom((m) => ({ ...m, [b.id]: e.target.value }))}
                  placeholder="Room"
                  style={{ width: 90 }}
                />
              </td>
              <td>
                <select
                  value={getEditedStatus(b)}
                  onChange={(e) => setEditStatus((m) => ({ ...m, [b.id]: e.target.value as Booking["status"] }))}
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
                  ))}
                </select>
              </td>
              <td>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button onClick={() => saveRow(b)} disabled={saving[b.id] || !hasChanges(b)}>
                    {saving[b.id] ? "Saving..." : "Save"}
                  </button>
                  <button onClick={() => resetRow(b)} disabled={saving[b.id] || !hasChanges(b)}>Reset</button>
                  {saveMsg[b.id] && (
                    <small style={{ color: saveMsg[b.id] === "Saved" ? "green" : "crimson" }}>{saveMsg[b.id]}</small>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <button onClick={() => { const p = page - 1; setPage(p); load(p); }} disabled={!hasPrev || loading}>Prev</button>
        <span>Page {page} / {Math.max(1, Math.ceil(total / limit))}</span>
        <button onClick={() => { const p = page + 1; setPage(p); load(p); }} disabled={!hasNext || loading}>Next</button>
      </div>
    </div>
  );
}
