import { getPool, getCustomerTable } from "../../../lib/db";

function bad(msg: string, code = 400) {
  return new Response(JSON.stringify({ ok: false, error: msg }), {
    status: code,
    headers: { "content-type": "application/json" },
  });
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const start = (searchParams.get("start") || "").trim();
    const end = (searchParams.get("end") || "").trim();
    const roomtype = (searchParams.get("roomtype") || "").trim();
    const floorid = (searchParams.get("floorid") || "").trim();
    const building = (searchParams.get("building") || "").trim();
    if (!start || !end) return bad("Missing ?start and/or ?end");

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    // Ensure holds table exists for subqueries
    await pool.query(`CREATE TABLE IF NOT EXISTS kfo_holds (
      id INT AUTO_INCREMENT PRIMARY KEY,
      roomno VARCHAR(32) NOT NULL,
      arrive DATE NOT NULL,
      depart DATE NOT NULL,
      note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_room_dates (roomno, arrive, depart),
      INDEX idx_arrive (arrive),
      INDEX idx_depart (depart)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    const where: string[] = [];
    const params: any[] = [];
    if (roomtype) { where.push("r.roomtype = ?"); params.push(roomtype); }
    if (floorid) { where.push("r.floorid = ?"); params.push(floorid); }
    if (building) { where.push("r.rbuilding = ?"); params.push(building); }

    // Rooms that have NO overlapping active bookings and NO overlapping holds
    const sql = `
      SELECT r.roomno, r.roomtype, r.floorid, r.rbuilding
      FROM config_room r
      WHERE ${where.length ? where.join(" AND ") + " AND " : ""}
        NOT EXISTS (
          SELECT 1 FROM ${cust} c
          WHERE IFNULL(c.roomno,'') = r.roomno
            AND c.arrive < STR_TO_DATE(?, '%Y-%m-%d')
            AND c.depart > STR_TO_DATE(?, '%Y-%m-%d')
            AND NOT (
              LOWER(IFNULL(c.status,'')) IN ('c','9')
              OR LOWER(IFNULL(c.status,'')) LIKE 'cancel%'
              OR LOWER(IFNULL(c.status,'')) = 'cxl'
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM kfo_holds h
          WHERE h.roomno = r.roomno
            AND h.arrive < STR_TO_DATE(?, '%Y-%m-%d')
            AND h.depart > STR_TO_DATE(?, '%Y-%m-%d')
        )
      ORDER BY r.roomno
    `;

    const [rows] = await pool.query(sql, [...params, end, start, end, start]);
    return new Response(JSON.stringify({ ok: true, start, end, items: rows }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  } catch (err: any) {
    console.error("/api/availability error:", err);
    return bad(err?.message || String(err), 500);
  }
}
