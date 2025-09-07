import { getPool } from "../../../../lib/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;

    const pool = getPool(db);

    const [[roomtypes], [floorids], [buildings]]: any = await Promise.all([
      pool.query("SELECT DISTINCT roomtype FROM config_room WHERE IFNULL(roomtype,'') <> '' ORDER BY roomtype"),
      pool.query("SELECT DISTINCT floorid FROM config_room WHERE IFNULL(floorid,'') <> '' ORDER BY floorid"),
      pool.query("SELECT DISTINCT rbuilding FROM config_room WHERE IFNULL(rbuilding,'') <> '' ORDER BY rbuilding"),
    ]);

    return new Response(
      JSON.stringify({
        ok: true,
        roomtypes: (roomtypes as any[]).map((r: any) => r.roomtype),
        floorids: (floorids as any[]).map((r: any) => String(r.floorid)),
        buildings: (buildings as any[]).map((r: any) => r.rbuilding),
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  } catch (err: any) {
    console.error("/api/rooms/meta error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
