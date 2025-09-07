import { getPool } from "../../../../lib/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const table = (searchParams.get("table") || "").trim();
    if (!table) {
      return new Response(JSON.stringify({ ok: false, error: "Missing ?table=" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }
    const pool = getPool(db);

    // Check existence to avoid throwing when table is missing
    const [existsRows]: any = await pool.query("SHOW TABLES LIKE ?", [table]);
    const exists = (existsRows as any[])?.length > 0;
    if (!exists) {
      return new Response(JSON.stringify({ ok: false, table, tableExists: false, error: `Table '${table}' not found` }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    }

    const [rows] = await pool.query(`DESCRIBE \`${table}\``);
    return Response.json({ ok: true, table, tableExists: true, columns: rows });
  } catch (err: any) {
    console.error("/api/db/describe error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
