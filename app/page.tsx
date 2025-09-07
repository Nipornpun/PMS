import DashboardClient from "../components/DashboardClient";
export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <section className="full-bleed page-1080 tight-80 with-left-gap">
      <h1>KFO Dashboard</h1>
      <p>ภาพรวมสถานะห้องพักและความเคลื่อนไหวประจำวัน</p>
      <DashboardClient />
    </section>
  );
}
