import { getPool, getCustomerTable } from "../../../lib/db";

function mapStatus(v: any): "pending" | "confirmed" | "checked_in" | "checked_out" | "canceled" {
  const s = String(v ?? "").toLowerCase();
  if (["in", "i", "1"].includes(s) || (s.includes("check") && s.includes("in"))) return "checked_in";
  if (["out", "o", "2"].includes(s) || (s.includes("check") && s.includes("out"))) return "checked_out";
  if (["c", "9", "cxl"].includes(s) || s.startsWith("cancel")) return "canceled";
  if (s.startsWith("confirm") || ["cf", "conf", "f"].includes(s)) return "confirmed";
  return "pending";
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const date = searchParams.get("date") || new Date().toISOString().slice(0, 10);
    const building = (searchParams.get("building") || "").trim();
    const floorid = (searchParams.get("floorid") || "").trim();

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    const statusCase = `CASE 
      WHEN LOWER(IFNULL(status,'')) IN ('in','i','1') OR LOWER(IFNULL(status,'')) LIKE 'check%in%' THEN 'checked_in'
      WHEN LOWER(IFNULL(status,'')) IN ('out','o','2') OR LOWER(IFNULL(status,'')) LIKE 'check%out%' THEN 'checked_out'
      WHEN LOWER(IFNULL(status,'')) IN ('c','9') OR LOWER(IFNULL(status,'')) LIKE 'cancel%' OR LOWER(IFNULL(status,'')) = 'cxl' THEN 'canceled'
      WHEN LOWER(IFNULL(status,'')) LIKE 'confirm%' OR LOWER(IFNULL(status,'')) IN ('cf','conf','f') THEN 'confirmed'
      ELSE 'pending'
    END`;

    const where: string[] = [
      `(${statusCase}) = 'checked_in'`,
      `DATE(STR_TO_DATE(?, '%Y-%m-%d')) >= DATE(arrive)`,
      `DATE(STR_TO_DATE(?, '%Y-%m-%d')) < DATE(depart)`,
    ];
    const params: any[] = [date, date];

    let join = "";
    if (building || floorid) {
      join = "LEFT JOIN config_room r ON r.roomno = c.roomno";
      if (building) { where.push("r.rbuilding = ?"); params.push(building); }
      if (floorid) { where.push("r.floorid = ?"); params.push(floorid); }
    }

    const [rows] = await pool.query(
      `SELECT 
         CAST(c.recid AS UNSIGNED) AS id,
         TRIM(CONCAT(IFNULL(c.firstname,''), ' ', IFNULL(c.lastname,''))) AS guestName,
         IFNULL(c.roomno,'') AS room,
         DATE_FORMAT(c.arrive, '%Y-%m-%d') AS checkin,
         DATE_FORMAT(c.depart, '%Y-%m-%d') AS checkout,
         (${statusCase}) AS statusNorm
       FROM ${cust} c
       ${join}
       WHERE ${where.join(" AND ")}
       ORDER BY IFNULL(c.roomno,''), c.arrive`,
      params
    );

    const items = (rows as any[]).map((r) => ({
      id: Number(r.id) || 0,
      guestName: r.guestName || "",
      room: r.room || "",
      checkin: r.checkin || "",
      checkout: r.checkout || "",
      status: mapStatus(r.statusNorm),
    }));

    return Response.json({ ok: true, date, items });
  } catch (err: any) {
    console.error("/api/inhouse error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
