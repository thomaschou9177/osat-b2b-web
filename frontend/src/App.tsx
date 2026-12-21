import { useEffect, useState, type FormEvent } from "react";
import {
  createWorkOrder,
  fetchCustomers,
  fetchWorkOrderLogs,
  fetchWorkOrders,
  updateWorkOrderStatus,
} from "./api/workOrdersApi";
import type {
  Customer,
  WorkOrder,
  WorkOrderStatus,
  WorkOrderStatusLog,
} from "./types/workOrder";

const STATUS_OPTIONS: WorkOrderStatus[] = [
  "PENDING",
  "IN_PROGRESS",
  "HOLD",
  "COMPLETED",
  "CANCELLED",
];

export default function App() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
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
      await loadWorkOrders();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "更新狀態失敗");
    }
  }

  return (
    <div style={{ maxWidth: 1120, margin: "24px auto", padding: "0 16px", fontFamily: "sans-serif" }}>
      <h1>OSAT 委工單與狀態追蹤工作台</h1>

      {errorMsg && (
        <div style={{ padding: 12, marginBottom: 16, background: "#fee2e2", color: "#991b1b", borderRadius: 6 }}>
          {errorMsg}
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

        <button type="button" onClick={() => void loadWorkOrders()}>
          查詢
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
        <div style={{ padding: 16, border: "1px solid #cbd5e1", borderRadius: 8 }}>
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
    </div>
  );
}