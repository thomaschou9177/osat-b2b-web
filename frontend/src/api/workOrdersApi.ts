import type {
    CreateWorkOrderPayload,
    Customer,
    UpdateWorkOrderStatusPayload,
    WorkOrder,
    WorkOrderStatusLog,
} from "../types/workOrder";

const BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ||
  "http://localhost:5206";

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errorMessage = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.message) errorMessage = errBody.message;
    } catch {
      // 忽略非 JSON 錯誤本文
    }
    throw new Error(errorMessage);
  }
  return res.json() as Promise<T>;
}

export async function fetchCustomers(activeOnly = true): Promise<Customer[]> {
  const url = `${BASE_URL}/api/customers?activeOnly=${activeOnly}`;
  const res = await fetch(url);
  return parseJson<Customer[]>(res);
}

export async function fetchWorkOrders(params?: {
  customerId?: number | "";
  status?: string;
  keyword?: string;
}): Promise<WorkOrder[]> {
  const search = new URLSearchParams();
  if (params?.customerId) search.set("customerId", String(params.customerId));
  if (params?.status) search.set("status", params.status);
  if (params?.keyword?.trim()) search.set("keyword", params.keyword.trim());

  const query = search.toString();
  const url = `${BASE_URL}/api/work-orders${query ? `?${query}` : ""}`;
  const res = await fetch(url);
  return parseJson<WorkOrder[]>(res);
}

export async function createWorkOrder(
  payload: CreateWorkOrderPayload
): Promise<WorkOrder> {
  const res = await fetch(`${BASE_URL}/api/work-orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJson<WorkOrder>(res);
}

export async function updateWorkOrderStatus(
  id: number,
  payload: UpdateWorkOrderStatusPayload
): Promise<WorkOrder> {
  const res = await fetch(`${BASE_URL}/api/work-orders/${id}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJson<WorkOrder>(res);
}

export async function fetchWorkOrderLogs(
  id: number
): Promise<WorkOrderStatusLog[]> {
  const res = await fetch(`${BASE_URL}/api/work-orders/${id}/logs`);
  return parseJson<WorkOrderStatusLog[]>(res);
}