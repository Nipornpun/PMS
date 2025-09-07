"use client";
import { useState } from "react";

const STATUS_OPTIONS = [
  { id: "pending", label: "Pending" },
  { id: "confirmed", label: "Confirmed" },
  { id: "checked_in", label: "Checked-in" },
  { id: "checked_out", label: "Checked-out" },
  { id: "canceled", label: "Canceled" },
] as const;

export default function BookingEditorClient({ id, db, initial }: {
  id: string | number;
  db?: string;
  initial?: { status?: string; room?: string };
}) {
  const [status, setStatus] = useState<string>(initial?.status || "");
  const [room, setRoom] = useState<string>(initial?.room || "");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string>("");

  async function save() {
    setLoading(true);
    setMsg("");
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/bookings/${id}?${sp.toString()}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, room }),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) throw new Error(d.error || `Save failed (${res.status})`);
      setMsg("Saved");
    } catch (e: any) {
      setMsg(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, background: "#fafafa" }}>
      <h3>Edit Booking</h3>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <label>
          Status:
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="">- keep -</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label>
          Room:
          <input value={room} onChange={(e) => setRoom(e.target.value)} placeholder="Roomno" style={{ marginLeft: 6, width: 120 }} />
        </label>
        <button onClick={save} disabled={loading}>Save</button>
        {loading && <small>Saving...</small>}
        {msg && <small style={{ color: msg === "Saved" ? "green" : "crimson" }}>{msg}</small>}
      </div>
    </div>
  );
}
