import { getPool, getCustomerTable } from "../../../../lib/db";

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const id = params.id;
    const pool = getPool(db);
    const cust = getCustomerTable(db);

    // Normalize booking status similar to list and roomchart APIs
    const statusCase = `CASE 
      WHEN LOWER(IFNULL(c.status,'')) IN ('in','i','1') OR LOWER(IFNULL(c.status,'')) LIKE 'check%in%' THEN 'checked_in'
      WHEN LOWER(IFNULL(c.status,'')) IN ('out','o','2') OR LOWER(IFNULL(c.status,'')) LIKE 'check%out%' THEN 'checked_out'
      WHEN LOWER(IFNULL(c.status,'')) IN ('c','9') OR LOWER(IFNULL(c.status,'')) LIKE 'cancel%' OR LOWER(IFNULL(c.status,'')) = 'cxl' THEN 'canceled'
      WHEN LOWER(IFNULL(c.status,'')) LIKE 'confirm%' OR LOWER(IFNULL(c.status,'')) IN ('cf','conf','f') THEN 'confirmed'
      ELSE 'pending'
    END`;

    const sql = `
      SELECT 
        CAST(c.recid AS UNSIGNED) AS id,
        TRIM(CONCAT(IFNULL(c.firstname,''), ' ', IFNULL(c.lastname,''))) AS guestName,
        IFNULL(c.roomno,'') AS room,
        DATE_FORMAT(c.arrive, '%Y-%m-%d') AS checkin,
        DATE_FORMAT(c.depart, '%Y-%m-%d') AS checkout,
        DATEDIFF(c.depart, c.arrive) AS nights,
        (${statusCase}) AS statusNorm,
        r.rbuilding AS rbuilding,
        r.floorid AS room_floorid,
        c.*
      FROM ${cust} c
      LEFT JOIN config_room r ON r.roomno = c.roomno
      WHERE c.recid = ?
      LIMIT 1
    `;

    const [rows] = await pool.query(sql, [id]);
    if ((rows as any[]).length === 0) return Response.json({ ok: false, error: "Not found" }, { status: 404 });
    const booking = (rows as any[])[0];

    // Folio totals by folio number for this guest row id
    const [totalsRows] = await pool.query(
      `SELECT FOLIONO AS folio, COALESCE(SUM(AMOUNT),0) AS total
       FROM foliotrandet
       WHERE GSTROWIDS = ?
       GROUP BY FOLIONO`,
      [id]
    );

    const folioTotals: { [k: number]: number } = { 1: 0, 2: 0, 3: 0, 4: 0 };
    let balance = 0;
    (totalsRows as any[]).forEach((row) => {
      const f = Number(row.folio);
      const t = Number(row.total) || 0;
      if (f >= 1 && f <= 4) folioTotals[f] = t;
      balance += t;
    });

    return Response.json({ ok: true, booking, folioTotals: { ...folioTotals, balance } });
  } catch (err: any) {
    console.error("/api/bookings/[id] error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}


export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const id = params.id;
    const body = await request.json().catch(() => ({}));
    const status = (body?.status ?? "").toString().trim().toLowerCase();
    const room = (body?.room ?? body?.roomno ?? "").toString().trim();
    const arrive = (body?.arrive ?? "").toString().trim();
    const depart = (body?.depart ?? "").toString().trim();

    if (!status && !room && !arrive && !depart) {
      return new Response(JSON.stringify({ ok: false, error: "No fields to update" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    const allowedStatus = ["pending", "confirmed", "checked_in", "checked_out", "canceled"] as const;
    if (status && !allowedStatus.includes(status as any)) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid status" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    // Map normalized status back to compact legacy values to fit column
    let statusToStore: string | undefined;
    if (status) {
      switch (status) {
        case "checked_in": statusToStore = "I"; break;
        case "checked_out": statusToStore = "O"; break;
        case "canceled": statusToStore = "C"; break;
        case "confirmed": statusToStore = "F"; break;
        default: statusToStore = "P";
      }
    }

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    // Load current booking for validation context
    const [curRows] = await pool.query(
      `SELECT IFNULL(roomno,'') AS roomno,
              DATE_FORMAT(arrive, '%Y-%m-%d') AS arrive,
              DATE_FORMAT(depart, '%Y-%m-%d') AS depart
       FROM ${cust} WHERE recid = ? LIMIT 1`,
      [id]
    );
    if ((curRows as any[]).length === 0) {
      return new Response(JSON.stringify({ ok: false, error: "Not found" }), { status: 404 });
    }
    const cur = (curRows as any[])[0] as { roomno: string; arrive: string; depart: string };

    const targetRoom = room || cur.roomno;
    const newArrive = arrive || cur.arrive;
    const newDepart = depart || cur.depart;

    // If dates or room are changing, validate range and overlaps
    if (arrive || depart || (room && room !== cur.roomno)) {
      const ad = new Date(newArrive);
      const dd = new Date(newDepart);
      if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) {
        return new Response(JSON.stringify({ ok: false, error: "Invalid date range" }), {
          status: 400,
          headers: { "content-type": "application/json" },
        });
      }

      // Ensure holds table exists for overlap checks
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

      // overlap with other active bookings in target room (exclude self and canceled)
      const [bConf] = await pool.query(
        `SELECT recid FROM ${cust}
         WHERE IFNULL(roomno,'') = ? AND recid <> ?
           AND arrive < STR_TO_DATE(?, '%Y-%m-%d')
           AND depart > STR_TO_DATE(?, '%Y-%m-%d')
           AND NOT (
             LOWER(IFNULL(status,'')) IN ('c','9')
             OR LOWER(IFNULL(status,'')) LIKE 'cancel%'
             OR LOWER(IFNULL(status,'')) = 'cxl'
           )
         LIMIT 1`,
        [targetRoom, id, newDepart, newArrive]
      );
      if ((bConf as any[]).length) {
        return new Response(JSON.stringify({ ok: false, error: "Overlap with existing booking" }), {
          status: 409,
          headers: { "content-type": "application/json" },
        });
      }

      // overlap with holds in target room
      const [hConf] = await pool.query(
        `SELECT id FROM kfo_holds
         WHERE roomno = ?
           AND arrive < STR_TO_DATE(?, '%Y-%m-%d')
           AND depart > STR_TO_DATE(?, '%Y-%m-%d')
         LIMIT 1`,
        [targetRoom, newDepart, newArrive]
      );
      if ((hConf as any[]).length) {
        return new Response(JSON.stringify({ ok: false, error: "Overlap with existing hold" }), {
          status: 409,
          headers: { "content-type": "application/json" },
        });
      }
    }

    // Build update set
    const sets: string[] = [];
    const args: any[] = [];
    if (statusToStore !== undefined) { sets.push("status = ?"); args.push(statusToStore); }
    if (room) { sets.push("roomno = ?"); args.push(room); }
    if (arrive || depart) {
      sets.push("arrive = STR_TO_DATE(?, '%Y-%m-%d')"); args.push(newArrive);
      sets.push("depart = STR_TO_DATE(?, '%Y-%m-%d')"); args.push(newDepart);
    }
    if (sets.length === 0) {
      return new Response(JSON.stringify({ ok: false, error: "No valid fields" }), { status: 400 });
    }

    const sql = `UPDATE ${cust} SET ${sets.join(", ")} WHERE recid = ?`;
    args.push(id);
    const [res]: any = await pool.query(sql, args);
    if (res.affectedRows === 0) {
      return new Response(JSON.stringify({ ok: false, error: "Not found" }), { status: 404 });
    }

    return Response.json({ ok: true });
  } catch (err: any) {
    console.error("/api/bookings/[id] PATCH error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}

