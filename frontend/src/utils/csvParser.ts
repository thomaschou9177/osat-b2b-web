import type { ImportWorkOrderRowPayload } from "../types/workOrder";

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseWorkOrdersCsv(csvText: string): ImportWorkOrderRowPayload[] {
  const normalized = csvText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error("CSV 至少需要包含標題列與一筆資料列");
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const colIndex = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const idxWoNo = colIndex(["work_order_no", "workorderno", "工單號"]);
  const idxCustId = colIndex(["customer_id", "customerid", "客戶id"]);
  const idxCustCode = colIndex(["customer_code", "customercode", "客戶代號"]);
  const idxLotNo = colIndex(["lot_no", "lotno", "批號"]);
  const idxServiceType = colIndex(["service_type", "servicetype", "服務別", "製程別"]);
  const idxReqQty = colIndex(["requested_qty", "requestedqty", "需求數量"]);
  const idxDueDate = colIndex(["due_date", "duedate", "交期"]);
  const idxRemark = colIndex(["remark", "備註"]);

  const rows: ImportWorkOrderRowPayload[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const getVal = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx] : "");

    const rawCustId = getVal(idxCustId);
    const parsedCustId = rawCustId !== "" && !Number.isNaN(Number(rawCustId)) ? Number(rawCustId) : undefined;

    const rawQty = getVal(idxReqQty);
    const parsedQty = rawQty !== "" && !Number.isNaN(Number(rawQty)) ? Number(rawQty) : undefined;

    rows.push({
      workOrderNo: getVal(idxWoNo) || undefined,
      customerId: parsedCustId,
      customerCode: getVal(idxCustCode) || undefined,
      lotNo: getVal(idxLotNo) || undefined,
      serviceType: getVal(idxServiceType) || undefined,
      requestedQty: parsedQty,
      dueDate: getVal(idxDueDate) || undefined,
      remark: getVal(idxRemark) || undefined,
    });
  }

  return rows;
}