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

export interface ImportWorkOrderRowPayload {
  workOrderNo?: string;
  customerId?: number;
  customerCode?: string;
  lotNo?: string;
  serviceType?: string;
  requestedQty?: number;
  dueDate?: string;
  remark?: string;
}

export interface CreateImportBatchPayload {
  batchCode?: string;
  sourceFilename?: string;
  changedBy?: string;
  rows: ImportWorkOrderRowPayload[];
}

export interface ImportBatch {
  id: number;
  batchCode: string;
  sourceFilename: string | null;
  totalRows: number;
  successRows: number;
  failedRows: number;
  status: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface ImportError {
  id: number;
  batchId: number;
  rowNumber: number;
  workOrderNo: string | null;
  errorCode: string;
  errorMessage: string;
  rawPayload: string | null;
  createdAt: string;
}

export interface WorkOrderSummaryRow {
  customerId: number;
  customerCode: string;
  customerName: string;
  status: string;
  workOrderCount: number;
  totalRequestedQty: number;
  totalCompletedQty: number;
  completionRate: number;
}

export interface WorkOrderSummaryReport {
  totalWorkOrders: number;
  totalRequestedQty: number;
  totalCompletedQty: number;
  overallCompletionRate: number;
  items: WorkOrderSummaryRow[];
}