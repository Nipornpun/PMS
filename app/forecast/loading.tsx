export default function Loading() {
  return (
    <section
      className="full-bleed page-1080 tight-80 with-left-gap with-right-gap"
      style={{ ["--left-gap" as any]: "50px", ["--right-gap" as any]: "50px" }}
    >
      <h2>Forecast</h2>
      <p>Loading...</p>
    </section>
  );
}
