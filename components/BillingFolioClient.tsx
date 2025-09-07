"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

// Simple helpers
function todayISO() {
  const d = new Date();
  const tzOff = d.getTimezoneOffset();
  const local = new Date(d.getTime() - tzOff * 60000);
  return local.toISOString().slice(0, 10);
}

type TxnRow = Record<string, any>;

type ListRes = {
  ok: boolean;
  page: number;
  limit: number;
  total: number;
  totalAmount: number;
  pageAmount: number;
  order: string;
  dir: "ASC" | "DESC";
  columns: string[];
  rows: TxnRow[];
  error?: string;
};

export default function BillingFolioClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  // query controls
  const [db, setDb] = useState<string>("");
  const [date, setDate] = useState<string>(todayISO());
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(50);
  const [order, setOrder] = useState<string>("date");
  const [dir, setDir] = useState<"ASC" | "DESC">("DESC");
  const [col, setCol] = useState<string>("");
  const [like, setLike] = useState<string>("");

  // list state
  const [rows, setRows] = useState<TxnRow[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [pageAmount, setPageAmount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  // post form fields (match KFO labels)
  const [roomno, setRoomno] = useState<string>("");
  const [tranCode, setTranCode] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [folio, setFolio] = useState<string>("");
  const [reference, setReference] = useState<string>("");
  const [amount, setAmount] = useState<string>("");
  const [remark, setRemark] = useState<string>("");

  const [metaLoading, setMetaLoading] = useState(false);
  const [roomOptions, setRoomOptions] = useState<Array<{ roomno: string; guest?: string }>>([]);
  type CodeOption = { code: string; description?: string; isrebate?: string | null; trantype?: string | null; allowmanualpost?: any };
  const [codeOptions, setCodeOptions] = useState<CodeOption[]>([]);
  const [showRoomLookup, setShowRoomLookup] = useState(false);
  const [showCodeLookup, setShowCodeLookup] = useState(false);
  const [config, setConfig] = useState<{ def_advpymt?: any; def_advdeposit?: any }>({});
  const parseCodeList = useCallback((s: any): string[] => {
    return String(s ?? "")
      .split(",")
      .map((x) => x.trim())
      .map((x) => x.replace(/^'+|"+|'+$/g, ""))
      .filter((x) => x.length > 0)
      .map((x) => x.toUpperCase());
  }, []);

  const headerCols = useMemo(() => {
    if (rows && rows[0]) return Object.keys(rows[0]);
    return columns;
  }, [rows, columns]);

  // prefer KFO grid order if columns exist
  const colsToRender = useMemo(() => {
    const available = headerCols;
    const preferred = [
      "roomno",
      "tran_code",
      "description",
      "foliono",
      "reference",
      "amount",
      "remark",
    ];
    const ordered = preferred.filter((c) => available.includes(c));
    return ordered.length ? ordered : available;
  }, [headerCols]);

  const headerTitle: Record<string, string> = {
    roomno: "Room",
    tran_code: "Code",
    description: "Description",
    foliono: "Folio#",
    reference: "Reference",
    amount: "Amount",
    remark: "Remark",
  };

  const hasPrev = page > 1;
  const hasNext = page * limit < total;

  const guestName = useMemo(() => {
    if (!roomno) return "";
    const m = roomOptions.find((r) => r.roomno === roomno);
    return m?.guest || "";
  }, [roomno, roomOptions]);

  const load = useCallback(async (p = page) => {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams({ page: String(p), limit: String(limit), dir, date });
      if (db) sp.set("db", db);
      if (order) sp.set("order", order);
      if (col && like) { sp.set("col", col); sp.set("like", like); }
      const res = await fetch(`/api/folio/transactions?${sp.toString()}`);
      const d: ListRes = await res.json();
      if (!d.ok) throw new Error(d.error || `Load failed (${(res as any).status})`);
      setRows(Array.isArray(d.rows) ? d.rows : []);
      setColumns(Array.isArray(d.columns) ? d.columns : []);
      setTotal(d.total || 0);
      setTotalAmount(d.totalAmount || 0);
      setPageAmount(d.pageAmount || 0);
      setPage(d.page || 1);
      setLimit(d.limit || 50);
      if (!order && d.order) setOrder(d.order);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }, [page, limit, dir, db, order, col, like, date]);

  const loadMeta = useCallback(async () => {
    setMetaLoading(true);
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/folio/meta?${sp.toString()}`);
      const d = await res.json();
      if (d?.rooms) setRoomOptions(d.rooms);
      if (d?.codes) setCodeOptions(d.codes);
      if (d?.config) setConfig(d.config);
    } catch {}
    finally { setMetaLoading(false); }
  }, [db]);

  useEffect(() => {
    load(1);
  }, [db, limit, order, dir, date]);

  // initialize db from URL (?db)
  useEffect(() => {
    const d = (searchParams.get("db") || "").trim();
    if (d && d !== db) setDb(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    loadMeta();
  }, [db]);

  function onClickHeader(c: string) {
    if (order === c) setDir(dir === "ASC" ? "DESC" : "ASC");
    else { setOrder(c); setDir("ASC"); }
  }

  const currentCodeMeta = useMemo(() => codeOptions.find((c) => c.code?.toUpperCase() === tranCode.toUpperCase()), [codeOptions, tranCode]);
  const showRebateReason = (currentCodeMeta?.isrebate || "").toString().trim().toUpperCase() === "Y";

  useEffect(() => {
    // auto-fill description when code selected from list
    if (currentCodeMeta && !description) setDescription(currentCodeMeta.description || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCodeMeta?.code]);

  async function onPost() {
    setError("");
    if (!roomno || !tranCode || !amount) {
      setError("Please fill Room, Code, and Amount.");
      return;
    }
    const amt = Number(amount);
    if (!isFinite(amt)) { setError("Invalid amount."); return; }

    // Client-side validations mirroring Delphi
    // 1) Check code exists
    if (!currentCodeMeta) { setError("Tran code can not found."); return; }
    // 2) allowmanualpost
    const v = (currentCodeMeta.allowmanualpost ?? null);
    if (v !== null && v !== undefined) {
      const s = String(v).trim().toUpperCase();
      const allowed = s === '1' || s === 'Y' || s === 'TRUE';
      if (!allowed) { setError("Not allowed post this code"); return; }
    }
    // 3) blocklist from config
    const blocked = new Set<string>([...parseCodeList(config?.def_advpymt), ...parseCodeList(config?.def_advdeposit)]);
    if (blocked.has(tranCode.toUpperCase())
      || String(config?.def_advpymt || '').toUpperCase() === tranCode.toUpperCase()
      || String(config?.def_advdeposit || '').toUpperCase() === tranCode.toUpperCase()) {
      setError("Can not post this tran code!!");
      return;
    }
    try {
      const body = { date, roomno, tran_code: tranCode, description, foliono: folio || undefined, reference, amount: amt, remark };
      const sp = new URLSearchParams(); if (db) sp.set("db", db);
      const res = await fetch(`/api/folio/transactions?${sp.toString()}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json();
      if (!d?.ok) throw new Error(d?.error || `Post failed (${(res as any).status})`);
      // clear some fields
      setReference(""); setAmount(""); setRemark("");
      await load(1);
    } catch (e: any) {
      setError(e?.message || String(e));
    }
  }

  return (
    <section className="full-bleed page-1080 with-left-gap" style={{ ["--left-gap" as any]: "20px", overflow: "hidden" }}>
      <h2 style={{ margin: 0, marginBottom: 8 }}>Billing - Folio (Express)</h2>

      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
        <label>
          DB:
          <select value={db} onChange={(e) => setDb(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="">(default)</option>
            <option value="hhakfo">hhakfo</option>
            <option value="hhakfo_back">hhakfo_back</option>
          </select>
        </label>
        <label>
          Date:
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ marginLeft: 6 }} />
        </label>
        <label>
          Limit:
          <select value={String(limit)} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} style={{ marginLeft: 6 }}>
            {[20,50,100,200].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label>
          Filter column:
          <select value={col} onChange={(e) => setCol(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="">-</option>
            {columns.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <input value={like} onChange={(e) => setLike(e.target.value)} placeholder="contains..." />
        <button onClick={() => load(1)} disabled={loading}>Apply</button>
        {loading && <small>Loading...</small>}
        {error && <small style={{ color: "crimson" }}>Error: {error}</small>}
      </div>

      {/* Total Amount bar like GroupBox2 */}
      <div style={{ marginTop: 6, border: "1px solid #ddd", borderRadius: 8, padding: 8, background: "#fff", display: "flex", alignItems: "center", gap: 8 }}>
        <label style={{ color: "crimson", fontWeight: 600 }}>Total Amount</label>
        <input readOnly value={(totalAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} style={{ width: 180, background: "#f3f4f6" }} />
      </div>

      <div style={{ border: "1px solid #ddd", borderRadius: 8, background: "#fff", padding: 6, overflow: "hidden" }}>
        <div style={{ height: 420, overflow: "auto" }}>
          <table style={{ width: "100%" }}>
            <thead>
              <tr>
                {colsToRender.map((c) => (
                  <th key={c} style={{ position: "sticky", top: 0, background: "#f7fbff", cursor: "pointer" }} onClick={() => onClickHeader(c)}>
                    {headerTitle[c] || c}{order===c? (dir==="ASC"?" ▲":" ▼"):""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={idx}>
                  {colsToRender.map((c) => (
                    <td key={c}>
                      {c === "amount"
                        ? (Number(r?.[c]) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                        : String(r?.[c] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={colsToRender.length}>No data</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", padding: 6 }}>
          <small><strong>Total rows:</strong> {total}</small>
          <small><strong>Total amount:</strong> {totalAmount.toLocaleString?.() ?? totalAmount}</small>
          <small><strong>Page amount:</strong> {pageAmount.toLocaleString?.() ?? pageAmount}</small>
          <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
            <button onClick={() => { const p = Math.max(1, page - 1); setPage(p); load(p); }} disabled={!hasPrev || loading}>Prev</button>
            <span>Page {page} / {Math.max(1, Math.ceil(total / Math.max(1, limit)))}</span>
            <button onClick={() => { const p = page + 1; setPage(p); load(p); }} disabled={!hasNext || loading}>Next</button>
          </div>
        </div>
      </div>

      <div style={{ marginTop: 8, border: "1px solid #ddd", borderRadius: 8, padding: 10, background: "#fff" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 8, alignItems: "center" }}>
          <label style={{ gridColumn: "span 2" }}>Room
            <div style={{ display: "flex", gap: 4 }}>
              <input value={roomno} onChange={(e) => setRoomno(e.target.value)} onFocus={() => setShowRoomLookup(false)} />
              <button type="button" onClick={() => { setShowRoomLookup(!showRoomLookup); if (!roomOptions.length) loadMeta(); }}>.</button>
            </div>
          </label>
          <label style={{ gridColumn: "span 2" }}>Code
            <div style={{ display: "flex", gap: 4 }}>
              <input value={tranCode} onChange={(e) => setTranCode(e.target.value.toUpperCase())} onFocus={() => setShowCodeLookup(false)} />
              <button type="button" onClick={() => { setShowCodeLookup(!showCodeLookup); if (!codeOptions.length) loadMeta(); }}>.</button>
            </div>
          </label>
          <label style={{ gridColumn: "span 3" }}>Description
            <input value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label style={{ gridColumn: "span 1" }}>Folio#
            <input value={folio} onChange={(e) => setFolio(e.target.value)} />
          </label>
          <label style={{ gridColumn: "span 2" }}>Reference
            <input value={reference} onChange={(e) => setReference(e.target.value)} />
          </label>
          <label style={{ gridColumn: "span 2" }}>Amount
            <input value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label style={{ gridColumn: "span 12" }}>Remark
            <input value={remark} onChange={(e) => setRemark(e.target.value)} />
          </label>
        </div>

        {/* Guest label like lblGuest */}
        <div style={{ marginTop: 6 }}>
          <span style={{ background: "#fff59d", color: "#b00020", fontWeight: 700, padding: "2px 6px", borderRadius: 4 }}>{guestName || "..."}</span>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
          <button onClick={onPost} disabled={loading}>Post</button>
          {showRebateReason && (
            <button type="button" disabled title="Rebate reason dialog TBD">Rebate Reason</button>
          )}
          <button onClick={() => router.back()}>&Close</button>
          <div style={{ marginLeft: "auto" }}>
            {metaLoading && <small>Loading lookup...</small>}
          </div>
        </div>

        {showRoomLookup && (
          <div style={{ marginTop: 8, maxHeight: 160, overflow: "auto", border: "1px solid #eee", padding: 6 }}>
            {roomOptions.map((r) => (
              <div key={r.roomno} style={{ cursor: "pointer", padding: 2 }} onClick={() => { setRoomno(r.roomno); setShowRoomLookup(false); }}>
                {r.roomno}{r.guest ? ` - ${r.guest}` : ""}
              </div>
            ))}
            {roomOptions.length === 0 && <div>No rooms</div>}
          </div>
        )}

        {showCodeLookup && (
          <div style={{ marginTop: 8, maxHeight: 160, overflow: "auto", border: "1px solid #eee", padding: 6 }}>
            {codeOptions.map((c) => (
              <div key={c.code} style={{ cursor: "pointer", padding: 2 }} onClick={() => { setTranCode(c.code); setDescription(c.description || ""); setShowCodeLookup(false); }}>
                {c.code} - {c.description || ""}
                {String(c.allowmanualpost ?? "").toString().trim() && String(c.allowmanualpost).toString().trim() !== '1' && String(c.allowmanualpost).toString().trim().toUpperCase() !== 'Y' ? " (no manual)" : ""}
              </div>
            ))}
            {codeOptions.length === 0 && <div>No codes</div>}
          </div>
        )}
      </div>
    </section>
  );
}
