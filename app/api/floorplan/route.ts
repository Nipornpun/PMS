import { getPool } from "../../../lib/db";

function ok(json: any, init: number = 200) {
  return new Response(JSON.stringify(json), {
    status: init,
    headers: { "content-type": "application/json" },
  });
}

function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const pool = getPool(db);

    console.log("Checking floor plan tables...");

    // First check what columns exist in config_floorplan
    const [columns] = await pool.query(`
      SHOW COLUMNS FROM config_floorplan
    `);
    console.log("config_floorplan columns:", columns);

    // Check if config_floorplan table exists and has data
    const [floorPlans] = await pool.query(`
      SELECT *
      FROM config_floorplan fp
      ORDER BY fp.code
    `);

    console.log("Floor plans found:", (floorPlans as any[]).length);

    // Check what columns exist in config_room
    const [roomColumns] = await pool.query(`
      SHOW COLUMNS FROM config_room
    `);
    console.log("config_room columns:", roomColumns);

    // Get rooms with positions for each floor plan
    const [rooms] = await pool.query(`
      SELECT 
        r.roomno,
        r.roomtype,
        r.planid,
        r.posicol,
        r.posirow,
        r.floorid,
        r.rbuilding,
        r.hk_status,
        r.fo_status,
        r.rm_status,
        r.disturb_status,
        r.inspected_status,
        r.maid_id,
        r.cleantime,
        r.bed_qty,
        r.rmview
      FROM config_room r
      WHERE r.planid IS NOT NULL 
        AND r.posicol IS NOT NULL 
        AND r.posirow IS NOT NULL
      ORDER BY r.planid, r.roomno
    `);

    console.log("Rooms with floor plan positions found:", (rooms as any[]).length);

    // Group rooms by floor plan
    const roomsByPlan: { [key: string]: any[] } = {};
    (rooms as any[]).forEach(room => {
      if (!roomsByPlan[room.planid]) {
        roomsByPlan[room.planid] = [];
      }
      roomsByPlan[room.planid].push(room);
    });

    // Combine floor plans with their rooms
    const result = (floorPlans as any[]).map(plan => ({
      ...plan,
      rooms: roomsByPlan[plan.code] || []
    }));

    console.log("Final result:", result.length, "floor plans");

    return ok({ ok: true, floorPlans: result });
  } catch (err: any) {
    console.error("/api/floorplan GET error:", err);
    return bad(err?.message || String(err), 500);
  }
}
