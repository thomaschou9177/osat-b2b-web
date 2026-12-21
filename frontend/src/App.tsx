import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  createImportBatch,
  createWorkOrder,
  fetchCustomers,
  fetchImportBatchErrors,
  fetchImportBatches,
  fetchWorkOrderLogs,
  fetchWorkOrders,
  fetchWorkOrdersSummary,
  updateWorkOrderStatus,
} from "./api/workOrdersApi";
import type {
  Customer,
  ImportBatch,
  ImportError,
  ImportWorkOrderRowPayload,
  WorkOrder,
  WorkOrderStatus,
  WorkOrderStatusLog,
  WorkOrderSummaryReport,
} from "./types/workOrder";
import { parseWorkOrdersCsv } from "./utils/csvParser";

const STATUS_OPTIONS: WorkOrderStatus[] = [
  "PENDING",
  "IN_PROGRESS",
  "HOLD",
  "COMPLETED",
  "CANCELLED",
];

const SAMPLE_IMPORT_JSON = JSON.stringify(
  [
    {
      workOrderNo: "WO-20261221-201",
      customerCode: "CUST_B",
      lotNo: "LOT-9001A",
      serviceType: "FT",
      requestedQty: 2000,
      dueDate: "2026-12-30",
      remark: "前端批次匯入測試",
    },
    {
      workOrderNo: "WO-20261221-202",
      customerCode: "CUST_B",
      lotNo: "LOT-9002B",
      serviceType: "CP",
      requestedQty: -5,
      dueDate: "2026-12-30",
    },
  ],
  null,
  2
);

function parseWorkOrdersJson(jsonText: string): ImportWorkOrderRowPayload[] {
  const cleaned = jsonText.replace(/^\uFEFF/, "").trim();
  const parsed = JSON.parse(cleaned);

  if (Array.isArray(parsed)) {
    return parsed as ImportWorkOrderRowPayload[];
  }

  if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { rows?: unknown }).rows)
  ) {
    return (parsed as { rows: ImportWorkOrderRowPayload[] }).rows;
  }

  throw new Error("JSON 檔案必須是陣列 [...] 或包含 rows 陣列的物件");
}

export default function App() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // 篩選條件
  const [filterCustomerId, setFilterCustomerId] = useState<number | "">("");
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [filterKeyword, setFilterKeyword] = useState<string>("");

  // 新增表單
  const [workOrderNo, setWorkOrderNo] = useState("");
  const [customerId, setCustomerId] = useState<number>(1);
  const [lotNo, setLotNo] = useState("");
  const [serviceType, setServiceType] = useState("FT");
  const [requestedQty, setRequestedQty] = useState<number>(1000);
  const [dueDate, setDueDate] = useState("");
  const [remark, setRemark] = useState("");
  const [changedBy, setChangedBy] = useState("planner_01");

  // 狀態更新與歷程抽屜/區塊
  const [selectedOrder, setSelectedOrder] = useState<WorkOrder | null>(null);
  const [logs, setLogs] = useState<WorkOrderStatusLog[]>([]);
  const [nextStatus, setNextStatus] = useState<WorkOrderStatus>("IN_PROGRESS");
  const [nextCompletedQty, setNextCompletedQty] = useState<number>(0);
  const [statusReason, setStatusReason] = useState("");

  // 批次匯入
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [batchCode, setBatchCode] = useState("");
  const [sourceFilename, setSourceFilename] = useState("ui_batch_import.json");
  const [selectedFileName, setSelectedFileName] = useState<string>("沒有選擇檔案");
  const [rowsJson, setRowsJson] = useState(SAMPLE_IMPORT_JSON);
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [batchErrors, setBatchErrors] = useState<ImportError[]>([]);

  // 報表彙整
  const [summary, setSummary] = useState<WorkOrderSummaryReport | null>(null);

  async function loadWorkOrders() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchWorkOrders({
        customerId: filterCustomerId,
        status: filterStatus,
        keyword: filterKeyword,
      });
      setWorkOrders(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "查詢委工單失敗");
    } finally {
      setLoading(false);
    }
  }

  async function loadBatches() {
    try {
      const list = await fetchImportBatches();
      setBatches(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "載入匯入批次失敗");
    }
  }

  async function loadSummary() {
    try {
      const report = await fetchWorkOrdersSummary({
        customerId: filterCustomerId,
        status: filterStatus,
      });
      setSummary(report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "載入彙整報表失敗");
    }
  }

  useEffect(() => {
    fetchCustomers(true)
      .then((list) => {
        setCustomers(list);
        if (list.length > 0) setCustomerId(list[0].id);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : "載入客戶失敗");
      });

    void loadWorkOrders();
    void loadBatches();
    void loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleRefreshAll() {
    await Promise.all([loadWorkOrders(), loadBatches(), loadSummary()]);
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await createWorkOrder({
        workOrderNo,
        customerId,
        lotNo: lotNo || undefined,
        serviceType: serviceType || undefined,
        requestedQty: Number(requestedQty),
        dueDate: dueDate || undefined,
        remark: remark || undefined,
        changedBy: changedBy || "planner_01",
      });
      setWorkOrderNo("");
      setLotNo("");
      setRemark("");
      setInfoMsg("委工單建立成功");
      await loadWorkOrders();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "建立委工單失敗");
    }
  }

  async function handleSelectOrder(wo: WorkOrder) {
    setSelectedOrder(wo);
    setNextStatus(wo.status);
    setNextCompletedQty(wo.completedQty);
    setStatusReason("");
    setErrorMsg(null);
    try {
      const orderLogs = await fetchWorkOrderLogs(wo.id);
      setLogs(orderLogs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "載入狀態歷程失敗");
    }
  }

  async function handleStatusUpdate(e: FormEvent) {
    e.preventDefault();
    if (!selectedOrder) return;
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const updated = await updateWorkOrderStatus(selectedOrder.id, {
        toStatus: nextStatus,
        completedQty: Number(nextCompletedQty),
        reason: statusReason || undefined,
        changedBy: changedBy || "line_op_01",
      });
      setSelectedOrder(updated);
      const orderLogs = await fetchWorkOrderLogs(updated.id);
      setLogs(orderLogs);
      setInfoMsg(`工單 ${updated.workOrderNo} 狀態已更新為 ${updated.status}`);
      await loadWorkOrders();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "更新狀態失敗");
    }
  }

  async function handleBatchFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    setInfoMsg(null);
    setSelectedFileName(file.name);

    try {
      const text = await file.text();
      const lowerName = file.name.toLowerCase();

      let parsed: ImportWorkOrderRowPayload[];
      if (lowerName.endsWith(".json") || file.type === "application/json") {
        parsed = parseWorkOrdersJson(text);
      } else if (lowerName.endsWith(".csv") || file.type === "text/csv") {
        parsed = parseWorkOrdersCsv(text);
      } else {
        try {
          parsed = parseWorkOrdersJson(text);
        } catch {
          parsed = parseWorkOrdersCsv(text);
        }
      }

      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error("檔案中沒有可匯入的資料列");
      }

      setSourceFilename(file.name);
      setRowsJson(JSON.stringify(parsed, null, 2));
      setInfoMsg(`已解析 ${file.name} 共 ${parsed.length} 筆資料，可檢視後按「執行批次匯入」`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "檔案解析失敗");
    } finally {
      e.target.value = "";
    }
  }

  async function handleBatchImportSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    let parsedRows: ImportWorkOrderRowPayload[];
    try {
      const raw = JSON.parse(rowsJson);
      if (!Array.isArray(raw) || raw.length === 0) {
        setErrorMsg("匯入資料必須是非空的 JSON 陣列");
        return;
      }
      parsedRows = raw;
    } catch {
      setErrorMsg("JSON 格式錯誤，請檢查括號與引號");
      return;
    }

    try {
      const createdBatch = await createImportBatch({
        batchCode: batchCode.trim() || undefined,
        sourceFilename: sourceFilename.trim() || "ui_batch_import.json",
        changedBy: changedBy.trim() || "IMPORT_BATCH",
        rows: parsedRows,
      });
      setBatchCode("");
      setInfoMsg(
        `批次 ${createdBatch.batchCode} 完成：總計 ${createdBatch.totalRows} 筆，成功 ${createdBatch.successRows} 筆，失敗 ${createdBatch.failedRows} 筆`
      );
      await handleRefreshAll();
      await handleViewBatchErrors(createdBatch.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "批次匯入失敗");
    }
  }

  async function handleViewBatchErrors(batchId: number) {
    setSelectedBatchId(batchId);
    setErrorMsg(null);
    try {
      const errs = await fetchImportBatchErrors(batchId);
      setBatchErrors(errs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "載入匯入錯誤明細失敗");
    }
  }

  function handleExportSummaryCsv() {
    if (!summary || summary.items.length === 0) return;
    const headers = [
      "CustomerCode",
      "CustomerName",
      "Status",
      "WorkOrderCount",
      "TotalRequestedQty",
      "TotalCompletedQty",
      "CompletionRate(%)",
    ];
    const lines = [
      headers.join(","),
      ...summary.items.map((row) =>
        [
          row.customerCode,
          `"${row.customerName.replace(/"/g, '""')}"`,
          row.status,
          row.workOrderCount,
          row.totalRequestedQty,
          row.totalCompletedQty,
          row.completionRate,
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `work_orders_summary_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div style={{ maxWidth: 1120, margin: "24px auto", padding: "0 16px 48px", fontFamily: "sans-serif" }}>
      <h1>OSAT 委工單與狀態追蹤工作台</h1>

      {errorMsg && (
        <div style={{ padding: 12, marginBottom: 16, background: "#fee2e2", color: "#991b1b", borderRadius: 6 }}>
          {errorMsg}
        </div>
      )}
      {infoMsg && (
        <div style={{ padding: 12, marginBottom: 16, background: "#dcfce7", color: "#166534", borderRadius: 6 }}>
          {infoMsg}
        </div>
      )}

      {/* 新增委工單 */}
      <form onSubmit={handleCreateSubmit} style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 24, padding: 16, border: "1px solid #ddd", borderRadius: 8 }}>
        <h3 style={{ gridColumn: "1 / -1", margin: 0 }}>新增委工單</h3>
        <input
          placeholder="工單號 (如 WO-20261221-001)"
          value={workOrderNo}
          onChange={(e) => setWorkOrderNo(e.target.value)}
          required
        />
        <select value={customerId} onChange={(e) => setCustomerId(Number(e.target.value))}>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.customerCode} - {c.customerName}
            </option>
          ))}
        </select>
        <input
          placeholder="批號 Lot No"
          value={lotNo}
          onChange={(e) => setLotNo(e.target.value)}
        />
        <input
          placeholder="製程/服務別 (如 FT / CP / PKG)"
          value={serviceType}
          onChange={(e) => setServiceType(e.target.value)}
        />
        <input
          type="number"
          min={1}
          placeholder="需求數量"
          value={requestedQty}
          onChange={(e) => setRequestedQty(Number(e.target.value))}
          required
        />
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
        <input
          placeholder="操作人員"
          value={changedBy}
          onChange={(e) => setChangedBy(e.target.value)}
        />
        <button type="submit">建立工單</button>
      </form>

      {/* 篩選列 */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <select
          value={filterCustomerId}
          onChange={(e) => setFilterCustomerId(e.target.value ? Number(e.target.value) : "")}
        >
          <option value="">全部客戶</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.customerCode} - {c.customerName}
            </option>
          ))}
        </select>

        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="">全部狀態</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <input
          placeholder="搜尋工單號或批號..."
          value={filterKeyword}
          onChange={(e) => setFilterKeyword(e.target.value)}
        />

        <button type="button" onClick={() => void handleRefreshAll()}>
          查詢並更新報表
        </button>
      </div>

      {/* 委工單列表 */}
      {loading ? (
        <p>載入中...</p>
      ) : (
        <table width="100%" cellPadding={8} style={{ borderCollapse: "collapse", marginBottom: 24 }}>
          <thead>
            <tr style={{ background: "#f3f4f6", textAlign: "left" }}>
              <th>工單號</th>
              <th>客戶</th>
              <th>Lot No</th>
              <th>服務別</th>
              <th>完工 / 需求</th>
              <th>狀態</th>
              <th>交期</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {workOrders.map((wo) => (
              <tr key={wo.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                <td>{wo.workOrderNo}</td>
                <td>{wo.customerName}</td>
                <td>{wo.lotNo ?? "-"}</td>
                <td>{wo.serviceType ?? "-"}</td>
                <td>
                  {wo.completedQty} / {wo.requestedQty}
                </td>
                <td>
                  <strong>{wo.status}</strong>
                </td>
                <td>{wo.dueDate ?? "-"}</td>
                <td>
                  <button type="button" onClick={() => void handleSelectOrder(wo)}>
                    狀態與歷程
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* 選中工單的狀態更新與歷程 */}
      {selectedOrder && (
        <div style={{ padding: 16, border: "1px solid #cbd5e1", borderRadius: 8, marginBottom: 24 }}>
          <h3>
            工單詳情：{selectedOrder.workOrderNo}（目前狀態：{selectedOrder.status}）
          </h3>

          <form onSubmit={handleStatusUpdate} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
            <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value as WorkOrderStatus)}>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              max={selectedOrder.requestedQty}
              value={nextCompletedQty}
              onChange={(e) => setNextCompletedQty(Number(e.target.value))}
              placeholder="完工數量"
            />
            <input
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="變更原因 (Reason)"
            />
            <button type="submit">更新狀態</button>
          </form>

          <h4>狀態變更歷程</h4>
          <ul>
            {logs.map((log) => (
              <li key={log.id}>
                [{new Date(log.changedAt).toLocaleString()}] {log.fromStatus ?? "INIT"} →{" "}
                <strong>{log.toStatus}</strong> | 人員：{log.changedBy ?? "-"} | 原因：
                {log.reason ?? "-"}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 報表彙整區塊 */}
      <section style={{ padding: 16, border: "1px solid #cbd5e1", borderRadius: 8, marginBottom: 28 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>委工單產能與完成率彙整報表</h2>
          <button type="button" onClick={handleExportSummaryCsv} disabled={!summary || summary.items.length === 0}>
            匯出 CSV
          </button>
        </div>

        {summary && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 16 }}>
              <div style={{ padding: 12, background: "#f8fafc", borderRadius: 6 }}>
                <div>委工單總數</div>
                <strong style={{ fontSize: 20 }}>{summary.totalWorkOrders}</strong>
              </div>
              <div style={{ padding: 12, background: "#f8fafc", borderRadius: 6 }}>
                <div>需求總量</div>
                <strong style={{ fontSize: 20 }}>{summary.totalRequestedQty}</strong>
              </div>
              <div style={{ padding: 12, background: "#f8fafc", borderRadius: 6 }}>
                <div>完工總量</div>
                <strong style={{ fontSize: 20 }}>{summary.totalCompletedQty}</strong>
              </div>
              <div style={{ padding: 12, background: "#f8fafc", borderRadius: 6 }}>
                <div>整體完成率</div>
                <strong style={{ fontSize: 20 }}>{summary.overallCompletionRate}%</strong>
              </div>
            </div>

            <table width="100%" cellPadding={8} style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "#f3f4f6", textAlign: "left" }}>
                  <th>客戶代號</th>
                  <th>客戶名稱</th>
                  <th>狀態</th>
                  <th>工單數</th>
                  <th>需求總量</th>
                  <th>完工總量</th>
                  <th>完成率</th>
                </tr>
              </thead>
              <tbody>
                {summary.items.map((row, idx) => (
                  <tr key={`${row.customerId}-${row.status}-${idx}`} style={{ borderBottom: "1px solid #e5e7eb" }}>
                    <td>{row.customerCode}</td>
                    <td>{row.customerName}</td>
                    <td>{row.status}</td>
                    <td>{row.workOrderCount}</td>
                    <td>{row.totalRequestedQty}</td>
                    <td>{row.totalCompletedQty}</td>
                    <td>{row.completionRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      {/* 批次匯入與錯誤明細區塊 */}
      <section style={{ padding: 16, border: "1px solid #cbd5e1", borderRadius: 8 }}>
        <h2 style={{ marginTop: 0, textAlign: "center" }}>批次匯入委工單（JSON Rows）</h2>
        <form onSubmit={handleBatchImportSubmit} style={{ display: "grid", gap: 10, marginBottom: 20 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              placeholder="批次代碼 (可留空自動產生)"
              value={batchCode}
              onChange={(e) => setBatchCode(e.target.value)}
            />
            <input
              placeholder="來源檔名"
              value={sourceFilename}
              onChange={(e) => setSourceFilename(e.target.value)}
            />
            <span style={{ fontSize: 14 }}>選擇 CSV 或 JSON 檔</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={handleBatchFileChange}
              style={{ display: "none" }}
            />
            <button type="button" onClick={() => fileInputRef.current?.click()}>
              選擇檔案
            </button>
            <span style={{ fontSize: 14, color: "#4b5563" }}>{selectedFileName}</span>
            <button type="submit" style={{ marginLeft: "auto" }}>
              執行批次匯入
            </button>
          </div>
          <textarea
            rows={8}
            value={rowsJson}
            onChange={(e) => setRowsJson(e.target.value)}
            style={{ width: "100%", fontFamily: "monospace", padding: 8, boxSizing: "border-box" }}
          />
        </form>

        <h3>匯入批次紀錄</h3>
        <table width="100%" cellPadding={8} style={{ borderCollapse: "collapse", marginBottom: 16 }}>
          <thead>
            <tr style={{ background: "#f3f4f6", textAlign: "left" }}>
              <th>ID</th>
              <th>批次代碼</th>
              <th>來源檔名</th>
              <th>總數</th>
              <th>成功</th>
              <th>失敗</th>
              <th>狀態</th>
              <th>錯誤明細</th>
            </tr>
          </thead>
          <tbody>
            {batches.map((b) => (
              <tr key={b.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                <td>{b.id}</td>
                <td>{b.batchCode}</td>
                <td>{b.sourceFilename ?? "-"}</td>
                <td>{b.totalRows}</td>
                <td>{b.successRows}</td>
                <td>{b.failedRows}</td>
                <td>{b.status}</td>
                <td>
                  <button type="button" onClick={() => void handleViewBatchErrors(b.id)}>
                    查看錯誤 ({b.failedRows})
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {selectedBatchId !== null && (
          <div>
            <h4>批次 #{selectedBatchId} 錯誤明細</h4>
            {batchErrors.length === 0 ? (
              <p>此批次沒有錯誤紀錄。</p>
            ) : (
              <ul>
                {batchErrors.map((errItem) => (
                  <li key={errItem.id}>
                    第 {errItem.rowNumber} 列 | 工單號：{errItem.workOrderNo ?? "-"} | [{errItem.errorCode}] {errItem.errorMessage}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}