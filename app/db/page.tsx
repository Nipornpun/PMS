import DbBrowser from "../../components/DbBrowser";

export const dynamic = "force-dynamic";

export default function DbPage() {
  return (
    <section className="full-bleed page-1080 tight-80 with-left-gap">
      <h1>Database Explorer</h1>
      <p>ตรวจสอบการเชื่อมต่อ MySQL และรายชื่อตารางอย่างรวดเร็ว</p>
      <DbBrowser />
    </section>
  );
}
