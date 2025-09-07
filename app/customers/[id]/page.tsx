import Link from "next/link";

export const dynamic = "force-dynamic";

async function getCustomer(id: string, db?: string) {
  const sp = new URLSearchParams();
  if (db) sp.set("db", db);
  const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL || ""}/api/customers/${id}?${sp.toString()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load customer ${id}`);
  return res.json();
}

export default async function CustomerDetailPage({ params, searchParams }: { params: { id: string }, searchParams: { db?: string } }) {
  const id = params.id;
  const db = searchParams?.db;
  const { ok, customer, name, stays, error } = await getCustomer(id, db);

  if (!ok) {
    return (
      <section className="full-bleed page-1080 tight-80 with-left-gap">
        <h1>Customer #{id}</h1>
        <p style={{ color: "crimson" }}>Error: {error || "Unknown error"}</p>
        <p><Link href={`/customers${db ? `?db=${encodeURIComponent(db)}` : ""}`}>Back to list</Link></p>
      </section>
    );
  }

  return (
    <section className="full-bleed page-1080 tight-80 with-left-gap">
      <h1>Customer: {name || "(unnamed)"}</h1>
      <p><Link href={`/customers${db ? `?db=${encodeURIComponent(db)}` : ""}`}>← Back to list</Link></p>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div>
          <h3>Recent stays</h3>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Booking</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Room</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Check-in</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Check-out</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {(stays || []).map((s: any) => (
                <tr key={s.id}>
                  <td><Link href={`/bookings/${s.id}${db ? `?db=${encodeURIComponent(db)}` : ""}`}>#{s.id}</Link></td>
                  <td>{s.room}</td>
                  <td>{s.checkin}</td>
                  <td>{s.checkout}</td>
                  <td>{s.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!stays || stays.length === 0) && <div style={{ marginTop: 8, color: "#666" }}>No stays found.</div>}
        </div>
        <div>
          <h3>Raw</h3>
          <pre style={{ background: "#f7f7f7", padding: 8, maxHeight: 400, overflow: "auto" }}>
            {JSON.stringify(customer, null, 2)}
          </pre>
        </div>
      </div>
    </section>
  );
}
