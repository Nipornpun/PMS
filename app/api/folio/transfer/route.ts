import { getPool } from "../../../../lib/db";

function ok(body: any, code = 200) {
  return new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json" } });
}
function bad(msg: string, code = 400) {
  return ok({ ok: false, error: msg }, code);
}

// Get best-fit column names; returns lower->actual map and helper
async function describeAndMap(pool: any, table: string) {
  const [desc]: any = await pool.query(`DESCRIBE \`${table}\``);
  const cols: string[] = (desc as any[]).map((r: any) => String(r.Field));
  const lower = new Map(cols.map((c) => [c.toLowerCase(), c] as const));
  const byPred = (preds: string[]) => {
    for (const p of preds) { const hit = lower.get(p.toLowerCase()); if (hit) return hit; }
    return '';
  };
  return { cols, lower, byPred } as const;
}

export async function POST(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const db = searchParams.get("db") || undefined;
    const body = await req.json();

    const transactionId = body?.transactionId;
    const fromFolio = Number(body?.fromFolio || 0);
    const toFolio = Number(body?.toFolio || 0);
    const roomno = (body?.roomno || '').trim();

    console.log('Transfer API received:', { transactionId, fromFolio, toFolio, roomno });

    if (!transactionId) {
      return bad("Missing transaction ID");
    }
    if (!fromFolio || fromFolio <= 0) {
      return bad("Invalid source folio number");
    }
    if (!toFolio || toFolio <= 0) {
      return bad("Invalid target folio number");
    }
    if (fromFolio === toFolio) {
      return bad("Source and target folio cannot be the same");
    }
    if (!roomno) {
      return bad("Missing room number");
    }

    const pool = getPool(db);

    // Detect transaction table
    const [btMain]: any = await pool.query("SHOW TABLES LIKE 'billtransaction'");
    let table = (btMain as any[])?.length ? 'billtransaction' : '';
    if (!table) {
      const [btBack]: any = await pool.query("SHOW TABLES LIKE 'billtransaction_back'");
      if ((btBack as any[])?.length) table = 'billtransaction_back';
    }
    if (!table) return bad("billtransaction table not found", 404);

    const { byPred } = await describeAndMap(pool, table);
    const qid = (n: string) => `\`${n.replace(/`/g, '')}\``;

    // Resolve column names
    const folioCol = byPred(['foliono','folio_no','folio','folioid']);
    const tranNoCol = byPred(['fotranno','fo_tranno','tranno','tran_no','tranid','transno','trans_no']);
    const roomCol = byPred(['roomno','room_no','room']);
    const idCol = byPred(['id','recid','tranid']);

    if (!folioCol) return bad("Folio column not found in table", 500);

    // Build WHERE clause to identify the transaction
    const whereConditions: string[] = [];
    const whereParams: any[] = [];

    if (tranNoCol) {
      whereConditions.push(`${qid(tranNoCol)} = ?`);
      whereParams.push(transactionId);
    } else if (idCol) {
      whereConditions.push(`${qid(idCol)} = ?`);
      whereParams.push(transactionId);
    } else {
      return bad("Cannot identify transaction - no suitable ID column found", 500);
    }

    if (roomCol && roomno) {
      whereConditions.push(`${qid(roomCol)} = ?`);
      whereParams.push(roomno);
    }

    if (folioCol) {
      whereConditions.push(`${qid(folioCol)} = ?`);
      whereParams.push(fromFolio);
    }

    const whereSql = whereConditions.length ? `WHERE ${whereConditions.join(' AND ')}` : '';

    // Verify transaction exists and belongs to source folio
    const [checkRows]: any = await pool.query(
      `SELECT COUNT(*) as cnt FROM \`${table}\` ${whereSql}`,
      whereParams
    );
    
    if (Number((checkRows as any[])[0]?.cnt || 0) === 0) {
      return bad("Transaction not found or does not belong to source folio", 404);
    }

    // Update transaction to move it to target folio
    const updateSql = `UPDATE \`${table}\` SET ${qid(folioCol)} = ? ${whereSql}`;
    const updateParams = [toFolio, ...whereParams];

    const [result]: any = await pool.query(updateSql, updateParams);
    
    if ((result as any)?.affectedRows > 0) {
      return ok({ 
        ok: true, 
        message: `Transaction transferred from folio ${fromFolio} to folio ${toFolio}`,
        affectedRows: (result as any).affectedRows 
      });
    } else {
      return bad("Transfer failed - no rows updated", 500);
    }

  } catch (e: any) {
    return bad(e?.message || String(e), 500);
  }
}
