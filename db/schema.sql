-- 1. 客戶主檔
CREATE TABLE customers (
    id              BIGSERIAL PRIMARY KEY,
    customer_code   VARCHAR(32)  NOT NULL UNIQUE,
    customer_name   VARCHAR(120) NOT NULL,
    report_format   VARCHAR(16)  NOT NULL DEFAULT 'CSV', -- CSV / JSON
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 2. 委工單主檔
-- 建議狀態流轉：RECEIVED -> VALIDATED -> IN_PROGRESS -> COMPLETED（異常可為 REJECTED）
CREATE TABLE work_orders (
    id                  BIGSERIAL PRIMARY KEY,
    work_order_no       VARCHAR(64)  NOT NULL UNIQUE,
    customer_id         BIGINT       NOT NULL REFERENCES customers(id),
    lot_no              VARCHAR(64)  NOT NULL,
    service_type        VARCHAR(32)  NOT NULL, -- CP / FT / PKG / ENG
    requested_qty       INTEGER      NOT NULL CHECK (requested_qty > 0),
    completed_qty       INTEGER      NOT NULL DEFAULT 0 CHECK (completed_qty >= 0),
    status              VARCHAR(24)  NOT NULL DEFAULT 'RECEIVED',
    due_date            DATE         NOT NULL,
    remark              TEXT,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_completed_qty_range CHECK (completed_qty <= requested_qty)
);

-- 3. 委工單狀態變更歷程（稽核與排錯追蹤）
CREATE TABLE work_order_status_logs (
    id              BIGSERIAL PRIMARY KEY,
    work_order_id   BIGINT       NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
    from_status     VARCHAR(24),
    to_status       VARCHAR(24)  NOT NULL,
    changed_by      VARCHAR(64)  NOT NULL DEFAULT 'SYSTEM',
    reason          VARCHAR(255),
    changed_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 4. 委工單匯入批次紀錄
CREATE TABLE import_batches (
    id              BIGSERIAL PRIMARY KEY,
    batch_code      VARCHAR(64)  NOT NULL UNIQUE,
    source_filename VARCHAR(255) NOT NULL,
    total_rows      INTEGER      NOT NULL DEFAULT 0,
    success_rows    INTEGER      NOT NULL DEFAULT 0,
    failed_rows     INTEGER      NOT NULL DEFAULT 0,
    status          VARCHAR(24)  NOT NULL DEFAULT 'PROCESSING', -- PROCESSING / COMPLETED / FAILED
    started_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    finished_at     TIMESTAMPTZ
);

-- 5. 匯入逐筆錯誤明細（方便維運與客戶對帳排查）
CREATE TABLE import_errors (
    id              BIGSERIAL PRIMARY KEY,
    batch_id        BIGINT       NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
    row_number      INTEGER      NOT NULL,
    work_order_no   VARCHAR(64),
    error_code      VARCHAR(32)  NOT NULL,
    error_message   TEXT         NOT NULL,
    raw_payload     JSONB,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 常用查詢與報表索引
CREATE INDEX idx_work_orders_customer_status ON work_orders(customer_id, status);
CREATE INDEX idx_work_orders_due_date ON work_orders(due_date);
CREATE INDEX idx_status_logs_work_order_id ON work_order_status_logs(work_order_id, changed_at DESC);
CREATE INDEX idx_import_errors_batch_id ON import_errors(batch_id);