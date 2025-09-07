import Link from "next/link";
import BookingEditorClient from "../../../components/BookingEditorClient";
import FolioTransactionsClient from "../../../components/FolioTransactionsClient";

export const dynamic = "force-dynamic";

async function getBooking(id: string, db?: string) {
  const sp = new URLSearchParams();
  if (db) sp.set("db", db);
  const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL || ""}/api/bookings/${id}?${sp.toString()}`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(`Failed to load booking ${id}`);
  return res.json();
}

export default async function BookingDetailPage({ params, searchParams }: { params: { id: string }, searchParams: { db?: string } }) {
  const id = params.id;
  const db = searchParams?.db;
  const { ok, booking, folioTotals, error } = await getBooking(id, db);

  if (!ok) {
    return (
      <section
        className="full-bleed page-1080 tight-80 with-left-gap"
        style={{ ["--left-gap" as any]: "20px" }}
      >
        <h1>Booking #{id}</h1>
        <p style={{ color: "crimson" }}>Error: {error || "Unknown error"}</p>
        <p><Link href={`/bookings${db ? `?db=${encodeURIComponent(db)}` : ""}`}>Back to list</Link></p>
      </section>
    );
  }

  return (
    <section
      className="full-bleed page-1080 tight-80 with-left-gap"
      style={{ ["--left-gap" as any]: "20px" }}
    >
      <h1>Booking #{id}</h1>
      <p><Link href={`/bookings${db ? `?db=${encodeURIComponent(db)}` : ""}`}>← Back to list</Link></p>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div>
          <h3>Summary</h3>
          <ul>
            <li><strong>Guest:</strong> {
              (() => {
                const nm = booking.guestName || `${booking.firstname || ''} ${booking.lastname || ''}`;
                return <Link href={`/customers/${id}${db ? `?db=${encodeURIComponent(db)}` : ""}`}>{nm}</Link>;
              })()
            }</li>
            <li><strong>Room:</strong> {booking.room || booking.roomno || "-"}</li>
            <li><strong>Check-in:</strong> {booking.checkin || booking.arrive || "-"}</li>
            <li><strong>Check-out:</strong> {booking.checkout || booking.depart || "-"}</li>
            <li><strong>Nights:</strong> {typeof booking.nights === 'number' ? booking.nights : '-'}</li>
            <li><strong>Status:</strong> {booking.statusNorm || booking.status || "-"}</li>
            <li><strong>Rate code:</strong> {booking.rate_code || "-"}</li>
            <li><strong>Room type:</strong> {booking.roomtype || "-"}</li>
            <li><strong>Building:</strong> {booking.rbuilding || "-"}</li>
            <li><strong>Floor:</strong> {booking.room_floorid || booking.floorid || "-"}</li>
          </ul>

          <h3>Financials</h3>
          <ul>
            <li><strong>Folio 1 total:</strong> {folioTotals?.[1]?.toLocaleString?.() ?? (folioTotals?.[1] ?? 0)}</li>
            <li><strong>Folio 2 total:</strong> {folioTotals?.[2]?.toLocaleString?.() ?? (folioTotals?.[2] ?? 0)}</li>
            <li><strong>Folio 3 total:</strong> {folioTotals?.[3]?.toLocaleString?.() ?? (folioTotals?.[3] ?? 0)}</li>
            <li><strong>Folio 4 total:</strong> {folioTotals?.[4]?.toLocaleString?.() ?? (folioTotals?.[4] ?? 0)}</li>
            <li><strong>Balance (all folios):</strong> {folioTotals?.balance?.toLocaleString?.() ?? (folioTotals?.balance ?? 0)}</li>
          </ul>

          <BookingEditorClient
            id={id}
            db={db}
            initial={{ status: booking.statusNorm || '', room: booking.room || booking.roomno || '' }}
          />

          <div style={{ marginTop: 12 }}>
            <h3>Folio Transactions</h3>
            <FolioTransactionsClient id={id} db={db} />
          </div>
        </div>
        <div>
          <h3>Raw</h3>
          <pre style={{ background: "#f7f7f7", padding: 8, maxHeight: 400, overflow: "auto" }}>
            {JSON.stringify(booking, null, 2)}
          </pre>
        </div>
      </div>
    </section>
  );
}
