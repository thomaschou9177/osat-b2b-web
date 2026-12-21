export type WorkOrderStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "HOLD"
  | "COMPLETED"
  | "CANCELLED";

export interface Customer {
  id: number;
  customerCode: string;
  customerName: string;
  reportFormat: string | null;
  isActive: boolean;
}

export interface WorkOrder {
  id: number;
  workOrderNo: string;
  customerId: number;
  customerCode: string;
  customerName: string;
  lotNo: string | null;
  serviceType: string | null;
  requestedQty: number;
  completedQty: number;
  status: WorkOrderStatus;
  dueDate: string | null;
  remark: string | null;
  createdAt: string;
}

export interface CreateWorkOrderPayload {
  workOrderNo: string;
  customerId: number;
  lotNo?: string;
  serviceType?: string;
  requestedQty: number;
  dueDate?: string;
  remark?: string;
  changedBy?: string;
}

export interface UpdateWorkOrderStatusPayload {
  toStatus: WorkOrderStatus;
  completedQty?: number;
  reason?: string;
  changedBy?: string;
}

export interface WorkOrderStatusLog {
  id: number;
  workOrderId: number;
  fromStatus: string | null;
  toStatus: string;
  changedBy: string | null;
  reason: string | null;
  changedAt: string;
}