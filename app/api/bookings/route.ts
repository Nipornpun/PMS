import type { Booking } from "../../../lib/types";
import { getPool, getCustomerTable } from "../../../lib/db";

function mapStatus(s: any): Booking["status"] {
  const v = String(s ?? "").trim().toLowerCase();
  if (["in", "checkin", "check_in", "checked_in", "1", "i"].includes(v)) return "checked_in";
  if (["out", "checkout", "check_out", "checked_out", "2", "o"].includes(v)) return "checked_out";
  if (["cancel", "cancelled", "canceled", "cxl", "9", "c"].includes(v)) return "canceled";
  if (["confirm", "confirmed", "cf"].includes(v)) return "confirmed";
  return "pending";
}

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const body = await request.json().catch(() => ({}));

    const roomno = (body?.roomno ?? body?.room ?? "").toString().trim();
    const arrive = (body?.arrive ?? body?.checkin ?? "").toString().trim();
    const depart = (body?.depart ?? body?.checkout ?? "").toString().trim();
    const guestName = (body?.guestName ?? body?.guest ?? "").toString().trim();
    const statusRaw = (body?.status ?? "confirm").toString().trim();
    if (!roomno || !arrive || !depart || !guestName) {
      return new Response(JSON.stringify({ ok: false, error: "Missing roomno/arrive/depart/guestName" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    const ad = new Date(arrive);
    const dd = new Date(depart);
    if (isNaN(ad.getTime()) || isNaN(dd.getTime()) || dd <= ad) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid date range" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    // Validate room exists
    const [roomRows] = await pool.query(
      "SELECT 1 FROM config_room WHERE roomno = ? LIMIT 1",
      [roomno]
    );
    if ((roomRows as any[]).length === 0) {
      return new Response(JSON.stringify({ ok: false, error: "Unknown room" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    // Conflict: existing active bookings in same room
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
      return new Response(JSON.stringify({ ok: false, error: "Overlap with existing booking" }), { status: 409, headers: { "content-type": "application/json" } });
    }

    // Conflict: existing holds in same room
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
    const [hConf] = await pool.query(
      `SELECT id FROM kfo_holds
       WHERE roomno = ?
         AND arrive < STR_TO_DATE(?, '%Y-%m-%d')
         AND depart > STR_TO_DATE(?, '%Y-%m-%d')
       LIMIT 1`,
      [roomno, depart, arrive]
    );
    if ((hConf as any[]).length) {
      return new Response(JSON.stringify({ ok: false, error: "Overlap with existing hold" }), { status: 409, headers: { "content-type": "application/json" } });
    }

    // Compute next recid as numeric + 1
    const [nextRows] = await pool.query(`SELECT COALESCE(MAX(CAST(recid AS UNSIGNED)), 0) + 1 AS nextId FROM ${cust}`);
    const nextId = Number((nextRows as any[])[0]?.nextId || 1);

    // Split guestName into firstname/lastname (last token as last name)
    const parts = guestName.split(/\s+/).filter(Boolean);
    const lastname = parts.length > 1 ? parts.pop()! : "";
    const firstname = parts.join(" ");

    // Map incoming status to compact legacy code to avoid column overflow
    const mapToStore = (s: string): string => {
      const v = s.toLowerCase();
      if (["in","checkin","check_in","checked_in","1","i"].includes(v)) return "I";
      if (["out","checkout","check_out","checked_out","2","o"].includes(v)) return "O";
      if (["cancel","cancelled","canceled","cxl","9","c"].includes(v) || v.startsWith("cancel")) return "C";
      if (["confirm","confirmed","conf","cf","f"].includes(v) || v.startsWith("confirm")) return "F";
      return "P"; // pending
    };
    const statusToStore = mapToStore(statusRaw);

    // Insert minimal row
    const [res]: any = await pool.query(
      `INSERT INTO ${cust} (recid, firstname, lastname, roomno, arrive, depart, status)
       VALUES (?, ?, ?, ?, STR_TO_DATE(?, '%Y-%m-%d'), STR_TO_DATE(?, '%Y-%m-%d'), ?)`,
      [String(nextId), firstname || guestName, lastname || null, roomno, arrive, depart, statusToStore]
    );

    return new Response(JSON.stringify({ ok: true, id: nextId }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  } catch (err: any) {
    console.error("/api/bookings POST error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    const db = searchParams.get("db") || undefined; // defaults to env MYSQL_DB
    const room = (searchParams.get("room") || "").trim();
    const status = (searchParams.get("status") || "").trim().toLowerCase();
    const start = (searchParams.get("start") || "").trim(); // YYYY-MM-DD
    const end = (searchParams.get("end") || "").trim();   // YYYY-MM-DD
    const limit = Math.max(1, Math.min(200, Number(searchParams.get("limit") || 20)));
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const sort = (searchParams.get("sort") || "checkin").toLowerCase();
    const dirRaw = (searchParams.get("dir") || "desc").toLowerCase();
    const dir = dirRaw === "asc" ? "ASC" : "DESC";
    const format = (searchParams.get("format") || "").toLowerCase(); // 'csv' to export

    const pool = getPool(db);
    const cust = getCustomerTable(db);
    const params: any[] = [];
    const conditions: string[] = [];
    if (q) {
      const like = `%${q}%`;
      conditions.push(
        "(firstname LIKE ? OR lastname LIKE ? OR CONCAT(TRIM(IFNULL(firstname,'')),' ',TRIM(IFNULL(lastname,''))) LIKE ? OR roomno LIKE ?)"
      );
      params.push(like, like, like, like);
    }
    if (room) {
      conditions.push("roomno LIKE ?");
      params.push(`%${room}%`);
    }
    if (start) {
      conditions.push("arrive >= STR_TO_DATE(?, '%Y-%m-%d')");
      params.push(start);
    }
    if (end) {
      conditions.push("depart <= STR_TO_DATE(?, '%Y-%m-%d')");
      params.push(end);
    }

    // SQL CASE to normalize status for filtering
    const statusCase = `CASE 
      WHEN LOWER(IFNULL(status,'')) IN ('in','i','1') OR LOWER(IFNULL(status,'')) LIKE 'check%in%' THEN 'checked_in'
      WHEN LOWER(IFNULL(status,'')) IN ('out','o','2') OR LOWER(IFNULL(status,'')) LIKE 'check%out%' THEN 'checked_out'
      WHEN LOWER(IFNULL(status,'')) IN ('c','9') OR LOWER(IFNULL(status,'')) LIKE 'cancel%' OR LOWER(IFNULL(status,'')) = 'cxl' THEN 'canceled'
      WHEN LOWER(IFNULL(status,'')) LIKE 'confirm%' OR LOWER(IFNULL(status,'')) IN ('cf','conf') THEN 'confirmed'
      ELSE 'pending'
    END`;
    if (status && ["pending","confirmed","checked_in","checked_out","canceled"].includes(status)) {
      conditions.push(`${statusCase} = ?`);
      params.push(status);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (page - 1) * limit;

    // Sanitize sort mapping
    let orderBy: string;
    switch (sort) {
      case "id":
        orderBy = `CAST(recid AS UNSIGNED) ${dir}`;
        break;
      case "guest":
      case "guestname":
        orderBy = `TRIM(CONCAT(IFNULL(firstname,''), ' ', IFNULL(lastname,''))) ${dir}`;
        break;
      case "room":
        orderBy = `IFNULL(roomno,'') ${dir}`;
        break;
      case "checkin":
        orderBy = `arrive ${dir}`;
        break;
      case "checkout":
        orderBy = `depart ${dir}`;
        break;
      case "status":
        orderBy = `${statusCase} ${dir}`;
        break;
      default:
        orderBy = `arrive ${dir}`;
    }

    const sql = `
      SELECT 
        CAST(recid AS UNSIGNED) AS id,
        TRIM(CONCAT(IFNULL(firstname,''), ' ', IFNULL(lastname,''))) AS guestName,
        IFNULL(roomno,'') AS room,
        DATE_FORMAT(arrive, '%Y-%m-%d') AS checkin,
        DATE_FORMAT(depart, '%Y-%m-%d') AS checkout,
        (${statusCase}) AS statusNorm
      FROM ${cust}
      ${where}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `;
    const countSql = `SELECT COUNT(*) AS cnt FROM ${cust} ${where}`;

    const [countRows] = await pool.query(countSql, params);
    const total = Number((countRows as any[])[0]?.cnt || 0);
    if (format === "csv") {
      // Export all rows for current filter (cap at 10000 to prevent abuse)
      const cap = Math.min(total, 10000);
      const [rows] = await pool.query(
        `SELECT 
           CAST(recid AS UNSIGNED) AS id,
           TRIM(CONCAT(IFNULL(firstname,''), ' ', IFNULL(lastname,''))) AS guestName,
           IFNULL(roomno,'') AS room,
           DATE_FORMAT(arrive, '%Y-%m-%d') AS checkin,
           DATE_FORMAT(depart, '%Y-%m-%d') AS checkout,
           (${statusCase}) AS statusNorm
         FROM ${cust}
         ${where}
         ORDER BY ${orderBy}
         LIMIT ?`,
        [...params, cap]
      );
      const data = (rows as any[]).map((r) => ({
        id: Number(r.id) || 0,
        guestName: r.guestName || "",
        room: r.room || "",
        checkin: r.checkin || "",
        checkout: r.checkout || "",
        status: mapStatus(r.statusNorm),
      })) as Booking[];
      const header = ["id","guestName","room","checkin","checkout","status"];
      const esc = (v: any) => {
        const s = String(v ?? "");
        if (s.includes('"') || s.includes(',') || s.includes('\n')) return '"' + s.replace(/"/g, '""') + '"';
        return s;
      };
      const csv = [header.join(","), ...data.map((r) => header.map((h) => esc((r as any)[h])).join(","))].join("\n");
      const ts = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
      return new Response(csv, {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="bookings_${ts}.csv"`,
        },
      });
    } else {
      const [rows] = await pool.query(sql, [...params, limit, offset]);
      const data = (rows as any[]).map((r) => ({
        id: Number(r.id) || 0,
        guestName: r.guestName || "",
        room: r.room || "",
        checkin: r.checkin || "",
        checkout: r.checkout || "",
        status: mapStatus(r.statusNorm),
      })) as Booking[];
      return Response.json({ items: data, total, page, limit });
    }
  } catch (err: any) {
    console.error("/api/bookings error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
