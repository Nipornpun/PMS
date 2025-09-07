import RoomsClient from "../../components/RoomsClient";

export const dynamic = "force-dynamic";

export default function RoomsPage() {
  return (
    <section
      className="full-bleed page-1080 tight-80 with-left-gap"
      style={{ ["--left-gap" as any]: "20px" }}
    >
      <h1>Rooms</h1>
      <RoomsClient />
    </section>
  );
}
