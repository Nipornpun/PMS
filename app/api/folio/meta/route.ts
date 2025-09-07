import { getCustomerTable, getPool } from "../../../../lib/db";

function ok(body: any, code = 200) {
  return new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json" } });
}
function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const db = searchParams.get("db") || undefined;
    const pool = getPool(db);

    // Rooms from config_room with optional current guest (best-effort)
    const cust = getCustomerTable(db);
    // check if today occupant columns exist to compose guest name (best-effort, may be empty)
    let guestExpr = "";
    try {
      const [desc]: any = await pool.query(`DESCRIBE \`${cust}\``);
      const cols: string[] = (desc as any[]).map((r: any) => String(r.Field));
      const lower = new Map(cols.map((c) => [c.toLowerCase(), c] as const));
      const nameCols = [
        ["title","firstname","lastname"],
        ["title","fname","lname"],
        ["name"],
        ["guestname"],
        ["firstname","lastname"],
        ["fname","lname"],
      ].find(arr => arr.every(k => lower.has(k))) || [];
      if (nameCols.length) {
        const parts = nameCols.map((k) => `TRIM(IFNULL(${`\`${lower.get(k as string)}\``}, ''))`).join(", ' ', ");
        guestExpr = `CONCAT(${parts})`;
      }
    } catch {}

    const today = new Date();
    const tz = today.getTimezoneOffset();
    const localISO = new Date(today.getTime() - tz * 60000).toISOString().slice(0,10);

    const join = guestExpr ? `LEFT JOIN ${cust} c ON c.roomno = r.roomno AND DATE(c.arrive) <= ? AND DATE(c.depart) >= ?` : "";
    const params = guestExpr ? [localISO, localISO] : [];
    const guestSel = guestExpr ? `, ${guestExpr} AS guest` : "";

    const [rooms]: any = await pool.query(
      `SELECT r.roomno${guestSel} FROM config_room r ${join} ORDER BY CAST(r.roomno AS UNSIGNED), r.roomno`,
      params
    );

    // Revenue transaction codes + flags (dynamic detection)
    let codes: any[] = [];
    try {
      const [exists]: any = await pool.query("SHOW TABLES LIKE 'revenuetrancode'");
      if ((exists as any[])?.length) {
        const [desc]: any = await pool.query("DESCRIBE `revenuetrancode`");
        const cols: string[] = (desc as any[]).map((r: any) => String(r.Field));
        const lower = new Map(cols.map((c) => [c.toLowerCase(), c] as const));
        const codeCol = lower.get("code") || "code";
        const descCol = lower.get("description") || lower.get("desc") || "description";
        const isrebateCol = lower.get("isrebate");
        const trantypeCol = lower.get("trantype");
        const allowCol = lower.get("allowmanualpost");
        const selectCols = [
          `\`${codeCol}\` AS code`,
          descCol ? `\`${descCol}\` AS description` : `'' AS description`,
          isrebateCol ? `\`${isrebateCol}\` AS isrebate` : `NULL AS isrebate`,
          trantypeCol ? `\`${trantypeCol}\` AS trantype` : `NULL AS trantype`,
          allowCol ? `\`${allowCol}\` AS allowmanualpost` : `NULL AS allowmanualpost`,
        ].join(", ");
        const [rows]: any = await pool.query(`SELECT ${selectCols} FROM revenuetrancode ORDER BY ${codeCol} ASC`);
        codes = rows as any[];
      }
    } catch {}

    // Config constants from mainconfig (dynamic detection)
    let config: any = {};
    try {
      const [exists]: any = await pool.query("SHOW TABLES LIKE 'mainconfig'");
      if ((exists as any[])?.length) {
        const [desc]: any = await pool.query("DESCRIBE `mainconfig`");
        const cols: string[] = (desc as any[]).map((r: any) => String(r.Field));
        const lower = new Map(cols.map((c) => [c.toLowerCase(), c] as const));
        const adv1 = lower.get("def_advpymt");
        const adv2 = lower.get("def_advdeposit");
        const sel = [
          adv1 ? `\`${adv1}\` AS def_advpymt` : `NULL AS def_advpymt`,
          adv2 ? `\`${adv2}\` AS def_advdeposit` : `NULL AS def_advdeposit`,
        ].join(", ");
        const [rows]: any = await pool.query(`SELECT ${sel} FROM mainconfig LIMIT 1`);
        config = (rows as any[])?.[0] || {};
      }
    } catch {}

    // Rebate/Void reasons from rebatereason table (if exists)
    let reasons: any[] = [];
    try {
      const [exists]: any = await pool.query("SHOW TABLES LIKE 'rebatereason'");
      if ((exists as any[])?.length) {
        const [desc]: any = await pool.query("DESCRIBE `rebatereason`");
        const cols: string[] = (desc as any[]).map((r: any) => String(r.Field));
        const lower = new Map(cols.map((c) => [c.toLowerCase(), c] as const));
        const remarkCol = lower.get("remark") || lower.get("reason") || lower.get("rebatereason") || "";
        const idCol = lower.get("id") || lower.get("recid") || lower.get("code") || "";
        const selectCols = [
          remarkCol ? `\`${remarkCol}\` AS remark` : `'' AS remark`,
          idCol ? `\`${idCol}\` AS id` : `NULL AS id`,
        ].join(", ");
        const orderExpr = remarkCol ? `ORDER BY \`${remarkCol}\` ASC` : "";
        const [rows]: any = await pool.query(`SELECT ${selectCols} FROM rebatereason ${orderExpr}`);
        reasons = rows as any[];
      }
    } catch {}

    return ok({ ok: true, rooms, codes, config, reasons });
  } catch (e: any) {
    return bad(e?.message || String(e), 500);
  }
}
