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

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const db = searchParams.get("db") || undefined;
    const roomno = searchParams.get("roomno");

    if (!roomno) {
      return bad("Room number is required");
    }

    const pool = getPool(db);

    // Detect customer table - prioritize customer and customer_back
    const customerTables = ['customer', 'customer_back', 'guest', 'guest_back', 'customers', 'gst', 'guestinfo'];
    let guestTable = '';
    
    for (const tableName of customerTables) {
      const [result]: any = await pool.query(`SHOW TABLES LIKE '${tableName}'`);
      if ((result as any[])?.length > 0) {
        guestTable = tableName;
        break;
      }
    }
    
    if (!guestTable) {
      // List all available tables for debugging
      const [allTables]: any = await pool.query("SHOW TABLES");
      const tableNames = (allTables as any[]).map((row: any) => Object.values(row)[0]);
      return bad(`Guest table not found. Available tables: ${tableNames.join(', ')}`, 404);
    }

    const { byPred } = await describeAndMap(pool, guestTable);
    const qid = (n: string) => `\`${n.replace(/`/g, '')}\``;

    // Resolve column names
    const roomCol = byPred(['roomno','room_no','room']);
    const recidCol = byPred(['recid','id','customer_id']);
    const lastnameCol = byPred(['lastname','last_name','surname']);
    const firstnameCol = byPred(['firstname','first_name','fname']);
    const titleCol = byPred(['title','prefix']);
    const reservenoCol = byPred(['reserveno','reserve_no','reservation_no','resno']);
    const booknoCol = byPred(['bookno','book_no','booking_no','bookingno']);
    const arriveCol = byPred(['arrive','arrival','checkin','check_in','arrival_date']);
    const departCol = byPred(['depart','departure','checkout','check_out','departure_date']);
    const statusCol = byPred(['status','guest_status','gst_status']);

    if (!roomCol) {
      return bad("Room column not found in guest table", 500);
    }

    // Build SELECT fields
    const fields: string[] = [];
    if (recidCol) fields.push(`${qid(recidCol)} AS recid`);
    if (roomCol) fields.push(`${qid(roomCol)} AS roomno`);
    if (lastnameCol) fields.push(`${qid(lastnameCol)} AS lastname`);
    if (firstnameCol) fields.push(`${qid(firstnameCol)} AS firstname`);
    if (titleCol) fields.push(`${qid(titleCol)} AS title`);
    if (reservenoCol) fields.push(`${qid(reservenoCol)} AS reserveno`);
    if (booknoCol) fields.push(`${qid(booknoCol)} AS bookno`);
    if (arriveCol) fields.push(`DATE_FORMAT(${qid(arriveCol)}, '%Y-%m-%d') AS arrive`);
    if (departCol) fields.push(`DATE_FORMAT(${qid(departCol)}, '%Y-%m-%d') AS depart`);
    if (statusCol) fields.push(`${qid(statusCol)} AS status`);

    if (fields.length === 0) {
      return bad("No guest fields could be resolved", 500);
    }

    // Query guest information
    const sql = `SELECT ${fields.join(', ')} FROM \`${guestTable}\` WHERE ${qid(roomCol)} = ? LIMIT 1`;
    const [rows]: any = await pool.query(sql, [roomno]);

    if ((rows as any[]).length === 0) {
      return ok({ ok: true, guest: null, message: "No guest found for this room" });
    }

    const guest = (rows as any[])[0];

    // Calculate total amount using KFO method: gstrecid from customer + billtransaction
    try {
      const [btMain]: any = await pool.query("SHOW TABLES LIKE 'billtransaction'");
      let transTable = (btMain as any[])?.length ? 'billtransaction' : '';
      if (!transTable) {
        const [btBack]: any = await pool.query("SHOW TABLES LIKE 'billtransaction_back'");
        if ((btBack as any[])?.length) transTable = 'billtransaction_back';
      }

      if (transTable) {
        const { byPred: transByPred } = await describeAndMap(pool, transTable);
        const gstrecidCol = transByPred(['gstrecid', 'gst_recid', 'guest_recid']);
        const transAmtCol = transByPred(['amount','AMOUNT','netamt','NETAMT']);

        if (gstrecidCol && transAmtCol && guest.recid) {
          // Use gstrecid (customer.recid) to match KFO behavior
          const totalSql = `SELECT COALESCE(SUM(${qid(transAmtCol)}), 0) AS totalAmount FROM \`${transTable}\` WHERE ${qid(gstrecidCol)} = ?`;
          const [totalRows]: any = await pool.query(totalSql, [guest.recid]);
          guest.totalAmount = Number((totalRows as any[])[0]?.totalAmount || 0);
        }
      }
    } catch (err) {
      console.warn('Could not calculate total amount:', err);
      guest.totalAmount = 0;
    }

    return ok({ ok: true, guest });

  } catch (e: any) {
    return bad(e?.message || String(e), 500);
  }
}
