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

interface FolioData {
  transactions: TxnRow[];
  guest?: string;
  total?: number;
  checkIn?: string;
  checkOut?: string;
}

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

// Matches functionality of BillingFolioClient but with full Cashierbill toolbar
export default function CashierbillClient() {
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

  // 4-folio state (matching KFO layout)
  const [activeFolio, setActiveFolio] = useState<number>(1);
  const [folios, setFolios] = useState<Record<number, FolioData>>({
    1: { folioNo: "", guestName: "", roomNo: "", transactions: [], totalAmount: 0 },
    2: { folioNo: "", guestName: "", roomNo: "", transactions: [], totalAmount: 0 },
    3: { folioNo: "", guestName: "", roomNo: "", transactions: [], totalAmount: 0 },
    4: { folioNo: "", guestName: "", roomNo: "", transactions: [], totalAmount: 0 }
  });
  const [draggedTransaction, setDraggedTransaction] = useState<TxnRow | null>(null);
  const [dragSourceFolio, setDragSourceFolio] = useState<number | null>(null);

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
  const [reasons, setReasons] = useState<string[]>([]);
  const [showReasonDlg, setShowReasonDlg] = useState(false);
  const [reasonSelections, setReasonSelections] = useState<string[]>([]);
  const [selectedRoomNo, setSelectedRoomNo] = useState<string>("");
  
  // Guest information state (matching KFO gbGuestInfo)
  const [guestInfo, setGuestInfo] = useState<{
    roomno?: string;
    lastname?: string;
    firstname?: string;
    title?: string;
    reserveno?: string;
    bookno?: string;
    arrive?: string;
    depart?: string;
    status?: string;
    totalAmount?: number;
  }>({});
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

  function openReasonDialog() {
    // pre-select based on current remark tokens
    const tokens = String(remark || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    setReasonSelections(tokens);
    if (!reasons.length) loadMeta();
    setShowReasonDlg(true);
  }

  function toggleReason(r: string) {
    setReasonSelections((prev) => {
      const exists = prev.includes(r);
      if (exists) return prev.filter((x) => x !== r);
      return [...prev, r];
    });
  }

  function applyReasons() {
    const joined = reasonSelections.join(', ');
    setRemark(joined);
    setShowReasonDlg(false);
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
      if (Array.isArray(d?.reasons)) {
        const arr = (d.reasons as any[])
          .map((r: any) => String(r?.remark || '').trim())
          .filter((s: string) => s.length > 0);
        const uniq = Array.from(new Set(arr));
        setReasons(uniq);
      }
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

  // Close dialog if code changes to non-rebate
  useEffect(() => {
    if (!showRebateReason && showReasonDlg) setShowReasonDlg(false);
  }, [showRebateReason, showReasonDlg]);

  function openReasonDialog() {
    // pre-select based on current remark tokens
    const tokens = String(remark || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    setReasonSelections(tokens);
    if (!reasons.length) loadMeta();
    setShowReasonDlg(true);
  }

  function toggleReason(r: string) {
    setReasonSelections((prev) => {
      const exists = prev.includes(r);
      if (exists) return prev.filter((x) => x !== r);
      return [...prev, r];
    });
  }

  function applyReasons() {
    const joined = reasonSelections.join(', ');
    setRemark(joined);
    setShowReasonDlg(false);
  }

  // Folio management functions (matching KFO behavior)
  const loadFolioData = useCallback(async (folioNumber: number, roomNo: string) => {
    if (!roomNo) return;
    
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      // Don't filter by date to show all transactions including old ones
      // if (date) sp.set("date", date);
      sp.set("roomno", roomNo);
      sp.set("folio", String(folioNumber));
      sp.set("limit", "500"); // Increase limit to show more historical transactions
      
      const res = await fetch(`/api/folio/transactions?${sp.toString()}`);
      const data = await res.json();
      
      if (data.ok && data.rows) {
        console.log(`Folio ${folioNumber} API response:`, data);
        console.log(`Folio ${folioNumber} raw transactions:`, data.rows);
        
        // Double-check folio filtering on client side
        const correctFolioTxns = data.rows.filter((t: any) => {
          const txnFolio = String(t.folio || t.foliono || t.folio_no || '').trim();
          const matches = txnFolio === String(folioNumber);
          if (!matches) {
            console.warn(`Transaction folio mismatch: expected ${folioNumber}, got ${txnFolio}`, t);
          }
          return matches;
        });
        
        console.log(`Folio ${folioNumber} filtered transactions:`, correctFolioTxns);
        
        // Calculate total amount from correctly filtered transactions
        const totalAmount = correctFolioTxns.reduce((sum: number, t: any) => {
          const amount = Number(t.amount || t.AMOUNT || t.netamt || t.NETAMT || 0);
          console.log(`Folio ${folioNumber} transaction amount: ${amount} from:`, t);
          return sum + amount;
        }, 0);
        
        console.log(`Folio ${folioNumber} final total: ${totalAmount}`);
        
        // Extract guest information
        let guestName = "";
        let checkIn = "";
        let checkOut = "";
        
        // Try to get from guest info if available
        if (guestInfo.firstname || guestInfo.lastname) {
          const firstName = guestInfo.firstname || "";
          const lastName = guestInfo.lastname || "";
          guestName = `${firstName} ${lastName}`.trim();
          checkIn = guestInfo.arrive || "";
          checkOut = guestInfo.depart || "";
        }
        
        // Try to get from room options
        if (!guestName) {
          const roomOption = roomOptions.find(r => r.roomno === roomNo);
          if (roomOption?.guest) {
            guestName = roomOption.guest;
          }
        }
        
        // Fallback to transaction data
        if (!guestName && data.rows.length > 0) {
          const firstTrans = data.rows[0];
          guestName = firstTrans.guest_name || firstTrans.guestname || firstTrans.GUEST_NAME || "";
        }
        
        setFolios(prev => ({
          ...prev,
          [folioNumber]: {
            transactions: correctFolioTxns,
            guest: guestName,
            total: totalAmount,
            checkIn: checkIn,
            checkOut: checkOut
          }
        }));
      } else {
        console.log(`No data returned for folio ${folioNumber}:`, data);
      }
    } catch (err) {
      console.error('Failed to load folio data:', err);
      setError('Failed to load folio data: ' + String(err));
    }
  }, [db, date, roomOptions, guestInfo]);

  // Drag and drop handlers (matching KFO transfer logic)
  const handleDragStart = useCallback((e: React.DragEvent, transaction: TxnRow, sourceFolio: number) => {
    setDraggedTransaction(transaction);
    setDragSourceFolio(sourceFolio);
    e.dataTransfer.effectAllowed = "move";
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent, targetFolio: number) => {
    if (!draggedTransaction || !dragSourceFolio || dragSourceFolio === targetFolio) {
      setDraggedTransaction(null);
      setDragSourceFolio(null);
      return;
    }

    try {
      // Debug: log transaction data
      console.log('Dragged transaction:', draggedTransaction);
      console.log('Available transaction fields:', Object.keys(draggedTransaction));
      
      // Try multiple possible transaction ID fields
      const transactionId = draggedTransaction.id || 
                          draggedTransaction.tranno || 
                          draggedTransaction.tran_no ||
                          draggedTransaction.fotranno ||
                          draggedTransaction.fo_tranno ||
                          draggedTransaction.tranid ||
                          draggedTransaction.recid;

      console.log('Using transaction ID:', transactionId);

      if (!transactionId) {
        setError('Cannot identify transaction - no valid ID found');
        setDraggedTransaction(null);
        setDragSourceFolio(null);
        return;
      }

      const transferData = {
        transactionId: transactionId,
        fromFolio: dragSourceFolio,
        toFolio: targetFolio,
        roomno: selectedRoomNo
      };

      console.log('Transfer data:', transferData);

      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      
      const res = await fetch(`/api/folio/transfer?${sp.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(transferData)
      });

      const result = await res.json();
      console.log('Transfer result:', result);
      
      if (result.ok) {
        // Refresh both folios
        await loadFolioData(dragSourceFolio, selectedRoomNo);
        await loadFolioData(targetFolio, selectedRoomNo);
        setError(''); // Clear any previous errors
      } else {
        setError(result.error || 'Transfer failed');
      }
    } catch (err) {
      console.error('Transfer error:', err);
      setError('Transfer failed: ' + String(err));
    }

    setDraggedTransaction(null);
    setDragSourceFolio(null);
  }, [draggedTransaction, dragSourceFolio, selectedRoomNo, db, loadFolioData]);

  // Load guest information
  const loadGuestInfo = useCallback(async (roomNo: string) => {
    if (!roomNo) return;
    
    try {
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      sp.set("roomno", roomNo);
      
      const res = await fetch(`/api/folio/guest?${sp.toString()}`);
      const data = await res.json();
      
      if (data.ok && data.guest) {
        setGuestInfo(data.guest);
      } else {
        setGuestInfo({});
      }
    } catch (err) {
      console.error('Failed to load guest info:', err);
      setGuestInfo({});
    }
  }, [db]);

  // Clear data when room number changes (matching KFO behavior)
  useEffect(() => {
    setFolios({});
    setGuestInfo({});
  }, [selectedRoomNo]);

  // Manual load function for Load Folios button (matching KFO behavior)
  const handleLoadFolios = useCallback(() => {
    if (selectedRoomNo) {
      loadGuestInfo(selectedRoomNo);
      // Clear existing folio data first
      setFolios({});
      // Load all 4 folios
      for (let i = 1; i <= 4; i++) {
        loadFolioData(i, selectedRoomNo);
      }
    }
  }, [selectedRoomNo, loadFolioData, loadGuestInfo]);

  async function onPost() {
    setError("");
    if (!roomno || !tranCode || !amount) {
      setError("Please fill Room, Code, and Amount.");
      return;
    }
    const amt = Number(amount);
    if (!isFinite(amt)) { setError("Invalid amount."); return; }

    // Use active folio if not specified
    const targetFolio = folio || String(activeFolio);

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
    // 4) rebate require remark
    if (showRebateReason && !remark.trim()) {
      setError("Please insert reason/remark for this transaction !!");
      // open dialog to help user choose
      openReasonDialog();
      return;
    }
    try {
      const body = {
        roomno,
        tran_code: tranCode,
        description,
        foliono: targetFolio,
        reference,
        amount: amt,
        remark,
        date,
      };
      const sp = new URLSearchParams();
      if (db) sp.set("db", db);
      const res = await fetch(`/api/folio/transactions?${sp.toString()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await res.json();
      if (result.ok) {
        setError("");
        // Clear form
        setTranCode("");
        setDescription("");
        setReference("");
        setAmount("");
        setRemark("");
        // Refresh folio data to show new transaction
        if (selectedRoomNo) {
          await loadFolioData(Number(targetFolio), selectedRoomNo);
          // Also refresh the main transaction list
          load(page);
        }
      } else {
        setError(result.error || "Post failed");
      }
    } catch (e: any) {
      setError(e?.message || String(e));
    }
  }

  function notImplemented(name: string) {
    setError(`${name} not implemented yet`);
  }

  return (
    <section className="full-bleed page-1080 with-left-gap" style={{ ["--left-gap" as any]: "20px", overflow: "hidden" }}>
      <h2 style={{ margin: 0, marginBottom: 8 }}>Cashier Bill</h2>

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

      {/* Room Selection */}
      <div style={{ marginTop: 6, border: "1px solid #ddd", borderRadius: 8, padding: 8, background: "#fff", display: "flex", alignItems: "center", gap: 8 }}>
        <label style={{ fontWeight: 600 }}>Room:</label>
        <input 
          value={selectedRoomNo} 
          onChange={(e) => setSelectedRoomNo(e.target.value)} 
          placeholder="Enter room number..." 
          style={{ width: 120 }}
        />
        <button onClick={handleLoadFolios} disabled={!selectedRoomNo}>Load Folios</button>
      </div>

      {/* Guest Information Panel */}
      {guestInfo.roomno && (
        <div style={{ 
          marginTop: 8, 
          border: "1px solid #ddd", 
          borderRadius: 8, 
          background: "#f8fafc", 
          padding: 12,
          minHeight: 80
        }}>
          <div style={{ fontWeight: 600, marginBottom: 8, color: "#1e40af" }}>Guest Information</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8, alignItems: "center" }}>
            {/* Row 1: Room, Last Name, First Name, Title */}
            <div>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>Room no.</label>
              <input 
                readOnly 
                value={guestInfo.roomno || ""} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff",
                  fontWeight: 600
                }} 
              />
            </div>
            <div style={{ gridColumn: "span 2" }}>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>Last</label>
              <input 
                readOnly 
                value={guestInfo.lastname || ""} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff",
                  fontWeight: 600
                }} 
              />
            </div>
            <div style={{ gridColumn: "span 2" }}>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>First</label>
              <input 
                readOnly 
                value={guestInfo.firstname || ""} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff",
                  fontWeight: 600
                }} 
              />
            </div>
            <div>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>Title</label>
              <input 
                readOnly 
                value={guestInfo.title || ""} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff"
                }} 
              />
            </div>
          </div>
          
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8, alignItems: "center", marginTop: 8 }}>
            {/* Row 2: Reserve No, Book No, Arrive, Depart, Status, Total Amount */}
            <div>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>Reserv no.</label>
              <input 
                readOnly 
                value={guestInfo.reserveno || ""} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff"
                }} 
              />
            </div>
            <div>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>Booking no.</label>
              <input 
                readOnly 
                value={guestInfo.bookno || ""} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff"
                }} 
              />
            </div>
            <div>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>Arrive</label>
              <input 
                readOnly 
                value={guestInfo.arrive || ""} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff"
                }} 
              />
            </div>
            <div>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>Depart</label>
              <input 
                readOnly 
                value={guestInfo.depart || ""} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff"
                }} 
              />
            </div>
            <div>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>Status</label>
              <input 
                readOnly 
                value={guestInfo.status || ""} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff"
                }} 
              />
            </div>
            <div>
              <label style={{ fontSize: "11px", color: "#6b7280" }}>Total amount</label>
              <input 
                readOnly 
                value={(guestInfo.totalAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })} 
                style={{ 
                  width: "100%", 
                  padding: "4px 8px", 
                  border: "1px solid #d1d5db", 
                  borderRadius: 4,
                  background: "#ffffff",
                  textAlign: "right",
                  fontWeight: 600
                }} 
              />
            </div>
          </div>
        </div>
      )}

      {/* 4-Folio Layout */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
        {[1, 2, 3, 4].map((folioNum) => (
          <div 
            key={folioNum} 
            style={{ 
              border: "1px solid #ddd", 
              borderRadius: 8, 
              background: "#fff", 
              overflow: "hidden",
              position: "relative"
            }}
            onDragOver={(e) => {
              if (draggedTransaction && dragSourceFolio !== folioNum) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }
            }}
            onDrop={(e) => {
              if (draggedTransaction && dragSourceFolio !== folioNum) {
                handleDrop(e, folioNum);
              }
            }}
          >
            {/* Folio Tab Button */}
            <div 
              style={{ 
                background: activeFolio === folioNum ? "#4f46e5" : "#e5e7eb", 
                color: activeFolio === folioNum ? "white" : "black",
                padding: "8px 12px", 
                cursor: "pointer",
                fontWeight: 600,
                borderBottom: "1px solid #ddd",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                minHeight: 50
              }}
              onClick={() => setActiveFolio(folioNum)}
            >
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
                <div style={{ fontSize: "14px", fontWeight: "bold" }}>
                  Folio {folioNum}
                  {folios[folioNum]?.guest && ` - ${folios[folioNum].guest}`}
                </div>
                {folios[folioNum]?.checkIn && folios[folioNum]?.checkOut && (
                  <div style={{ fontSize: "11px", opacity: 0.8, marginTop: 2 }}>
                    {folios[folioNum].checkIn} → {folios[folioNum].checkOut}
                  </div>
                )}
              </div>
              <span style={{ fontSize: "16px", fontWeight: "bold" }}>
                {folios[folioNum]?.total?.toLocaleString(undefined, { minimumFractionDigits: 2 }) || "0.00"}
              </span>
            </div>

            {/* Transaction Table */}
            <div style={{ 
              height: 200, 
              overflow: "auto",
              background: draggedTransaction && dragSourceFolio !== folioNum ? "rgba(59, 130, 246, 0.05)" : "transparent"
            }}>
              {folios[folioNum]?.transactions?.length ? (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                  <thead>
                    <tr style={{ background: "#f3f4f6", position: "sticky", top: 0 }}>
                      <th style={{ padding: "4px 8px", textAlign: "left", borderBottom: "1px solid #ddd" }}>Date</th>
                      <th style={{ padding: "4px 8px", textAlign: "left", borderBottom: "1px solid #ddd" }}>Code</th>
                      <th style={{ padding: "4px 8px", textAlign: "left", borderBottom: "1px solid #ddd" }}>Description</th>
                      <th style={{ padding: "4px 8px", textAlign: "right", borderBottom: "1px solid #ddd" }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {folios[folioNum].transactions.map((trans: any, idx: number) => {
                      const transId = trans.id || trans.recid || trans.tranid || trans.tranno || trans.fotranno || trans.fo_tranno || `${folioNum}-${idx}`;
                      return (
                        <tr 
                          key={`${folioNum}-${transId}-${idx}`}
                          draggable
                          onDragStart={(e) => handleDragStart(e, trans, folioNum)}
                          onDragEnd={(e) => e.preventDefault()}
                          style={{ 
                            cursor: "grab",
                            borderBottom: "1px solid #eee"
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = "#f9fafb";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = "";
                          }}
                        >
                          <td style={{ padding: "4px 8px" }}>{trans.tran_date || trans.date || ""}</td>
                          <td style={{ padding: "4px 8px" }}>{trans.tran_code || trans.code || ""}</td>
                          <td style={{ padding: "4px 8px" }}>{trans.description || trans.desc || ""}</td>
                          <td style={{ padding: "4px 8px", textAlign: "right" }}>
                            {Number(trans.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div style={{ 
                  padding: 20, 
                  textAlign: "center", 
                  color: "#6b7280",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  height: "100%"
                }}>
                  {draggedTransaction && dragSourceFolio !== folioNum ? (
                    <div style={{ 
                      fontSize: "14px", 
                      fontWeight: 600, 
                      color: "#3b82f6",
                      border: "2px dashed #3b82f6",
                      padding: "20px",
                      borderRadius: 8,
                      background: "rgba(59, 130, 246, 0.1)"
                    }}>
                      Drop transaction here
                    </div>
                  ) : (
                    selectedRoomNo ? "No transactions found" : "Enter room number to load transactions"
                  )}
                </div>
              )}
            </div>

            {/* Visual Drop Indicator */}
            {draggedTransaction && dragSourceFolio !== folioNum && folios[folioNum]?.transactions?.length > 0 && (
              <div style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                pointerEvents: "none",
                border: "2px dashed #3b82f6",
                borderRadius: 8,
                background: "rgba(59, 130, 246, 0.05)"
              }} />
            )}
          </div>
        ))}
      </div>

      {/* Pagination and totals */}
      <div style={{ marginTop: 8, border: "1px solid #ddd", borderRadius: 8, padding: 8, background: "#fff" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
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

        {/* Guest label */}
        <div style={{ marginTop: 6 }}>
          <span style={{ background: "#fff59d", color: "#b00020", fontWeight: 700, padding: "2px 6px", borderRadius: 4 }}>{guestName || "..."}</span>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
          <button onClick={onPost} disabled={loading}>Post</button>
          {showRebateReason && (
            <button type="button" onClick={openReasonDialog}>Rebate Reason</button>
          )}
          <button onClick={() => notImplemented('Correction')}>Correction</button>
          <button onClick={() => notImplemented('Void')}>Void</button>
          <button onClick={() => notImplemented('Transfer')}>Transfer</button>
          <button onClick={() => notImplemented('Payment')}>Payment</button>
          <button onClick={() => notImplemented('Adv Payment')}>Adv Payment</button>
          <button onClick={() => notImplemented('Deposit')}>Deposit</button>
          <button onClick={() => notImplemented('Print')}>Print</button>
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

        {showReasonDlg && (
          <div style={{ marginTop: 8, border: "1px solid #eee", borderRadius: 6, padding: 8, background: "#fdfdfd" }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <strong>Rebate/void reason</strong>
              <small style={{ color: '#666' }}>(multi select)</small>
            </div>
            <div style={{ maxHeight: 180, overflow: 'auto', paddingRight: 6 }}>
              {reasons.map((r) => (
                <label key={r} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 0' }}>
                  <input type="checkbox" checked={reasonSelections.includes(r)} onChange={() => toggleReason(r)} />
                  <span>{r}</span>
                </label>
              ))}
              {reasons.length === 0 && <div>No reasons</div>}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button type="button" onClick={applyReasons}>OK</button>
              <button type="button" onClick={() => setShowReasonDlg(false)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
