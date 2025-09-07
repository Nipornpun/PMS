import BookingsClient from "../../components/BookingsClient";

export const dynamic = "force-dynamic";

export default function BookingsPage() {
  return (
    <section
      className="full-bleed page-1080 tight-80 with-left-gap"
      style={{ ["--left-gap" as any]: "20px" }}
    >
      <h1>Bookings</h1>
      <BookingsClient />
    </section>
  );
}
