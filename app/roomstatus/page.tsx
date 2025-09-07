import RoomStatusClient from "../../components/RoomStatusClient";

export const dynamic = "force-dynamic";

export default function RoomStatusPage() {
  return (
    <section
      className="full-bleed page-1080 tight-80 with-left-gap"
      style={{ ["--left-gap" as any]: "20px" }}
    >
      <h1>Room Status (HU/OO/OI)</h1>
      <RoomStatusClient />
    </section>
  );
}
