import { getPool, getCustomerTable } from "../../../../../lib/db";

function ok(json: any, init: number = 200) {
  return new Response(JSON.stringify(json), {
    status: init,
    headers: { "content-type": "application/json" },
  });
}

function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
}

export async function POST(request: Request, ctx: { params: { id: string } }) {
  const id = Number(ctx?.params?.id || 0);
  if (!id) return bad("Invalid id");
  let conn: any;
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const body = await request.json().catch(() => ({}));
    const guestName = (body?.guestName ?? body?.guest ?? "").toString().trim();
    const statusRaw = (body?.status ?? "confirm").toString().trim();
    if (!guestName) return bad("Missing guestName");

    const pool = getPool(db);
    const cust = getCustomerTable(db);
    // Ensure holds table exists in case this route is called first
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

    conn = await (pool as any).getConnection();
    await conn.beginTransaction();

    // Lock the hold row
    const [rows] = await conn.query(
      `SELECT roomno, DATE_FORMAT(arrive, '%Y-%m-%d') AS arrive, DATE_FORMAT(depart, '%Y-%m-%d') AS depart
       FROM kfo_holds WHERE id = ? FOR UPDATE`,
      [id]
    );
    const hold = (rows as any[])[0];
    if (!hold) {
      await conn.rollback();
      return bad("Hold not found", 404);
    }

    const roomno = hold.roomno as string;
    const arrive = hold.arrive as string; // YYYY-MM-DD
    const depart = hold.depart as string; // YYYY-MM-DD

    // Check overlap with existing active bookings in same room
    const [bConf] = await conn.query(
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
      await conn.rollback();
      return bad("Overlap with existing booking", 409);
    }

    // Check overlap with other holds in same room (excluding current)
    const [hConf] = await conn.query(
      `SELECT id FROM kfo_holds
       WHERE roomno = ? AND id <> ?
         AND arrive < STR_TO_DATE(?, '%Y-%m-%d')
         AND depart > STR_TO_DATE(?, '%Y-%m-%d')
       LIMIT 1`,
      [roomno, id, depart, arrive]
    );
    if ((hConf as any[]).length) {
      await conn.rollback();
      return bad("Overlap with another hold", 409);
    }

    // Compute next booking id
    const [nextRows] = await conn.query(`SELECT COALESCE(MAX(CAST(recid AS UNSIGNED)), 0) + 1 AS nextId FROM ${cust}`);
    const nextId = Number((nextRows as any[])[0]?.nextId || 1);

    // Split guest name
    const parts = guestName.split(/\s+/).filter(Boolean);
    const lastname = parts.length > 1 ? parts.pop()! : "";
    const firstname = parts.join(" ");

    // Normalize incoming status to compact legacy code to avoid column overflow
    const mapToStore = (s: string): string => {
      const v = s.toLowerCase();
      if (["in","checkin","check_in","checked_in","1","i"].includes(v)) return "I";
      if (["out","checkout","check_out","checked_out","2","o"].includes(v)) return "O";
      if (["cancel","cancelled","canceled","cxl","9","c"].includes(v) || v.startsWith("cancel")) return "C";
      if (["confirm","confirmed","conf","cf","f"].includes(v) || v.startsWith("confirm")) return "F";
      return "P"; // pending
    };

    const statusToStore = mapToStore(statusRaw);

    // Insert booking
    await conn.query(
      `INSERT INTO ${cust} (recid, firstname, lastname, roomno, arrive, depart, status)
       VALUES (?, ?, ?, ?, STR_TO_DATE(?, '%Y-%m-%d'), STR_TO_DATE(?, '%Y-%m-%d'), ?)`,
      [String(nextId), firstname || guestName, lastname || null, roomno, arrive, depart, statusToStore]
    );

    // Delete hold
    await conn.query(`DELETE FROM kfo_holds WHERE id = ?`, [id]);

    await conn.commit();
    return ok({ ok: true, id: nextId });
  } catch (err: any) {
    try { if (conn) await conn.rollback(); } catch {}
    console.error("/api/holds/[id]/convert POST error:", err);
    return bad(err?.message || String(err), 500);
  } finally {
    try { if (conn) await conn.release(); } catch {}
  }
}
