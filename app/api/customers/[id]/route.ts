import { getPool, getCustomerTable } from "../../../../lib/db";

function mapStatus(v: any): "pending" | "confirmed" | "checked_in" | "checked_out" | "canceled" {
  const s = String(v ?? "").toLowerCase();
  if (["in", "i", "1"].includes(s) || (s.includes("check") && s.includes("in"))) return "checked_in";
  if (["out", "o", "2"].includes(s) || (s.includes("check") && s.includes("out"))) return "checked_out";
  if (["c", "9", "cxl"].includes(s) || s.startsWith("cancel")) return "canceled";
  if (s.startsWith("confirm") || ["cf", "conf", "f"].includes(s)) return "confirmed";
  return "pending";
}

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const id = params.id;

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    const statusCase = `CASE 
      WHEN LOWER(IFNULL(c.status,'')) IN ('in','i','1') OR LOWER(IFNULL(c.status,'')) LIKE 'check%in%' THEN 'checked_in'
      WHEN LOWER(IFNULL(c.status,'')) IN ('out','o','2') OR LOWER(IFNULL(c.status,'')) LIKE 'check%out%' THEN 'checked_out'
      WHEN LOWER(IFNULL(c.status,'')) IN ('c','9') OR LOWER(IFNULL(c.status,'')) LIKE 'cancel%' OR LOWER(IFNULL(c.status,'')) = 'cxl' THEN 'canceled'
      WHEN LOWER(IFNULL(c.status,'')) LIKE 'confirm%' OR LOWER(IFNULL(c.status,'')) IN ('cf','conf','f') THEN 'confirmed'
      ELSE 'pending'
    END`;

    // Load a sample row by recid
    const [rows] = await pool.query(
      `SELECT 
         CAST(c.recid AS UNSIGNED) AS id,
         TRIM(CONCAT(IFNULL(c.firstname,''), ' ', IFNULL(c.lastname,''))) AS name,
         c.*
       FROM ${cust} c WHERE c.recid = ? LIMIT 1`,
      [id]
    );
    if ((rows as any[]).length === 0) return Response.json({ ok: false, error: "Not found" }, { status: 404 });
    const customer = (rows as any[])[0];
    const name = (customer?.name || "").trim();

    // Fetch recent stays by same full name
    const [staysRows] = await pool.query(
      `SELECT 
         CAST(c.recid AS UNSIGNED) AS id,
         IFNULL(c.roomno,'') AS room,
         DATE_FORMAT(c.arrive, '%Y-%m-%d') AS checkin,
         DATE_FORMAT(c.depart, '%Y-%m-%d') AS checkout,
         (${statusCase}) AS statusNorm
       FROM ${cust} c
       WHERE TRIM(CONCAT(IFNULL(c.firstname,''), ' ', IFNULL(c.lastname,''))) = ?
       ORDER BY c.arrive DESC
       LIMIT 100`,
      [name]
    );

    const stays = (staysRows as any[]).map((r) => ({
      id: Number(r.id) || 0,
      room: r.room || "",
      checkin: r.checkin || "",
      checkout: r.checkout || "",
      status: mapStatus(r.statusNorm),
    }));

    return Response.json({ ok: true, customer, name, stays });
  } catch (err: any) {
    console.error("/api/customers/[id] GET error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
