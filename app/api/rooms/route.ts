import { getPool } from "../../../lib/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const roomtype = searchParams.get("roomtype") || "";
    const floorid = searchParams.get("floorid") || "";
    const building = searchParams.get("building") || ""; // rbuilding
    const q = searchParams.get("q") || ""; // search by roomno contains

    const pool = getPool(db);

    const where: string[] = [];
    const params: any[] = [];
    if (roomtype) { where.push("roomtype = ?"); params.push(roomtype); }
    if (floorid) { where.push("floorid = ?"); params.push(floorid); }
    if (building) { where.push("rbuilding = ?"); params.push(building); }
    if (q) { where.push("roomno LIKE ?"); params.push(`%${q}%`); }

    const [rows] = await pool.query(
      `SELECT roomno, roomtype, floorid, rbuilding
       FROM config_room
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY roomno`,
      params
    );

    return new Response(
      JSON.stringify({ ok: true, rows }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  } catch (err: any) {
    console.error("/api/rooms error:", err);
    return new Response(
      JSON.stringify({ ok: false, error: err?.message || String(err) }),
      { status: 500, headers: { "content-type": "application/json" } }
    );
  }
}
