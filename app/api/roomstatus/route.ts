import { getPool } from "../../../lib/db";

function ok(json: any, init: number = 200) {
  return new Response(JSON.stringify(json), {
    status: init,
    headers: { "content-type": "application/json" },
  });
}

function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
}

function parseISODate(s?: string | null): string | null {
  if (!s) return null;
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

async function detectIdColumn(pool: any): Promise<string | null> {
  const [cols] = await pool.query("DESCRIBE roomstatusdetail");
  const names = new Set((cols as any[]).map((c) => String(c.Field).toLowerCase()));
  if (names.has("recid")) return "recid";
  if (names.has("id")) return "id";
  return null;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const startRaw = searchParams.get("start");
    const endRaw = searchParams.get("end");
    const start = parseISODate(startRaw) || "";
    const end = parseISODate(endRaw) || "";
    const roomtype = (searchParams.get("roomtype") || "").trim();
    const floorid = (searchParams.get("floorid") || "").trim();
    const building = (searchParams.get("building") || "").trim();

    if (!start || !end) return bad("Missing ?start and/or ?end");

    const pool = getPool(db);

    // Build filters and optional join to config_room for attribute filtering
    const where: string[] = [
      "rs.fromdate <= STR_TO_DATE(?, '%Y-%m-%d')",
      "rs.todate >= STR_TO_DATE(?, '%Y-%m-%d')",
    ];
    const params: any[] = [end, start];

    const joins: string[] = [];
    if (roomtype || floorid || building) {
      joins.push("JOIN config_room r ON r.roomno = rs.roomno");
      if (roomtype) { where.push("r.roomtype = ?"); params.push(roomtype); }
      if (floorid) { where.push("r.floorid = ?"); params.push(floorid); }
      if (building) { where.push("r.rbuilding = ?"); params.push(building); }
    }

    // Determine primary key column if present (recid/id)
    const idCol = await detectIdColumn(pool);

    const [rows] = await pool.query(
      `SELECT 
         rs.roomno,
         DATE_FORMAT(rs.fromdate, '%Y-%m-%d') AS fromdate,
         DATE_FORMAT(rs.todate, '%Y-%m-%d') AS todate,
         UPPER(TRIM(IFNULL(rs.status, ''))) AS code,
         IFNULL(rs.remark, '') AS remark
         ${idCol ? `, rs.${idCol} AS id` : ""}
       FROM roomstatusdetail rs
       ${joins.join(" ")}
       WHERE ${where.join(" AND ")}
       ORDER BY rs.roomno, rs.fromdate`
      , params
    );

    // Expand to daily granularity
    type Row = { roomno: string; fromdate: string; todate: string; code: string; remark: string; id?: number };
    const items: { roomno: string; day: string; code: string; remark?: string; id?: number; fromdate: string; todate: string }[] = [];

    function clampDay(d: string): string { return new Date(d).toISOString().slice(0, 10); }

    const sDate = new Date(start);
    const eDate = new Date(end);

    (rows as Row[]).forEach((r) => {
      if (!r.code) return; // skip empty
      const code = r.code as 'HU' | 'OO' | 'OI' | string;
      const from = new Date(r.fromdate);
      const to = new Date(r.todate);
      // iterate inclusive range [max(from,start), min(to,end)] day by day
      const begin = new Date(Math.max(from.getTime(), sDate.getTime()));
      const last = new Date(Math.min(to.getTime(), eDate.getTime()));
      for (let d = new Date(begin); d <= last; d.setDate(d.getDate() + 1)) {
        const day = d.toISOString().slice(0, 10);
        items.push({ roomno: r.roomno, day, code, remark: r.remark || undefined, id: r.id, fromdate: r.fromdate, todate: r.todate });
      }
    });

    return ok({ ok: true, items });
  } catch (err: any) {
    console.error("/api/roomstatus GET error:", err);
    return bad(err?.message || String(err), 500);
  }
}

type CreateBody = {
  roomno?: string;
  fromdate?: string; // YYYY-MM-DD
  todate?: string;   // YYYY-MM-DD
  code?: string;     // HU | OO | OI
  remark?: string;
};

// Housekeeping status update endpoint
type HousekeepingUpdateBody = {
  roomno?: string;
  status_date?: string;
  hk_status?: string;
  fo_status?: string;
  rm_status?: string;
  disturb_status?: string;
  inspected_status?: string;
  maid_id?: string;
  cleantime?: string;
  remark?: string;
};

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const pool = getPool(db);

    const body = (await request.json().catch(() => ({}))) as HousekeepingUpdateBody;
    const roomno = (body.roomno || "").trim();
    const statusDate = parseISODate(body.status_date || "") || new Date().toISOString().slice(0, 10);

    if (!roomno) return bad("roomno is required");

    // Check if config_room table exists and has housekeeping columns
    const [tables] = await pool.query("SHOW TABLES LIKE 'config_room'");
    if ((tables as any[]).length === 0) {
      return bad("config_room table not found");
    }

    const [cols] = await pool.query("DESCRIBE config_room");
    const fields = new Set((cols as any[]).map((c) => String(c.Field).toLowerCase()));

    // Build update query dynamically based on available fields
    const updates: string[] = [];
    const params: any[] = [];

    if (body.hk_status && fields.has('hk_status')) {
      updates.push('hk_status = ?');
      params.push(body.hk_status);
    }
    if (body.fo_status && fields.has('fo_status')) {
      updates.push('fo_status = ?');
      params.push(body.fo_status);
    }
    if (body.rm_status && fields.has('rm_status')) {
      updates.push('rm_status = ?');
      params.push(body.rm_status);
    }
    if (body.disturb_status && fields.has('disturb_status')) {
      updates.push('disturb_status = ?');
      params.push(body.disturb_status);
    }
    if (body.inspected_status && fields.has('inspected_status')) {
      updates.push('inspected_status = ?');
      params.push(body.inspected_status);
    }
    if (body.maid_id && fields.has('maid_id')) {
      updates.push('maid_id = ?');
      params.push(body.maid_id);
    }
    if (body.cleantime && fields.has('cleantime')) {
      updates.push('cleantime = ?');
      params.push(body.cleantime);
    }

    if (updates.length === 0) {
      return bad("No valid fields to update");
    }

    params.push(roomno);

    const [res]: any = await pool.execute(
      `UPDATE config_room SET ${updates.join(', ')} WHERE roomno = ?`,
      params
    );

    // Also try to update roomstatusdetail if it exists and we have status changes
    if (body.hk_status || body.fo_status || body.rm_status) {
      try {
        const [statusTables] = await pool.query("SHOW TABLES LIKE 'roomstatusdetail'");
        if ((statusTables as any[]).length > 0) {
          // Insert or update room status for today
          const statusCode = body.hk_status === 'out_of_order' ? 'OO' : 
                           body.hk_status === 'maintenance' ? 'HU' : 
                           body.rm_status === 'out_of_inventory' ? 'OI' : null;
          
          if (statusCode) {
            await pool.execute(
              `INSERT INTO roomstatusdetail (roomno, fromdate, todate, status, remark)
               VALUES (?, STR_TO_DATE(?, '%Y-%m-%d'), STR_TO_DATE(?, '%Y-%m-%d'), ?, ?)
               ON DUPLICATE KEY UPDATE status = VALUES(status), remark = VALUES(remark)`,
              [roomno, statusDate, statusDate, statusCode, body.remark || '']
            );
          }
        }
      } catch (statusErr) {
        console.warn("Could not update roomstatusdetail:", statusErr);
      }
    }

    return ok({ ok: true, affected: res?.affectedRows ?? 0 });
  } catch (err: any) {
    console.error("/api/roomstatus POST error:", err);
    return bad(err?.message || String(err), 500);
  }
}
