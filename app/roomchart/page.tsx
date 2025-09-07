import RoomchartClient from "../../components/RoomchartClient";

export const dynamic = "force-dynamic";

export default function RoomchartPage() {
  return (
    <section
      className="full-bleed page-1080 tight-80 with-left-gap"
      style={{ ["--left-gap" as any]: "20px" }}
    >
      <h1>Roomchart</h1>
      <RoomchartClient />
    </section>
  );
}
