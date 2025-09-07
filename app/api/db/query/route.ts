import { getPool } from "../../../../lib/db";

function toInt(v: any, def = 1) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : def;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const table = (searchParams.get("table") || "").trim();
    const page = Math.max(1, toInt(searchParams.get("page"), 1));
    const limit = Math.min(100, Math.max(1, toInt(searchParams.get("limit"), 20)));
    const order = (searchParams.get("order") || "").trim();
    const dirRaw = (searchParams.get("dir") || "asc").toLowerCase();
    const dir = dirRaw === "desc" ? "DESC" : "ASC";
    const col = (searchParams.get("col") || "").trim();
    const like = (searchParams.get("like") || "").trim();

    if (!table) {
      return new Response(JSON.stringify({ ok: false, error: "Missing ?table=" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    const pool = getPool(db);

    // Validate table and get columns
    const [descRows]: any = await pool.query(`DESCRIBE \`${table}\``);
    const columns: string[] = descRows.map((r: any) => r.Field);
    if (!columns.length) {
      return new Response(JSON.stringify({ ok: false, error: "Table not found or empty" }), { status: 404 });
    }

    const orderCol = order && columns.includes(order) ? order : columns[0];
    const filterCol = col && columns.includes(col) ? col : "";

    const whereParts: string[] = [];
    const whereArgs: any[] = [];
    if (like && filterCol) {
      whereParts.push(`CAST(\`${filterCol}\` AS CHAR) LIKE ?`);
      whereArgs.push(`%${like}%`);
    }
    const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";

    const offset = (page - 1) * limit;

    const [countRows]: any = await pool.query(
      `SELECT COUNT(*) AS cnt FROM \`${table}\` ${where}`,
      whereArgs
    );
    const total = Number(countRows?.[0]?.cnt || 0);

    const [rows] = await pool.query(
      `SELECT * FROM \`${table}\` ${where} ORDER BY \`${orderCol}\` ${dir} LIMIT ? OFFSET ?`,
      [...whereArgs, limit, offset]
    );

    return Response.json({ ok: true, table, page, limit, total, order: orderCol, dir, col: filterCol, like, rows });
  } catch (err: any) {
    console.error("/api/db/query error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
