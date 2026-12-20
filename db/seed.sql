INSERT INTO customers (customer_code, customer_name, report_format, is_active)
VALUES
    ('CUST_A', '台積晶圓測試客戶A', 'CSV', TRUE),
    ('CUST_B', '竹科封裝客戶B', 'JSON', TRUE),
    ('CUST_INACTIVE', '已停用客戶C', 'CSV', FALSE)
ON CONFLICT (customer_code) DO NOTHING;

INSERT INTO work_orders (
    work_order_no, customer_id, lot_no, service_type,
    requested_qty, completed_qty, status, due_date, remark
)
SELECT
    'WO-20261218-001',
    id,
    'LOT-88912A',
    'FT',
    5000,
    2000,
    'IN_PROGRESS',
    DATE '2026-12-25',
    '首批測試中'
FROM customers
WHERE customer_code = 'CUST_A'
ON CONFLICT (work_order_no) DO NOTHING;

INSERT INTO import_batches (
    batch_code, source_filename, total_rows, success_rows, failed_rows, status, finished_at
)
VALUES (
    'BATCH-20261218-01',
    'cust_a_wo_20261218.csv',
    1,
    1,
    0,
    'COMPLETED',
    NOW()
)
ON CONFLICT (batch_code) DO NOTHING;