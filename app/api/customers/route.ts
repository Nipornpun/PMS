import { getPool, getCustomerTable } from "../../../lib/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const q = (searchParams.get("q") || "").trim();
    const limit = Math.max(1, Math.min(200, Number(searchParams.get("limit") || 50)));
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const offset = (page - 1) * limit;

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    const conds: string[] = [];
    const params: any[] = [];
    if (q) {
      const like = `%${q}%`;
      conds.push("(c.firstname LIKE ? OR c.lastname LIKE ? OR CONCAT(TRIM(IFNULL(c.firstname,'')),' ',TRIM(IFNULL(c.lastname,''))) LIKE ?)");
      params.push(like, like, like);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

    // Count distinct names
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM (
         SELECT TRIM(CONCAT(IFNULL(firstname,''),' ',IFNULL(lastname,''))) AS name
         FROM ${cust} c
         ${where}
         GROUP BY name
       ) t`,
      params
    );
    const total = Number((countRows as any[])[0]?.cnt || 0);

    const [rows] = await pool.query(
      `SELECT 
         TRIM(CONCAT(IFNULL(c.firstname,''),' ',IFNULL(c.lastname,''))) AS name,
         MIN(CAST(c.recid AS UNSIGNED)) AS sampleId,
         COUNT(*) AS stays,
         DATE_FORMAT(MAX(c.arrive), '%Y-%m-%d') AS lastCheckin,
         DATE_FORMAT(MAX(c.depart), '%Y-%m-%d') AS lastCheckout
       FROM ${cust} c
       ${where}
       GROUP BY name
       ORDER BY MAX(c.arrive) DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const items = (rows as any[]).map((r) => ({
      id: Number(r.sampleId) || 0,
      name: r.name || "",
      stays: Number(r.stays) || 0,
      lastCheckin: r.lastCheckin || "",
      lastCheckout: r.lastCheckout || "",
    }));

    return Response.json({ ok: true, items, total, page, limit });
  } catch (err: any) {
    console.error("/api/customers GET error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
