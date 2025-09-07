import { getPool, getCustomerTable } from "../../../../lib/db";

function ok(json: any, init: number = 200) {
  return new Response(JSON.stringify(json), {
    status: init,
    headers: { "content-type": "application/json" },
  });
}

function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
}

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  try {
    const id = Number(ctx?.params?.id || 0);
    if (!id) return bad("Invalid id");
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const body = await request.json().catch(() => ({}));
    const noteProvided = Object.prototype.hasOwnProperty.call(body || {}, "note");
    const note = (body?.note ?? "").toString();
    const arrive = (body?.arrive ?? "").toString().trim();
    const depart = (body?.depart ?? "").toString().trim();

    const pool = getPool(db);
    const cust = getCustomerTable(db);
    // Ensure table exists (safety in case PATCH is called first)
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

    // Load current hold
    const [rows] = await pool.query(
      `SELECT roomno, DATE_FORMAT(arrive, '%Y-%m-%d') AS arrive, DATE_FORMAT(depart, '%Y-%m-%d') AS depart
       FROM kfo_holds WHERE id = ?`,
      [id]
    );
    const cur = (rows as any[])[0];
    if (!cur) return bad("Not found", 404);

    // Determine new dates (use existing if not provided)
    const newArrive = arrive || cur.arrive;
    const newDepart = depart || cur.depart;

    // Validate date range if any date is provided
    if (arrive || depart) {
      const ad = new Date(newArrive);
      const dd = new Date(newDepart);
      if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) return bad("Invalid date range");

      // Overlap with other holds in same room (exclude self)
      const [hConf] = await pool.query(
        `SELECT id FROM kfo_holds
         WHERE roomno = ? AND id <> ?
           AND arrive < STR_TO_DATE(?, '%Y-%m-%d')
           AND depart > STR_TO_DATE(?, '%Y-%m-%d')
         LIMIT 1`,
        [cur.roomno, id, newDepart, newArrive]
      );
      if ((hConf as any[]).length) {
        return ok({ ok: false, error: "Overlap with existing hold" }, 409);
      }

      // Overlap with existing active bookings in same room (exclude canceled)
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
        [cur.roomno, newDepart, newArrive]
      );
      if ((bConf as any[]).length) {
        return ok({ ok: false, error: "Overlap with existing booking" }, 409);
      }
    }

    // Build dynamic update
    const sets: string[] = [];
    const params: any[] = [];
    if (arrive || depart) {
      sets.push("arrive = STR_TO_DATE(?, '%Y-%m-%d')");
      params.push(newArrive);
      sets.push("depart = STR_TO_DATE(?, '%Y-%m-%d')");
      params.push(newDepart);
    }
    if (noteProvided) {
      sets.push("note = ?");
      params.push(note || null);
    }
    if (!sets.length) return bad("Nothing to update");

    params.push(id);
    const [res]: any = await pool.query(
      `UPDATE kfo_holds SET ${sets.join(", ")} WHERE id = ?`,
      params
    );
    if (res.affectedRows === 0) return bad("Not found", 404);
    return ok({ ok: true });
  } catch (err: any) {
    console.error("/api/holds/[id] PATCH error:", err);
    return bad(err?.message || String(err), 500);
  }
}
