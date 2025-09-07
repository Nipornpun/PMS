import { getPool, getCustomerTable } from "../../../lib/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const date = searchParams.get("date") || new Date().toISOString().slice(0, 10);

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    const [[totalRoomsRow]]: any = await pool.query(
      `SELECT COUNT(*) AS cnt FROM config_room`
    );
    const totalRooms = Number(totalRoomsRow?.cnt || 0);

    const [[occupiedRow]]: any = await pool.query(
      `SELECT COUNT(DISTINCT roomno) AS cnt
       FROM ${cust}
       WHERE IFNULL(roomno,'') <> ''
         AND arrive <= STR_TO_DATE(?, '%Y-%m-%d')
         AND depart > STR_TO_DATE(?, '%Y-%m-%d')`,
      [date, date]
    );
    const occupied = Number(occupiedRow?.cnt || 0);

    const [[arrivalsRow]]: any = await pool.query(
      `SELECT COUNT(*) AS cnt FROM ${cust} WHERE DATE(arrive) = STR_TO_DATE(?, '%Y-%m-%d')`,
      [date]
    );
    const arrivals = Number(arrivalsRow?.cnt || 0);

    const [[departuresRow]]: any = await pool.query(
      `SELECT COUNT(*) AS cnt FROM ${cust} WHERE DATE(depart) = STR_TO_DATE(?, '%Y-%m-%d')`,
      [date]
    );
    const departures = Number(departuresRow?.cnt || 0);

    const available = Math.max(0, totalRooms - occupied);
    const occupancyRate = totalRooms > 0 ? occupied / totalRooms : 0;

    return Response.json({
      ok: true,
      date,
      totalRooms,
      occupied,
      available,
      arrivals,
      departures,
      occupancyRate,
    });
  } catch (err: any) {
    console.error("/api/stats error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
