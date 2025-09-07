"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export default function Nav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const db = searchParams.get("db") || "hhakfo";

  function setDb(nextDb: string) {
    const sp = new URLSearchParams(searchParams.toString());
    if (nextDb) sp.set("db", nextDb); else sp.delete("db");
    router.replace(`${pathname}?${sp.toString()}`);
  }

  function linkHref(path: string) {
    const sp = new URLSearchParams();
    if (db) sp.set("db", db);
    const qs = sp.toString();
    return `${path}${qs ? `?${qs}` : ""}`;
  }

  return (
    <nav className="nav">
      <div className="container" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <strong>KFO</strong>
        <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span>DB:</span>
          <select value={db} onChange={(e) => setDb(e.target.value)}>
            <option value="hhakfo">hhakfo</option>
            <option value="hhakfo_back">hhakfo_back</option>
          </select>
        </label>
        <ul>
          <li><Link href={linkHref("/")}>Dashboard</Link></li>
          <li><Link href={linkHref("/bookings")}>Bookings</Link></li>
          <li><Link href={linkHref("/customers")}>Customers</Link></li>
          <li><Link href={linkHref("/arrivals")}>Arrivals</Link></li>
          <li><Link href={linkHref("/departures")}>Departures</Link></li>
          <li><Link href={linkHref("/inhouse")}>In-House</Link></li>
          <li><Link href={linkHref("/noshow")}>No-Show</Link></li>
          <li><Link href={linkHref("/holds")}>Holds</Link></li>
          <li><Link href={linkHref("/roomchart")}>Roomchart</Link></li>
          <li><Link href={linkHref("/rooms")}>Rooms</Link></li>
          <li><Link href={linkHref("/roomstatus")}>Room Status</Link></li>
          <li><Link href={linkHref("/availability")}>Availability</Link></li>
          <li><Link href={linkHref("/forecast")}>Forecast</Link></li>
          <li><Link href={linkHref("/folio")}>Folio</Link></li>
          <li><Link href={linkHref("/cashierbill")}>Cashier Bill</Link></li>
          <li><Link href={linkHref("/current-status")}>Current Status</Link></li>
          <li><Link href={linkHref("/housekeeping")}>Housekeeping</Link></li>
          <li><Link href={linkHref("/board")}>Board</Link></li>
          <li><Link href={linkHref("/db")}>DB</Link></li>
          <li><a href="/api/health" target="_blank" rel="noreferrer">API Health</a></li>
        </ul>
      </div>
    </nav>
  );
}

