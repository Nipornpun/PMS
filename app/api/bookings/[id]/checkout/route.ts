import { getPool, getCustomerTable } from "../../../../../lib/db";

function ok(json: any, code = 200) {
  return new Response(JSON.stringify(json), {
    status: code,
    headers: { "content-type": "application/json" },
  });
}

function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
}

function mapStatus(v: any): "pending" | "confirmed" | "checked_in" | "checked_out" | "canceled" {
  const s = String(v ?? "").toLowerCase();
  if (["in", "i", "1"].includes(s) || (s.includes("check") && s.includes("in"))) return "checked_in";
  if (["out", "o", "2"].includes(s) || (s.includes("check") && s.includes("out"))) return "checked_out";
  if (["c", "9", "cxl"].includes(s) || s.startsWith("cancel")) return "canceled";
  if (s.startsWith("confirm") || ["cf", "conf", "f"].includes(s)) return "confirmed";
  return "pending";
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const id = params.id;
    const body = await request.json().catch(() => ({}));
    const user = String(body?.user || body?.by || "").trim() || "system";

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    // Load current status
    const [rows]: any = await pool.query(
      `SELECT recid, status FROM ${cust} WHERE recid = ? LIMIT 1`,
      [id]
    );
    if (!(rows as any[])?.length) return bad("Not found", 404);

    const cur = (rows as any[])[0];
    const curNorm = mapStatus(cur.status);
    if (curNorm === "canceled") return bad("Cannot check-out a canceled booking", 409);
    if (curNorm === "checked_out") return ok({ ok: true, already: true });

    // Discover optional audit columns
    let coTimeCol = "";
    let coByCol = "";
    try {
      const [desc]: any = await pool.query(`DESCRIBE \`${cust}\``);
      const fields = (desc as any[]).map((r: any) => String(r.Field));
      const lowerToOrig = new Map(fields.map((f: string) => [f.toLowerCase(), f] as const));
      const findCol = (cands: string[]) => {
        for (const c of cands) {
          const orig = lowerToOrig.get(c.toLowerCase());
          if (orig) return orig;
        }
        return "";
      };
      coTimeCol = findCol(["checkout_time", "out_time", "co_time", "checkouttime"]);
      coByCol = findCol(["checkout_by", "checkoutuser", "co_by", "out_by", "checkoutby"]);
    } catch {}

    const sets: string[] = ["status = ?"]; const args: any[] = ["O"];
    if (coTimeCol) sets.push("`" + coTimeCol + "` = NOW()");
    if (coByCol) { sets.push("`" + coByCol + "` = ?"); args.push(user); }

    const sql = `UPDATE ${cust} SET ${sets.join(", ")} WHERE recid = ?`;
    args.push(id);
    const [res]: any = await pool.query(sql, args);
    if (!res.affectedRows) return bad("Update failed", 500);

    return ok({ ok: true });
  } catch (err: any) {
    console.error("/api/bookings/[id]/checkout POST error:", err);
    return bad(err?.message || String(err), 500);
  }
}
