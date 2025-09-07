import ForecastClient from "../../components/ForecastClient";

export const dynamic = "force-dynamic";

export default function ForecastPage() {
  return (
    <section
      className="full-bleed page-1080 tight-80 with-left-gap with-right-gap"
      style={{ ["--left-gap" as any]: "50px", ["--right-gap" as any]: "50px" }}
    >
      <h1>Forecast</h1>
      <ForecastClient />
    </section>
  );
}
