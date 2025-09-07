import { getPool, getCustomerTable } from "../../../lib/db";

function parseDate(s?: string | null): string | null {
  if (!s) return null;
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const start = searchParams.get("start") || ""; // YYYY-MM-DD
    const end = searchParams.get("end") || "";     // YYYY-MM-DD
    const roomtype = searchParams.get("roomtype") || "";
    const floorid = searchParams.get("floorid") || "";
    const building = searchParams.get("building") || ""; // maps to rbuilding
    if (!start || !end) {
      return new Response(JSON.stringify({ ok: false, error: "Missing ?start=YYYY-MM-DD&end=YYYY-MM-DD" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    const roomWhere: string[] = [];
    const roomParams: any[] = [];
    if (roomtype) { roomWhere.push("roomtype = ?"); roomParams.push(roomtype); }
    if (floorid) { roomWhere.push("floorid = ?"); roomParams.push(floorid); }
    if (building) { roomWhere.push("rbuilding = ?"); roomParams.push(building); }

    const [roomRows] = await pool.query(
      `SELECT roomno, roomtype, floorid, rbuilding FROM config_room
       ${roomWhere.length ? `WHERE ${roomWhere.join(" AND ")}` : ""}
       ORDER BY roomno`,
      roomParams
    );

    const whereJoin: string[] = [
      "IFNULL(c.roomno,'') <> ''",
      "c.arrive < DATE_ADD(?, INTERVAL 1 DAY)",
      "c.depart > ?",
    ];
    const joinParams: any[] = [end, start];
    if (roomtype) { whereJoin.push("r.roomtype = ?"); joinParams.push(roomtype); }
    if (floorid) { whereJoin.push("r.floorid = ?"); joinParams.push(floorid); }
    if (building) { whereJoin.push("r.rbuilding = ?"); joinParams.push(building); }

    const statusCase = `CASE 
      WHEN LOWER(IFNULL(c.status,'')) IN ('in','i','1') OR LOWER(IFNULL(c.status,'')) LIKE 'check%in%' THEN 'checked_in'
      WHEN LOWER(IFNULL(c.status,'')) IN ('out','o','2') OR LOWER(IFNULL(c.status,'')) LIKE 'check%out%' THEN 'checked_out'
      WHEN LOWER(IFNULL(c.status,'')) IN ('c','9') OR LOWER(IFNULL(c.status,'')) LIKE 'cancel%' OR LOWER(IFNULL(c.status,'')) = 'cxl' THEN 'canceled'
      WHEN LOWER(IFNULL(c.status,'')) LIKE 'confirm%' OR LOWER(IFNULL(c.status,'')) IN ('cf','conf','f') THEN 'confirmed'
      ELSE 'pending'
    END`;

    const [bkRows] = await pool.query(
      `SELECT 
        CAST(c.recid AS UNSIGNED) AS id,
        IFNULL(c.roomno,'') AS roomno,
        TRIM(CONCAT(IFNULL(c.firstname,''),' ',IFNULL(c.lastname,''))) AS guestName,
        DATE_FORMAT(c.arrive, '%Y-%m-%d') AS arrive,
        DATE_FORMAT(c.depart, '%Y-%m-%d') AS depart,
        (${statusCase}) AS status
       FROM ${cust} c
       JOIN config_room r ON r.roomno = c.roomno
       WHERE ${whereJoin.join(" AND ")}
      `,
      joinParams
    );

    return Response.json({ ok: true, start, end, rooms: roomRows, bookings: bkRows });
  } catch (err: any) {
    console.error("/api/roomchart error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
