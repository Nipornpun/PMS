import { getPool, getCustomerTable } from "../../../lib/db";

function bad(msg: string, code = 400) {
  return new Response(JSON.stringify({ ok: false, error: msg }), {
    status: code,
    headers: { "content-type": "application/json" },
  });
}

function parseDateISO(s: string): string | null {
  if (!s) return null;
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function addDaysISO(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Quote identifier safely for SQL fragment usage
function qid(n: string) {
  return `\`${String(n || '').replace(/`/g, '')}\``;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const startRaw = (searchParams.get("start") || "").trim();
    const endRaw = (searchParams.get("end") || "").trim();
    const format = (searchParams.get("format") || "0").trim();
    const roomtype = (searchParams.get("roomtype") || "").trim();
    const floorid = (searchParams.get("floorid") || "").trim();
    const building = (searchParams.get("building") || "").trim(); // maps to rbuilding
    const debug = (searchParams.get("debug") || "").trim() === '1';
    const allowDebug = debug && process.env.NODE_ENV !== 'production';

    const start = parseDateISO(startRaw);
    const end = parseDateISO(endRaw);
    if (!start || !end) return bad("Missing or invalid ?start and/or ?end (YYYY-MM-DD)");
    if (end < start) return bad("?end must be >= ?start");

    const pool = getPool(db);
    const cust = getCustomerTable(db);

    // Total rooms with optional filters
    const roomWhere: string[] = [];
    const roomParams: any[] = [];
    if (roomtype) { roomWhere.push("roomtype = ?"); roomParams.push(roomtype); }
    if (floorid) { roomWhere.push("floorid = ?"); roomParams.push(floorid); }
    if (building) { roomWhere.push("rbuilding = ?"); roomParams.push(building); }

    const [[totRow]]: any = await pool.query(
      `SELECT COUNT(*) AS cnt FROM config_room ${roomWhere.length ? `WHERE ${roomWhere.join(" AND ")}` : ""}`,
      roomParams
    );
    const totalRooms: number = Number(totRow?.cnt || 0);

    // Pull bookings overlapping the range with optional room filters, excluding canceled
    const whereParts: string[] = [
      "IFNULL(c.roomno,'') <> ''",
      "c.arrive < DATE_ADD(?, INTERVAL 1 DAY)",
      "c.depart > ?",
      "NOT (LOWER(IFNULL(c.status,'')) IN ('c','9') OR LOWER(IFNULL(c.status,'')) LIKE 'cancel%' OR LOWER(IFNULL(c.status,'')) = 'cxl')",
    ];
    const whereArgs: any[] = [end, start];

    let join = "";
    if (roomtype || floorid || building) {
      join = "JOIN config_room r ON r.roomno = c.roomno";
      if (roomtype) { whereParts.push("r.roomtype = ?"); whereArgs.push(roomtype); }
      if (floorid) { whereParts.push("r.floorid = ?"); whereArgs.push(floorid); }
      if (building) { whereParts.push("r.rbuilding = ?"); whereArgs.push(building); }
    }

    // Discover possible group indicator column on customer table (e.g., groupcode, grpcode, group_id)
    let groupCol = '';
    try {
      const [custDesc]: any = await pool.query(`DESCRIBE \`${cust}\``);
      const cols: string[] = (custDesc as any[]).map((r: any) => String(r.Field));
      const lowerMap = new Map(cols.map((c) => [c.toLowerCase(), c] as const));
      const byPred = (preds: string[]) => {
        for (const p of preds) { const hit = lowerMap.get(p.toLowerCase()); if (hit) return hit; }
        return '';
      };
      groupCol = byPred(['groupcode','grpcode','group_id','groupid','group','groupname','group_name','tourcode','tour_code']);
    } catch {}

    const groupSelect = groupCol ? `, UPPER(TRIM(IFNULL(c.${qid(groupCol)}, ''))) AS groupval` : `, '' AS groupval`;

    const [rows]: any = await pool.query(
      `SELECT 
         CAST(c.recid AS UNSIGNED) AS id,
         IFNULL(c.roomno,'') AS roomno,
         DATE_FORMAT(c.arrive, '%Y-%m-%d') AS arrive,
         DATE_FORMAT(c.depart, '%Y-%m-%d') AS depart,
         UPPER(TRIM(IFNULL(c.rate_code, ''))) AS ratecode,
         UPPER(TRIM(IFNULL(c.status, ''))) AS status,
         CAST(IFNULL(c.paxadult, 0) AS UNSIGNED) AS paxadult,
         CAST(IFNULL(c.paxchild, 0) AS UNSIGNED) AS paxchild
         ${groupSelect}
       FROM ${cust} c
       ${join}
       WHERE ${whereParts.join(" AND ")}
       ORDER BY c.arrive ASC`,
      whereArgs
    );

    // Build date buckets
    const dates: string[] = [];
    for (let d = start; d <= end; d = addDaysISO(d, 1)) dates.push(d);

    const result = dates.map((d) => ({
      // base fields (kept for compatibility)
      date: d,
      totalRooms,
      occupied: 0,
      available: totalRooms,
      arrivals: 0,
      departures: 0,
      stayovers: 0,
      occupancyRate: 0,

      // legacy KFO 'format 0' columns (placeholders where not computed yet)
      // 1..28 after the Date column
      kfo_totalRm: totalRooms,
      kfo_stayOver: 0,
      kfo_arrive: 0,
      kfo_depart: 0,
      kfo_occRooms: 0,
      kfo_occPercent: 0, // 0..1
      kfo_comp: 0,
      kfo_hu: 0, // house use
      kfo_oo: 0, // out of order
      kfo_oi: 0, // out of inventory
      kfo_avl: totalRooms, // available
      kfo_fTent: 0, // FIT tentative
      kfo_gTent: 0, // GRP tentative
      kfo_occPercent2: 0, // Occ.% with tent?
      kfo_avl2: totalRooms,
      kfo_adPax: 0,
      kfo_chPax: 0,
      kfo_totPax: 0,
      kfo_occPax: 0,
      kfo_rmSold: 0,
      kfo_ocrSale: 0, // 0..1
      kfo_dayUse: 0,
      kfo_defRoomRev: 0,
      kfo_defAvgRoomRev: 0,
      kfo_tenTotRoomRev: 0,
      kfo_tenAvgRoomRev: 0,
      kfo_totRoomRev: 0,
      kfo_avgRoomRate: 0,
      kfo_format: format,
    }));

    // Precompute arrivals/departures per day and occupancy sets per day
    const occSets = new Map<string, Set<string>>();
    const arrSets = new Map<string, Set<string>>();
    const depSets = new Map<string, Set<string>>();
    const compSets = new Map<string, Set<string>>();
    const adPaxSums = new Map<string, number>();
    const chPaxSums = new Map<string, number>(); // set to 0 (no child column confirmed)
    const fTentSets = new Map<string, Set<string>>();
    const gTentSets = new Map<string, Set<string>>();
    const dayUseSets = new Map<string, Set<string>>();
    for (const d of dates) {
      occSets.set(d, new Set());
      arrSets.set(d, new Set());
      depSets.set(d, new Set());
      compSets.set(d, new Set());
      adPaxSums.set(d, 0);
      chPaxSums.set(d, 0);
      fTentSets.set(d, new Set());
      gTentSets.set(d, new Set());
      dayUseSets.set(d, new Set());
    }

    for (const r of rows as Array<{ roomno: string; arrive: string; depart: string; ratecode?: string; status?: string; paxadult?: number; paxchild?: number; groupval?: string }>) {
      const room = r.roomno || "";
      if (!room) continue;
      const isComp = ((r.ratecode || "").toUpperCase() === 'COMP');
      const status = (r.status || "").toUpperCase();
      const isTent = !!status && (status.startsWith('T') || status.includes('TENT'));
      const isGroup = !!(r.groupval && String(r.groupval).trim());
      const ad = Number(r.paxadult || 0);
      const ch = Number(r.paxchild || 0);
      // Only definite bookings affect arrivals/departures and occupancy; tentatives go to fTent
      if (!isTent) {
        if (arrSets.has(r.arrive)) arrSets.get(r.arrive)!.add(room);
        if (depSets.has(r.depart)) depSets.get(r.depart)!.add(room);
        // day-use: arrive and depart on the same date within the range (counts as day-use, not an occupied night)
        if (r.arrive === r.depart && r.arrive >= start && r.arrive <= end) {
          dayUseSets.get(r.arrive)?.add(room);
        }
      }
      // mark occupancy for each night [arrive, depart)
      let d = r.arrive < start ? start : r.arrive;
      const last = r.depart > end ? end : r.depart;
      // iterate until d < last
      while (d < last) {
        if (isTent) {
          // tentative room-night split into FIT vs Group
          if (isGroup) gTentSets.get(d)?.add(room);
          else fTentSets.get(d)?.add(room);
        } else {
          const set = occSets.get(d);
          if (set) set.add(room);
        }
        // accumulate pax for occupied nights
        if (!isTent) {
          adPaxSums.set(d, (adPaxSums.get(d) || 0) + ad);
          chPaxSums.set(d, (chPaxSums.get(d) || 0) + ch);
        }
        // comp nights per day per room
        if (isComp) compSets.get(d)?.add(room);
        d = addDaysISO(d, 1);
      }
    }

    for (const row of result) {
      const d = row.date;
      const occ = occSets.get(d)?.size || 0;
      const arr = arrSets.get(d)?.size || 0;
      const dep = depSets.get(d)?.size || 0; // note: departures are for the next day occupancy
      row.occupied = occ;
      row.available = Math.max(0, totalRooms - occ);
      row.arrivals = arr;
      row.departures = dep;
      row.stayovers = Math.max(0, occ - arr); // rooms that stayed through the day (not new arrivals)
      row.occupancyRate = totalRooms > 0 ? occ / totalRooms : 0;

      // hydrate legacy fields we can derive now
      row.kfo_totalRm = totalRooms;
      row.kfo_stayOver = row.stayovers;
      row.kfo_arrive = row.arrivals;
      row.kfo_depart = row.departures;
      row.kfo_occRooms = row.occupied;
      row.kfo_occPercent = row.occupancyRate;
      row.kfo_avl = row.available;
      // Include tentatives for second occupancy and availability
      const fTent = fTentSets.get(d)?.size || 0;
      const gTent = gTentSets.get(d)?.size || 0;
      const tentTotal = fTent + gTent;
      row.kfo_fTent = fTent;
      row.kfo_gTent = gTent;
      row.kfo_occPercent2 = totalRooms > 0 ? Math.min(1, (row.occupied + tentTotal) / totalRooms) : 0;
      row.kfo_avl2 = Math.max(0, totalRooms - (row.occupied + tentTotal));
      // Populate day-use and adjust sold/ocr accordingly
      const dayUse = dayUseSets.get(d)?.size || 0;
      row.kfo_dayUse = dayUse;
      row.kfo_rmSold = Math.min(totalRooms, row.occupied + dayUse);
      row.kfo_ocrSale = totalRooms > 0 ? row.kfo_rmSold / totalRooms : 0;
      // Comp and Pax hydration
      row.kfo_comp = compSets.get(d)?.size || 0;
      const ad = adPaxSums.get(d) || 0;
      const ch = chPaxSums.get(d) || 0; // remains 0 for now
      row.kfo_adPax = ad;
      row.kfo_chPax = ch;
      row.kfo_totPax = ad + ch;
      row.kfo_occPax = ad + ch; // occupants pax for the night
    }

    // Integrate daily House-Use (HU), Out-of-Order (OO), and Out-of-Inventory (OI)
    // from roomstatusdetail, respecting optional room filters.
    {
      const statusWhere: string[] = [
        "rs.fromdate <= STR_TO_DATE(?, '%Y-%m-%d')",
        "rs.todate >= STR_TO_DATE(?, '%Y-%m-%d')",
      ];
      const statusParams: any[] = [end, start];
      const statusJoins: string[] = [];
      if (roomtype || floorid || building) {
        statusJoins.push("JOIN config_room r ON r.roomno = rs.roomno");
        if (roomtype) { statusWhere.push("r.roomtype = ?"); statusParams.push(roomtype); }
        if (floorid) { statusWhere.push("r.floorid = ?"); statusParams.push(floorid); }
        if (building) { statusWhere.push("r.rbuilding = ?"); statusParams.push(building); }
      }

      const [statusRows]: any = await pool.query(
        `SELECT 
           rs.roomno,
           DATE_FORMAT(rs.fromdate, '%Y-%m-%d') AS fromdate,
           DATE_FORMAT(rs.todate, '%Y-%m-%d') AS todate,
           UPPER(TRIM(IFNULL(rs.status, ''))) AS code
         FROM roomstatusdetail rs
         ${statusJoins.join(" ")}
         WHERE ${statusWhere.join(" AND ")}`,
        statusParams
      );

      // Build per-day sets to deduplicate room counts per day per status
      const huMap = new Map<string, Set<string>>();
      const ooMap = new Map<string, Set<string>>();
      const oiMap = new Map<string, Set<string>>();
      for (const d of dates) {
        huMap.set(d, new Set());
        ooMap.set(d, new Set());
        oiMap.set(d, new Set());
      }

      for (const r of statusRows as Array<{ roomno: string; fromdate: string; todate: string; code: string }>) {
        if (!r.code) continue;
        const code = r.code.toUpperCase();
        // only track HU, OO, OI
        if (code !== 'HU' && code !== 'OO' && code !== 'OI') continue;
        let d = r.fromdate < start ? start : r.fromdate;
        const last = r.todate > end ? end : r.todate;
        while (d <= last) {
          if (code === 'HU') huMap.get(d)?.add(r.roomno);
          else if (code === 'OO') ooMap.get(d)?.add(r.roomno);
          else if (code === 'OI') oiMap.get(d)?.add(r.roomno);
          d = addDaysISO(d, 1);
        }
      }

      for (const row of result) {
        const d = row.date;
        row.kfo_hu = huMap.get(d)?.size || 0;
        row.kfo_oo = ooMap.get(d)?.size || 0;
        row.kfo_oi = oiMap.get(d)?.size || 0;
        // Recompute availability subtracting HU/OO/OI
        const blocked = row.kfo_hu + row.kfo_oo + row.kfo_oi;
        row.kfo_avl = Math.max(0, totalRooms - row.kfo_occRooms - blocked);
        const tent = (row.kfo_fTent || 0) + (row.kfo_gTent || 0);
        row.kfo_avl2 = Math.max(0, totalRooms - (row.kfo_occRooms + tent) - blocked);
      }
    }

    // Aggregate Room Revenue per day from billtransaction joined to revenuetrancode (roomcalc='R' or prodgrp='RM')
    try {
      // Determine billtransaction table
      const [btMain]: any = await pool.query("SHOW TABLES LIKE 'billtransaction'");
      let btTable = (btMain as any[])?.length ? 'billtransaction' : '';
      if (!btTable) {
        const [btBack]: any = await pool.query("SHOW TABLES LIKE 'billtransaction_back'");
        if ((btBack as any[])?.length) btTable = 'billtransaction_back';
      }
      if (btTable) {
        // Discover columns
        const [descRows]: any = await pool.query(`DESCRIBE \`${btTable}\``);
        const columns: string[] = descRows.map((r: any) => r.Field);
        const colTypes = new Map<string, string>(descRows.map((r: any) => [String(r.Field), String(r.Type || '').toLowerCase()]));
        const qid = (n: string) => `\`${n.replace(/`/g, '')}\``;
        const lowerMap = new Map(columns.map((c) => [c.toLowerCase(), c] as const));
        const byPred = (preds: string[]) => {
          for (const p of preds) { const hit = lowerMap.get(p.toLowerCase()); if (hit) return hit; }
          return '';
        };
        // Prefer hotel posting date if available (common for nightly room charges)
        const dateCol = byPred(['hotel_date','autopost_date','tran_date','trandate','tr_date','docdate','date']);
        const amtCol = byPred(['amount','AMOUNT','netamt','NETAMT','netamount','NETAMOUNT']);
        const codeCol = byPred(['tran_code','TRAN_CODE','trancode','code']);
        const roomCol = byPred(['roomno','room_no','room']);
        if (dateCol && amtCol) {
          const type = colTypes.get(dateCol) || '';
          const isDateLike = type.includes('date') || type.includes('timestamp') || type.includes('time');
          const dateExpr = isDateLike ? `DATE(${qid(dateCol)})` : `LEFT(${qid(dateCol)}, 10)`;
          const selectDay = isDateLike ? `DATE_FORMAT(${qid(dateCol)}, '%Y-%m-%d')` : `LEFT(${qid(dateCol)}, 10)`;
          // Check revenuetrancode presence
          const [rtExists]: any = await pool.query("SHOW TABLES LIKE 'revenuetrancode'");
          let hasRev = (rtExists as any[])?.length > 0 && !!codeCol;
          const joins: string[] = [];
          const whereParts: string[] = [
            `${dateExpr} BETWEEN ? AND ?`,
          ];
          const params: any[] = [start, end];
          // Build revenue filter
          const likeDescCol = byPred(['description','desc','remark','billremark']);
          const heur: string[] = [];
          if (codeCol) {
            heur.push(`UPPER(${qid(codeCol)}) IN ('118','009','010','011','019','020','021')`);
          }
          if (likeDescCol) {
            heur.push(`UPPER(${qid(likeDescCol)}) LIKE 'ROOM%'`);
          }
          if (hasRev && codeCol) {
            const sub = `(${qid(codeCol)} IN (SELECT code FROM revenuetrancode WHERE roomcalc = 'R' OR prodgrp = 'RM')${heur.length ? ` OR (${heur.join(' OR ')})` : ''})`;
            whereParts.push(sub);
          } else if (heur.length) {
            whereParts.push(`(${heur.join(' OR ')})`);
          }
          // Optional room filters
          if ((roomtype || floorid || building) && roomCol) {
            joins.push(`JOIN config_room cr ON cr.roomno = ${qid(roomCol)}`);
            if (roomtype) { whereParts.push("cr.roomtype = ?"); params.push(roomtype); }
            if (floorid) { whereParts.push("cr.floorid = ?"); params.push(floorid); }
            if (building) { whereParts.push("cr.rbuilding = ?"); params.push(building); }
          }
          const sql = `SELECT ${selectDay} AS d, COALESCE(SUM(${qid(amtCol)}),0) AS amt FROM \`${btTable}\` ${joins.join(' ')} WHERE ${whereParts.join(' AND ')} GROUP BY d`;
          const [revRows]: any = await pool.query(sql, params);
          const revMap = new Map<string, number>();
          for (const r of revRows as any[]) revMap.set(r.d, Number(r.amt || 0));
          for (const row of result) {
            const amt = revMap.get(row.date) || 0;
            row.kfo_totRoomRev = amt;
            row.kfo_avgRoomRate = row.occupied > 0 ? amt / row.occupied : 0;
            row.kfo_defRoomRev = row.kfo_totRoomRev;
            row.kfo_defAvgRoomRev = row.kfo_avgRoomRate;
          }
          if (allowDebug) {
            // attach debug info for inspection
            (result as any)[0] = {
              ...(result as any)[0],
              _revDebugSql: sql,
              _revDebugParams: params,
              _revDebugRows: (revRows as any[]).slice(0, 10),
            };
          }
        }
      }
    } catch (e) {
      console.warn('forecast revenue aggregation (billtransaction) skipped:', (e as any)?.message || e);
    }

    return new Response(JSON.stringify({ ok: true, start, end, totalRooms, items: result }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  } catch (err: any) {
    console.error("/api/forecast error:", err);
    return bad(err?.message || String(err), 500);
  }
}
