import { getPool } from "../../../../lib/db";

function ok(body: any, code = 200) {
  return new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json" } });
}
function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
}

// Utility: parse positive int with fallback
function pint(v: string | null, d: number) { const n = Number(v || ""); return Number.isFinite(n) && n > 0 ? Math.floor(n) : d; }

// Get best-fit column names; returns lower->actual map, types, and helper
async function describeAndMap(pool: any, table: string) {
  const [desc]: any = await pool.query(`DESCRIBE \`${table}\``);
  const cols: string[] = (desc as any[]).map((r: any) => String(r.Field));
  const lower = new Map(cols.map((c) => [c.toLowerCase(), c] as const));
  const types = new Map<string, string>((desc as any[]).map((r: any) => [String(r.Field).toLowerCase(), String(r.Type).toLowerCase()]));
  const byPred = (preds: string[]) => {
    for (const p of preds) { const hit = lower.get(p.toLowerCase()); if (hit) return hit; }
    return '';
  };
  const typeOf = (colActual: string): string => {
    const k = String(colActual || '').toLowerCase();
    return types.get(k) || '';
  };
  return { cols, lower, byPred, typeOf } as const;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const db = searchParams.get("db") || undefined;
    const date = (searchParams.get("date") || "").trim();
    const roomno = (searchParams.get("roomno") || "").trim();
    const folio = (searchParams.get("folio") || "").trim();
    const page = pint(searchParams.get("page"), 1);
    const limit = Math.max(1, Math.min(500, pint(searchParams.get("limit"), 50)));
    const order = (searchParams.get("order") || "").trim();
    const dirRaw = (searchParams.get("dir") || "DESC").toUpperCase();
    const dir = dirRaw === 'ASC' ? 'ASC' : 'DESC';
    const col = (searchParams.get("col") || "").trim();
    const like = (searchParams.get("like") || "").trim();

    const pool = getPool(db);

    // detect main table
    const [btMain]: any = await pool.query("SHOW TABLES LIKE 'billtransaction'");
    let table = (btMain as any[])?.length ? 'billtransaction' : '';
    if (!table) {
      const [btBack]: any = await pool.query("SHOW TABLES LIKE 'billtransaction_back'");
      if ((btBack as any[])?.length) table = 'billtransaction_back';
    }
    if (!table) return bad("billtransaction table not found", 404);

    const { cols, lower, byPred } = await describeAndMap(pool, table);
    const qid = (n: string) => `\`${n.replace(/`/g, '')}\``;

    // heuristics
    const dateCol = byPred(['hotel_date','autopost_date','tran_date','trandate','tr_date','docdate','date']);
    const timeCol = byPred(['tran_time','trantime','time']);
    const codeCol = byPred(['tran_code','TRAN_CODE','trancode','code']);
    const amtCol = byPred(['amount','AMOUNT','netamt','NETAMT','netamount','NETAMOUNT']);
    const roomCol = byPred(['roomno','room_no','room']);
    const folioCol = byPred(['foliono','folio_no','folio','folioid']);
    const refCol = byPred(['reference','refno','docno','docnum','ref']);
    const descCol = byPred(['description','desc','billremark']);
    const remarkCol = byPred(['remark','billremark']);
    
    // Add ID columns for drag-and-drop functionality
    const idCol = byPred(['id','recid','tranid']);
    const tranNoCol = byPred(['fotranno','fo_tranno','tranno','tran_no','transno','trans_no']);

    // Build SELECT fields (legacy UI-like order)
    const fields: string[] = [];
    // Always include ID fields first for drag-and-drop
    if (idCol) fields.push(`${qid(idCol)} AS id`);
    if (tranNoCol) fields.push(`${qid(tranNoCol)} AS tranno`);
    if (dateCol) fields.push(`DATE_FORMAT(${qid(dateCol)}, '%Y-%m-%d') AS date`);
    if (timeCol) fields.push(`${qid(timeCol)} AS time`);
    if (roomCol) fields.push(`${qid(roomCol)} AS room`);
    if (codeCol) fields.push(`${qid(codeCol)} AS code`);
    if (descCol) fields.push(`${qid(descCol)} AS description`);
    if (folioCol) fields.push(`${qid(folioCol)} AS folio`);
    if (refCol) fields.push(`${qid(refCol)} AS reference`);
    if (amtCol) fields.push(`${qid(amtCol)} AS amount`);
    if (remarkCol) fields.push(`${qid(remarkCol)} AS remark`);

    // base where - use KFO conditions: gstrecid from customer table + foliono
    const where: string[] = [];
    const params: any[] = [];
    if (date && dateCol) { where.push(`DATE(${qid(dateCol)}) = ?`); params.push(date); }
    
    // KFO uses gstrecid (customer.recid) + foliono, not roomno + folio
    if (roomno) {
      // First get gstrecid from customer table by roomno
      const customerQuery = `SELECT recid FROM customer WHERE roomno = ? LIMIT 1`;
      console.log('Customer lookup query:', customerQuery, 'with roomno:', roomno);
      const [customerRows]: any = await pool.query(customerQuery, [roomno]);
      
      if ((customerRows as any[]).length > 0) {
        const gstrecid = (customerRows as any[])[0].recid;
        console.log('Found customer gstrecid:', gstrecid);
        const gstrecidCol = byPred(['gstrecid', 'gst_recid', 'guest_recid']);
        if (gstrecidCol) {
          where.push(`${qid(gstrecidCol)} = ?`);
          params.push(gstrecid);
          console.log('Added gstrecid condition:', gstrecidCol, '=', gstrecid);
        }
      } else {
        console.log('No customer found for room:', roomno);
        // No customer found for this room
        return ok({ ok: true, page, limit, total: 0, totalAmount: 0, pageAmount: 0, order: '', dir, columns: [], rows: [] });
      }
    }
    
    if (folio && folioCol) { 
      where.push(`${qid(folioCol)} = ?`); 
      params.push(folio); 
      console.log('Added folio condition:', folioCol, '=', folio);
    }

    // filter
    if (col && like) {
      // allow only known output aliases to prevent SQL injection via col
      const aliasSet = new Set(['id','tranno','date','time','room','code','description','folio','reference','amount','remark']);
      if (aliasSet.has(col)) {
        const aliasToExpr: Record<string, string> = {
          id: idCol ? qid(idCol) : "''",
          tranno: tranNoCol ? qid(tranNoCol) : "''",
          date: dateCol ? `DATE_FORMAT(${qid(dateCol)}, '%Y-%m-%d')` : "''",
          time: timeCol ? qid(timeCol) : "''",
          room: roomCol ? qid(roomCol) : "''",
          code: codeCol ? qid(codeCol) : "''",
          description: descCol ? qid(descCol) : "''",
          folio: folioCol ? qid(folioCol) : "''",
          reference: refCol ? qid(refCol) : "''",
          amount: amtCol ? qid(amtCol) : "0",
          remark: remarkCol ? qid(remarkCol) : "''",
        };
        where.push(`${aliasToExpr[col]} LIKE ?`);
        params.push(`%${like}%`);
      }
    }

    // totals - recalculate with proper WHERE clause
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    console.log('=== FOLIO', folio, 'TOTALS DEBUG ===');
    console.log('WHERE conditions:', where);
    console.log('Parameters:', params);
    console.log('Total query SQL:', `SELECT COUNT(*) AS cnt, COALESCE(SUM(${amtCol ? qid(amtCol) : '0'}),0) AS amt FROM \`${table}\` ${whereSql}`);
    
    const [totRows]: any = await pool.query(`SELECT COUNT(*) AS cnt, COALESCE(SUM(${amtCol ? qid(amtCol) : '0'}),0) AS amt FROM \`${table}\` ${whereSql}`, params);
    const total: number = Number((totRows as any[])[0]?.cnt || 0);
    const totalAmount: number = Number((totRows as any[])[0]?.amt || 0);
    
    console.log('FOLIO', folio, 'API totals - count:', total, 'amount:', totalAmount);
    console.log('=== END FOLIO', folio, 'DEBUG ===');

    // order
    let orderExpr = '';
    const allowedOrder = new Map<string, string>([
      ['date', dateCol ? `DATE(${qid(dateCol)})` : ''],
      ['time', timeCol ? qid(timeCol) : ''],
      ['room', roomCol ? qid(roomCol) : ''],
      ['code', codeCol ? qid(codeCol) : ''],
      ['description', descCol ? qid(descCol) : ''],
      ['folio', folioCol ? qid(folioCol) : ''],
      ['reference', refCol ? qid(refCol) : ''],
      ['amount', amtCol ? qid(amtCol) : ''],
      ['remark', remarkCol ? qid(remarkCol) : ''],
    ]);
    const ordKey = order && allowedOrder.has(order) ? order : (dateCol ? 'date' : (timeCol ? 'time' : (roomCol ? 'room' : '')));
    if (ordKey) orderExpr = `${allowedOrder.get(ordKey)} ${dir}`;

    const offset = (page - 1) * limit;
    const sql = `SELECT ${fields.join(', ')} FROM \`${table}\` ${whereSql} ${orderExpr ? `ORDER BY ${orderExpr}` : ''} LIMIT ? OFFSET ?`;
    console.log('=== FOLIO', folio, 'ROOM', roomno, 'MAIN QUERY ===');
    console.log('Main query SQL:', sql);
    console.log('Main query params:', [...params, limit, offset]);
    
    const [rows]: any = await pool.query(sql, [...params, limit, offset]);
    console.log('Query returned rows:', rows.length);
    console.log('Raw rows data:', rows);

    const pageAmount = rows.reduce((s: number, r: any) => {
      const amt = Number(r?.amount || 0);
      console.log('FOLIO', folio, 'Row amount:', amt, 'folio field:', r?.folio, 'from row:', r);
      return s + amt;
    }, 0);
    
    console.log('FOLIO', folio, 'ROOM', roomno, 'Page amount calculated:', pageAmount);
    console.log('=== END FOLIO', folio, 'MAIN QUERY ===');

    const columns = rows[0] ? Object.keys(rows[0]) : fields.map((f) => (f.split(' AS ')[1] || f));

    return ok({ ok: true, page, limit, total, totalAmount, pageAmount, order: ordKey || '', dir, columns, rows });
  } catch (e: any) {
    return bad(e?.message || String(e), 500);
  }
}

export async function POST(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const db = searchParams.get("db") || undefined;
    const body = await req.json();

    const date = (body?.date || '').trim();
    const roomno = (body?.roomno || '').trim();
    const tran_code = (body?.tran_code || '').trim();
    const description = (body?.description || '').trim();
    const foliono = (body?.foliono || body?.folio || '').trim();
    const reference = (body?.reference || '').trim();
    const amount = Number(body?.amount || 0);
    const remark = (body?.remark || '').trim();

    if (!roomno || !tran_code || !Number.isFinite(amount)) return bad("Missing roomno/tran_code/amount");

    const pool = getPool(db);
    const [btMain]: any = await pool.query("SHOW TABLES LIKE 'billtransaction'");
    let table = (btMain as any[])?.length ? 'billtransaction' : '';
    if (!table) {
      const [btBack]: any = await pool.query("SHOW TABLES LIKE 'billtransaction_back'");
      if ((btBack as any[])?.length) table = 'billtransaction_back';
    }
    if (!table) return bad("billtransaction table not found", 404);

    // Validate posting permission and blocklist via config
    // 1) Load revenuetrancode mapping (code + allowmanualpost + isrebate)
    let allowManual = true;
    let codeFound = false;
    let isRebateFlag = false;
    try {
      const [rtExists]: any = await pool.query("SHOW TABLES LIKE 'revenuetrancode'");
      if ((rtExists as any[])?.length) {
        const [rtDesc]: any = await pool.query("DESCRIBE `revenuetrancode`");
        const cols: string[] = (rtDesc as any[]).map((r: any) => String(r.Field));
        const lower = new Map(cols.map((c) => [c.toLowerCase(), c] as const));
        const codeCol = lower.get('code') || 'code';
        const allowCol = lower.get('allowmanualpost');
        const isrebateCol = lower.get('isrebate');
        const sel = [
          `\`${codeCol}\` AS code`,
          allowCol ? `\`${allowCol}\` AS allowmanualpost` : `NULL AS allowmanualpost`,
          isrebateCol ? `\`${isrebateCol}\` AS isrebate` : `NULL AS isrebate`,
        ].join(', ');
        const [rows]: any = await pool.query(`SELECT ${sel} FROM revenuetrancode WHERE ${codeCol} = ? LIMIT 1`, [tran_code]);
        if ((rows as any[])?.length) {
          codeFound = true;
          const r = (rows as any[])[0] || {};
          const v = (r.allowmanualpost ?? null);
          isRebateFlag = String(r.isrebate ?? '').trim().toUpperCase() === 'Y';
          // allowed if value indicates truthy (1/Y/true). If column missing (NULL), default to allowed
          if (v === null || v === undefined) allowManual = true;
          else {
            const s = String(v).trim().toUpperCase();
            allowManual = s === '1' || s === 'Y' || s === 'TRUE';
          }
        }
      }
    } catch {}

    if (!codeFound) return bad('Tran code can not found.', 400);
    if (!allowManual) return bad('Not allowed post this code', 400);

    // If isrebate=Y, require remark
    if (isRebateFlag && !remark) return bad('Please insert reason/remark for this transaction !!', 400);

    // 2) Block specific codes from mainconfig (def_advpymt, def_advdeposit)
    try {
      const [mcExists]: any = await pool.query("SHOW TABLES LIKE 'mainconfig'");
      if ((mcExists as any[])?.length) {
        const [mcDesc]: any = await pool.query("DESCRIBE `mainconfig`");
        const cols: string[] = (mcDesc as any[]).map((r: any) => String(r.Field));
        const lower = new Map(cols.map((c) => [c.toLowerCase(), c] as const));
        const adv1 = lower.get('def_advpymt');
        const adv2 = lower.get('def_advdeposit');
        if (adv1 || adv2) {
          const sel = [
            adv1 ? `\`${adv1}\` AS def_advpymt` : `NULL AS def_advpymt`,
            adv2 ? `\`${adv2}\` AS def_advdeposit` : `NULL AS def_advdeposit`,
          ].join(', ');
          const [rows]: any = await pool.query(`SELECT ${sel} FROM mainconfig LIMIT 1`);
          const cfg = (rows as any[])?.[0] || {};
          const listFrom = (s: any): string[] =>
            String(s ?? '')
              .split(',')
              .map((x: string) => x.trim())
              .map((x: string) => x.replace(/^'+|"+|'+$/g, ''))
              .filter((x: string) => x.length > 0);
          const blocked = new Set<string>([...listFrom(cfg.def_advpymt), ...listFrom(cfg.def_advdeposit)]);
          if (blocked.size) {
            if (blocked.has(tran_code)) return bad('Can not post this tran code!!', 400);
          } else {
            // If fields exist but empty, still check direct equality (legacy behavior)
            if (String(cfg.def_advpymt || '').trim() === tran_code || String(cfg.def_advdeposit || '').trim() === tran_code) {
              return bad('Can not post this tran code!!', 400);
            }
          }
        }
      }
    } catch {}

    const { lower, byPred, typeOf } = await describeAndMap(pool, table);
    const qid = (n: string) => `\`${n.replace(/`/g, '')}\``;

    const dateCol = byPred(['hotel_date','autopost_date','tran_date','trandate','tr_date','docdate','date']);
    const timeCol = byPred(['tran_time','trantime','time']);
    const codeCol = byPred(['tran_code','TRAN_CODE','trancode','code']);
    const amtCol = byPred(['amount','AMOUNT','netamt','NETAMT','netamount','NETAMOUNT']);
    const roomCol = byPred(['roomno','room_no','room']);
    const folioCol = byPred(['foliono','folio_no','folio','folioid']);
    const refCol = byPred(['reference','refno','docno','docnum','ref']);
    const descCol = byPred(['description','desc','billremark']);
    const remarkCol = byPred(['remark','billremark']);

    // Determine KFO FOTRANNO-like running number and compute next value (in POST scope)
    let tranNoCol = byPred(['fotranno','fo_tranno','tranno','tran_no','tranid','transno','trans_no']);
    let nextTranNo: number | null = null;
    try {
      const [idxAll]: any = await pool.query(`SHOW INDEX FROM \`${table}\``);
      const idxRows = (idxAll as any[]).filter((r: any) => String(r.Key_name || '').toUpperCase() === 'FOTRANNO');
      const idxCols: string[] = (idxRows as any[])
        .sort((a: any, b: any) => Number(a.Seq_in_index) - Number(b.Seq_in_index))
        .map((r: any) => String(r.Column_name));
      if (idxCols.length) {
        if (!tranNoCol) tranNoCol = idxCols[idxCols.length - 1] || '';
        const cond: string[] = [];
        const p: any[] = [];
        if (folioCol && idxCols.includes(folioCol) && foliono) { cond.push(`\`${folioCol}\` = ?`); p.push(foliono); }
        if (dateCol && idxCols.includes(dateCol) && date) { cond.push(`DATE(\`${dateCol}\`) = ?`); p.push(date); }
        if (roomCol && idxCols.includes(roomCol) && roomno) { cond.push(`\`${roomCol}\` = ?`); p.push(roomno); }
        const whereSql = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
        if (tranNoCol) {
          const tnoType = typeOf(tranNoCol);
          const expr = (tnoType.includes('char') || tnoType.includes('varchar'))
            ? `COALESCE(MAX(CAST(\`${tranNoCol}\` AS UNSIGNED)),0)`
            : `COALESCE(MAX(\`${tranNoCol}\`),0)`;
          const [mxRows]: any = await pool.query(`SELECT ${expr} AS mx FROM \`${table}\` ${whereSql}`, p);
          nextTranNo = Number((mxRows as any[])[0]?.mx || 0) + 1;
        }
      } else if (tranNoCol) {
        const tnoType = typeOf(tranNoCol);
        const expr = (tnoType.includes('char') || tnoType.includes('varchar'))
          ? `COALESCE(MAX(CAST(\`${tranNoCol}\` AS UNSIGNED)),0)`
          : `COALESCE(MAX(\`${tranNoCol}\`),0)`;
        const [mxRows]: any = await pool.query(`SELECT ${expr} AS mx FROM \`${table}\``);
        nextTranNo = Number((mxRows as any[])[0]?.mx || 0) + 1;
      }
    } catch {}

    const cols: string[] = [];
    const vals: any[] = [];

    const now = new Date();
    const tz = now.getTimezoneOffset();
    const localISO = new Date(now.getTime() - tz * 60000).toISOString();

    if (dateCol) { cols.push(qid(dateCol)); vals.push(date ? `${date} 00:00:00` : localISO.slice(0, 19).replace('T',' ')); }
    if (tranNoCol && nextTranNo !== null) { cols.push(qid(tranNoCol)); vals.push(nextTranNo); }
    if (timeCol) {
      const t = typeOf(timeCol);
      const hh = localISO.slice(11, 13);
      const mm = localISO.slice(14, 16);
      const ss = localISO.slice(17, 19);
      let tVal: any = `${hh}:${mm}:${ss}`; // default TIME format
      if (t.includes('char') || t.includes('varchar')) {
        const m = t.match(/\((\d+)\)/);
        const L = m ? parseInt(m[1], 10) : 0;
        if (L <= 2 && L > 0) tVal = hh; // HH
        else if (L === 4) tVal = `${hh}${mm}`; // HHMM
        else if (L === 5) tVal = `${hh}:${mm}`; // HH:MM
        else if (L === 6) tVal = `${hh}${mm}${ss}`; // HHMMSS
        else if (L >= 7 && L < 8) tVal = `${hh}:${mm}`; // conservative
        else tVal = `${hh}:${mm}:${ss}`; // HH:MM:SS
      } else if (t && (t.includes('int') || t.includes('decimal') || t.includes('numeric') || t.includes('bigint') || t.includes('smallint') || t.includes('tinyint'))) {
        tVal = Number(`${hh}${mm}${ss}`);
      } else if (t && t.includes('time')) {
        tVal = `${hh}:${mm}:${ss}`;
      }
      cols.push(qid(timeCol));
      vals.push(tVal);
    }
    if (roomCol) { cols.push(qid(roomCol)); vals.push(roomno); }
    if (codeCol) { cols.push(qid(codeCol)); vals.push(tran_code); }
    if (descCol && description) { cols.push(qid(descCol)); vals.push(description); }
    if (folioCol && foliono) { cols.push(qid(folioCol)); vals.push(foliono); }
    if (refCol && reference) { cols.push(qid(refCol)); vals.push(reference); }
    if (amtCol) { cols.push(qid(amtCol)); vals.push(amount); }
    if (remarkCol && remark) { cols.push(qid(remarkCol)); vals.push(remark); }

    if (!cols.length) return bad("No insertable columns resolved", 500);

    const placeholders = cols.map(() => '?').join(', ');
    const sql = `INSERT INTO \`${table}\` (${cols.join(', ')}) VALUES (${placeholders})`;

    async function insertOnce() {
      const [res]: any = await pool.query(sql, vals);
      return res;
    }

    try {
      const res: any = await insertOnce();
      return ok({ ok: true, insertedId: (res as any)?.insertId || 0, affectedRows: (res as any)?.affectedRows || 0 });
    } catch (e: any) {
      const msg = String(e?.message || '');
      const code = String(e?.code || '');
      if (code === 'ER_DUP_ENTRY' && msg.includes('FOTRANNO') && tranNoCol) {
        // Recompute next number and retry once
        try {
          const [idxAll]: any = await pool.query(`SHOW INDEX FROM \`${table}\``);
          const idxRows = (idxAll as any[]).filter((r: any) => String(r.Key_name || '').toUpperCase() === 'FOTRANNO');
          const idxCols: string[] = (idxRows as any[])
            .sort((a: any, b: any) => Number(a.Seq_in_index) - Number(b.Seq_in_index))
            .map((r: any) => String(r.Column_name));
          const cond: string[] = [];
          const p: any[] = [];
          if (folioCol && idxCols.includes(folioCol) && foliono) { cond.push(`\`${folioCol}\` = ?`); p.push(foliono); }
          if (dateCol && idxCols.includes(dateCol) && date) { cond.push(`DATE(\`${dateCol}\`) = ?`); p.push(date); }
          if (roomCol && idxCols.includes(roomCol) && roomno) { cond.push(`\`${roomCol}\` = ?`); p.push(roomno); }
          const whereSql = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
          const tnoType = typeOf(tranNoCol);
          const expr = (tnoType.includes('char') || tnoType.includes('varchar'))
            ? `COALESCE(MAX(CAST(\`${tranNoCol}\` AS UNSIGNED)),0)`
            : `COALESCE(MAX(\`${tranNoCol}\`),0)`;
          const [mxRows]: any = await pool.query(`SELECT ${expr} AS mx FROM \`${table}\` ${whereSql}`, p);
          const fresh = Number((mxRows as any[])[0]?.mx || 0) + 1;
          const idx = cols.findIndex((c) => c === qid(tranNoCol!));
          if (idx >= 0) vals[idx] = fresh;
          const res2: any = await insertOnce();
          return ok({ ok: true, insertedId: (res2 as any)?.insertId || 0, affectedRows: (res2 as any)?.affectedRows || 0 });
        } catch (e2: any) {
          return bad(e2?.message || String(e2), 500);
        }
      }
      return bad(e?.message || String(e), 500);
    }
  } catch (e: any) {
    return bad(e?.message || String(e), 500);
  }
}
