import { getPool, getCustomerTable } from "../../../lib/db";

function ok(json: any, init: number = 200) {
  return new Response(JSON.stringify(json), {
    status: init,
    headers: { "content-type": "application/json" },
  });
}

function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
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

    const where: string[] = [
      "h.arrive < DATE_ADD(STR_TO_DATE(?, '%Y-%m-%d'), INTERVAL 1 DAY)",
      "h.depart > STR_TO_DATE(?, '%Y-%m-%d')",
    ];
    const params: any[] = [end, start];

    const join: string[] = [];
    if (roomtype || floorid || building) {
      join.push("JOIN config_room r ON r.roomno = h.roomno");
      if (roomtype) { where.push("r.roomtype = ?"); params.push(roomtype); }
      if (floorid) { where.push("r.floorid = ?"); params.push(floorid); }
      if (building) { where.push("r.rbuilding = ?"); params.push(building); }
    }

    // Ensure table exists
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

    const [rows] = await pool.query(
      `SELECT 
         h.id,
         h.roomno,
         DATE_FORMAT(h.arrive, '%Y-%m-%d') AS arrive,
         DATE_FORMAT(h.depart, '%Y-%m-%d') AS depart,
         h.note
       FROM kfo_holds h
       ${join.join(" ")}
       WHERE ${where.join(" AND ")}
       ORDER BY h.roomno, h.arrive`,
      params
    );
    return ok({ ok: true, items: rows });
  } catch (err: any) {
    console.error("/api/holds GET error:", err);
    return bad(err?.message || String(err), 500);
  }
}

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const body = await request.json().catch(() => ({}));
    const roomno = (body?.roomno ?? body?.room ?? "").toString().trim();
    const arrive = (body?.arrive ?? body?.checkin ?? "").toString().trim();
    const depart = (body?.depart ?? body?.checkout ?? "").toString().trim();
    const note = (body?.note ?? "").toString();
    if (!roomno || !arrive || !depart) return bad("Missing roomno/arrive/depart");

    // Basic validation
    const ad = new Date(arrive);
    const dd = new Date(depart);
    if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) return bad("Invalid date range");

    const pool = getPool(db);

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

    // Overlap validation: existing holds in same room
    const [hConf] = await pool.query(
      `SELECT id FROM kfo_holds
       WHERE roomno = ?
         AND arrive < STR_TO_DATE(?, '%Y-%m-%d')
         AND depart > STR_TO_DATE(?, '%Y-%m-%d')
       LIMIT 1`,
      [roomno, depart, arrive]
    );
    if ((hConf as any[]).length) {
      return ok({ ok: false, error: "Overlap with existing hold" }, 409);
    }

    const cust = getCustomerTable(db);

    // Overlap validation: existing active bookings in same room (exclude canceled)
    const [bConf] = await pool.query(
      `SELECT recid FROM ${cust}
       WHERE IFNULL(roomno,'') = ?
         AND arrive < STR_TO_DATE(?, '%Y-%m-%d')
         AND depart > STR_TO_DATE(?, '%Y-%m-%d')
         AND NOT (
           LOWER(IFNULL(status,'')) IN ('c','9')
           OR LOWER(IFNULL(status,'')) LIKE 'cancel%'
           OR LOWER(IFNULL(status,'')) = 'cxl'
         )
       LIMIT 1`,
      [roomno, depart, arrive]
    );
    if ((bConf as any[]).length) {
      return ok({ ok: false, error: "Overlap with existing booking" }, 409);
    }

    // Insert
    const [res]: any = await pool.query(
      `INSERT INTO kfo_holds (roomno, arrive, depart, note)
       VALUES (?, STR_TO_DATE(?, '%Y-%m-%d'), STR_TO_DATE(?, '%Y-%m-%d'), ?)`,
      [roomno, arrive, depart, note || null]
    );
    return ok({ ok: true, id: Number(res.insertId) || 0 });
  } catch (err: any) {
    console.error("/api/holds POST error:", err);
    return bad(err?.message || String(err), 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const id = Number(searchParams.get("id") || 0);
    if (!id) return bad("Missing ?id");
    const pool = getPool(db);
    const [res]: any = await pool.query(`DELETE FROM kfo_holds WHERE id = ?`, [id]);
    if (res.affectedRows === 0) return bad("Not found", 404);
    return ok({ ok: true });
  } catch (err: any) {
    console.error("/api/holds DELETE error:", err);
    return bad(err?.message || String(err), 500);
  }
}
