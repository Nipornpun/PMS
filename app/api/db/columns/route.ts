import { getPool } from "../../../../lib/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const table = searchParams.get("table");
    const like = searchParams.get("like") || "%";
    if (!table) {
      return new Response(JSON.stringify({ ok: false, error: "Missing ?table=" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }
    const pool = getPool(db);
    const [rows] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME LIKE ? ORDER BY ORDINAL_POSITION`,
      [table, like]
    );
    return Response.json({ ok: true, table, like, columns: rows });
  } catch (err: any) {
    console.error("/api/db/columns error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
