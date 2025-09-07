import { getPool } from "../../../../../lib/db";

function toInt(v: any, def = 1) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.floor(n) : def;
}

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const folio = toInt(searchParams.get("folio"), 0); // 0=all, 1..4 specific
    const page = Math.max(1, toInt(searchParams.get("page"), 1));
    const limit = Math.min(100, Math.max(1, toInt(searchParams.get("limit"), 20)));
    const orderReq = (searchParams.get("order") || "").trim();
    const dirRaw = (searchParams.get("dir") || "desc").toLowerCase();
    const dir = dirRaw === "asc" ? "ASC" : "DESC";
    const colReq = (searchParams.get("col") || "").trim();
    const like = (searchParams.get("like") || "").trim();

    const id = params.id;
    const pool = getPool(db);

    // Guard: foliotrandet may not exist in some DBs (e.g., backups)
    const [tableCheck]: any = await pool.query("SHOW TABLES LIKE 'foliotrandet'");
    if (!(tableCheck as any[])?.length) {
      return Response.json({
        ok: true,
        tableExists: false,
        folio,
        page,
        limit,
        total: 0,
        totalAmount: 0,
        pageAmount: 0,
        order: null,
        dir,
        columns: [],
        like,
        col: "",
        rows: [],
      });
    }

    // Introspect columns and decide defaults safely
    const [descRows]: any = await pool.query("DESCRIBE `foliotrandet`");
    const columns: string[] = descRows.map((r: any) => r.Field);
    if (!columns.length) return Response.json({ ok: false, error: "Table not found" }, { status: 404 });

    function findCol(preferred: string[]): string {
      const lowerSet = new Map(columns.map((c) => [c.toLowerCase(), c] as const));
      for (const p of preferred) {
        const hit = lowerSet.get(p.toLowerCase());
        if (hit) return hit;
      }
      return columns[0];
    }

    const orderCol = orderReq && columns.includes(orderReq)
      ? orderReq
      : findCol(["trandate", "trdate", "recid", "id", "docno"]);

    const filterCol = colReq && columns.includes(colReq) ? colReq : "";

    const whereParts: string[] = ["GSTROWIDS = ?"]; // column names are case-insensitive in MySQL
    const whereArgs: any[] = [id];
    if (folio && folio >= 1 && folio <= 4) {
      whereParts.push("FOLIONO = ?");
      whereArgs.push(folio);
    }
    if (like && filterCol) {
      whereParts.push(`CAST(\`${filterCol}\` AS CHAR) LIKE ?`);
      whereArgs.push(`%${like}%`);
    }
    const where = `WHERE ${whereParts.join(" AND ")}`;

    const offset = (page - 1) * limit;

    // count + total amount across all matching rows
    const [aggRows]: any = await pool.query(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(AMOUNT),0) AS sumAmount FROM \`foliotrandet\` ${where}`,
      whereArgs
    );
    const total = Number(aggRows?.[0]?.cnt || 0);
    const totalAmount = Number(aggRows?.[0]?.sumAmount || 0);

    const [rows]: any = await pool.query(
      `SELECT * FROM \`foliotrandet\` ${where} ORDER BY \`${orderCol}\` ${dir} LIMIT ? OFFSET ?`,
      [...whereArgs, limit, offset]
    );

    const pageAmount = (rows as any[]).reduce((s, r) => s + (Number(r?.AMOUNT ?? r?.amount) || 0), 0);

    return Response.json({ ok: true, folio, page, limit, total, totalAmount, pageAmount, order: orderCol, dir, columns, like, col: filterCol, rows });
  } catch (err: any) {
    console.error("/api/bookings/[id]/folio error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
