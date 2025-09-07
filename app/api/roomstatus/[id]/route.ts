import { getPool } from "../../../../lib/db";

function ok(json: any, init: number = 200) {
  return new Response(JSON.stringify(json), {
    status: init,
    headers: { "content-type": "application/json" },
  });
}

function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
}

function parseISODate(s?: string | null): string | null {
  if (!s) return null;
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

async function detectIdColumn(pool: any): Promise<string | null> {
  const [cols] = await pool.query("DESCRIBE roomstatusdetail");
  const names = new Set((cols as any[]).map((c) => String(c.Field).toLowerCase()));
  if (names.has("recid")) return "recid";
  if (names.has("id")) return "id";
  return null;
}

export async function DELETE(request: Request, ctx: { params: { id: string } }) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const pool = getPool(db);
    const rawId = (ctx?.params?.id ?? "").trim();
    if (!rawId) return bad("Missing id");

    const idCol = await detectIdColumn(pool);

    if (idCol && /^\d+$/.test(rawId)) {
      const [res]: any = await pool.execute(
        `DELETE FROM roomstatusdetail WHERE ${idCol} = ? LIMIT 1`,
        [Number(rawId)]
      );
      return ok({ ok: true, affected: res?.affectedRows ?? 0 });
    }

    // Fallback: allow composite key matching via query/body
    const body = (await request.json().catch(() => ({}))) as any;
    const roomno = (searchParams.get("roomno") || body.roomno || "").trim();
    const fromdate = parseISODate(searchParams.get("fromdate") || body.fromdate || "");
    const todate = parseISODate(searchParams.get("todate") || body.todate || "");
    const code = (searchParams.get("code") || body.code || "").trim().toUpperCase();
    const remark = (searchParams.get("remark") || body.remark || "").trim();

    if (!roomno || !fromdate || !todate || !code) {
      return bad("Provide roomno, fromdate, todate, code to delete entry when no id column");
    }

    const [res]: any = await pool.execute(
      `DELETE FROM roomstatusdetail 
       WHERE roomno = ? 
         AND fromdate = STR_TO_DATE(?, '%Y-%m-%d')
         AND todate = STR_TO_DATE(?, '%Y-%m-%d')
         AND UPPER(status) = ?
         ${remark ? "AND IFNULL(remark,'') = ?" : ""}
       LIMIT 1`,
      remark ? [roomno, fromdate, todate, code, remark] : [roomno, fromdate, todate, code]
    );

    return ok({ ok: true, affected: res?.affectedRows ?? 0 });
  } catch (err: any) {
    console.error("/api/roomstatus/[id] DELETE error:", err);
    return bad(err?.message || String(err), 500);
  }
}

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const pool = getPool(db);
    const rawId = (ctx?.params?.id ?? "").trim();
    if (!rawId) return bad("Missing id");

    const idCol = await detectIdColumn(pool);
    if (!idCol) return bad("PATCH requires a primary key (id/recid). Use DELETE+POST as a workaround.");
    if (!/^\d+$/.test(rawId)) return bad("id must be numeric");

    const body = (await request.json().catch(() => ({}))) as {
      roomno?: string;
      fromdate?: string;
      todate?: string;
      code?: string;
      remark?: string;
    };

    const fields: string[] = [];
    const params: any[] = [];

    if (body.roomno) { fields.push("roomno = ?"); params.push(String(body.roomno).trim()); }
    if (body.fromdate) {
      const v = parseISODate(body.fromdate);
      if (!v) return bad("fromdate must be YYYY-MM-DD");
      fields.push("fromdate = STR_TO_DATE(?, '%Y-%m-%d')");
      params.push(v);
    }
    if (body.todate) {
      const v = parseISODate(body.todate);
      if (!v) return bad("todate must be YYYY-MM-DD");
      fields.push("todate = STR_TO_DATE(?, '%Y-%m-%d')");
      params.push(v);
    }
    if (body.code) { fields.push("status = ?"); params.push(String(body.code).trim().toUpperCase()); }
    if (typeof body.remark === "string") { fields.push("remark = ?"); params.push(body.remark.trim()); }

    if (fields.length === 0) return bad("No fields to update");

    const [res]: any = await pool.execute(
      `UPDATE roomstatusdetail SET ${fields.join(", ")} WHERE ${idCol} = ? LIMIT 1`,
      [...params, Number(rawId)]
    );

    return ok({ ok: true, affected: res?.affectedRows ?? 0 });
  } catch (err: any) {
    console.error("/api/roomstatus/[id] PATCH error:", err);
    return bad(err?.message || String(err), 500);
  }
}
