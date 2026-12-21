using System.Globalization;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Npgsql;
using OsatB2bweb.Api.Models;

namespace OsatB2bweb.Api.Controllers;

[ApiController]
[Route("api/import-batches")]
public class ImportBatchesController(NpgsqlDataSource dataSource) : ControllerBase
{
    private sealed record CustomerLookup(long Id, string CustomerCode, bool IsActive);

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ImportBatchDto>>> GetBatches(CancellationToken ct)
    {
        var list = new List<ImportBatchDto>();

        await using var conn = await dataSource.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand(
            """
            SELECT
                id, batch_code, source_filename, total_rows, success_rows,
                failed_rows, status, started_at, finished_at
            FROM import_batches
            ORDER BY id DESC;
            """,
            conn);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            list.Add(MapBatch(reader));
        }

        return Ok(list);
    }

    [HttpGet("{id:long}/errors")]
    public async Task<ActionResult<IReadOnlyList<ImportErrorDto>>> GetBatchErrors(
        long id,
        CancellationToken ct)
    {
        var errors = new List<ImportErrorDto>();

        await using var conn = await dataSource.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand(
            """
            SELECT
                id, batch_id, row_number, work_order_no, error_code,
                error_message, raw_payload, created_at
            FROM import_errors
            WHERE batch_id = @batch_id
            ORDER BY row_number ASC, id ASC;
            """,
            conn);

        cmd.Parameters.AddWithValue("batch_id", id);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            errors.Add(new ImportErrorDto(
                Id: reader.GetInt64(0),
                BatchId: reader.GetInt64(1),
                RowNumber: reader.GetInt32(2),
                WorkOrderNo: reader.IsDBNull(3) ? null : reader.GetString(3),
                ErrorCode: reader.GetString(4),
                ErrorMessage: reader.GetString(5),
                RawPayload: reader.IsDBNull(6) ? null : reader.GetString(6),
                CreatedAt: reader.GetFieldValue<DateTimeOffset>(7)
            ));
        }

        return Ok(errors);
    }

    [HttpPost]
    public async Task<ActionResult<ImportBatchDto>> CreateImportBatch(
        [FromBody] CreateImportBatchRequest request,
        CancellationToken ct)
    {
        if (request.Rows is null || request.Rows.Count == 0)
        {
            return BadRequest(new { message = "rows 不可為空，至少需要一筆匯入資料" });
        }

        var batchCode = string.IsNullOrWhiteSpace(request.BatchCode)
            ? $"BATCH-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}"
            : request.BatchCode.Trim();

        var sourceFilename = string.IsNullOrWhiteSpace(request.SourceFilename)
            ? "manual_import.json"
            : request.SourceFilename.Trim();

        var changedBy = string.IsNullOrWhiteSpace(request.ChangedBy)
            ? "IMPORT_BATCH"
            : request.ChangedBy.Trim();

        await using var conn = await dataSource.OpenConnectionAsync(ct);

        // 預先載入客戶與既有工單號，加速逐列檢核
        var customersById = new Dictionary<long, CustomerLookup>();
        var customersByCode = new Dictionary<string, CustomerLookup>(StringComparer.OrdinalIgnoreCase);

        await using (var custCmd = new NpgsqlCommand(
            "SELECT id, customer_code, is_active FROM customers;", conn))
        await using (var custReader = await custCmd.ExecuteReaderAsync(ct))
        {
            while (await custReader.ReadAsync(ct))
            {
                var item = new CustomerLookup(
                    Id: custReader.GetInt64(0),
                    CustomerCode: custReader.GetString(1),
                    IsActive: custReader.GetBoolean(2)
                );
                customersById[item.Id] = item;
                customersByCode[item.CustomerCode] = item;
            }
        }

        var existingWorkOrderNos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        await using (var woCmd = new NpgsqlCommand("SELECT work_order_no FROM work_orders;", conn))
        await using (var woReader = await woCmd.ExecuteReaderAsync(ct))
        {
            while (await woReader.ReadAsync(ct))
            {
                existingWorkOrderNos.Add(woReader.GetString(0));
            }
        }

        await using var tx = await conn.BeginTransactionAsync(ct);

        try
        {
            long batchId;
            await using (var createBatchCmd = new NpgsqlCommand(
                """
                INSERT INTO import_batches (
                    batch_code, source_filename, total_rows, success_rows,
                    failed_rows, status, started_at
                )
                VALUES (
                    @batch_code, @source_filename, @total_rows, 0,
                    0, 'PROCESSING', NOW()
                )
                RETURNING id;
                """,
                conn, tx))
            {
                createBatchCmd.Parameters.AddWithValue("batch_code", batchCode);
                createBatchCmd.Parameters.AddWithValue("source_filename", sourceFilename);
                createBatchCmd.Parameters.AddWithValue("total_rows", request.Rows.Count);
                batchId = Convert.ToInt64(await createBatchCmd.ExecuteScalarAsync(ct));
            }

            var successCount = 0;
            var failedCount = 0;

            for (var i = 0; i < request.Rows.Count; i++)
            {
                var rowNumber = i + 1;
                var row = request.Rows[i];
                var rawPayload = JsonSerializer.Serialize(row);
                var woNo = row.WorkOrderNo?.Trim();

                // 1. 檢核工單號
                if (string.IsNullOrWhiteSpace(woNo))
                {
                    await InsertImportErrorAsync(
                        conn, tx, batchId, rowNumber, null,
                        "MISSING_WORK_ORDER_NO", "workOrderNo 為必填欄位", rawPayload, ct);
                    failedCount++;
                    continue;
                }

                if (existingWorkOrderNos.Contains(woNo))
                {
                    await InsertImportErrorAsync(
                        conn, tx, batchId, rowNumber, woNo,
                        "DUPLICATE_WORK_ORDER_NO", $"委工單號 {woNo} 已存在或於本批次重複", rawPayload, ct);
                    failedCount++;
                    continue;
                }

                // 2. 解析並檢核客戶
                CustomerLookup? matchedCustomer = null;
                if (row.CustomerId.HasValue)
                {
                    customersById.TryGetValue(row.CustomerId.Value, out matchedCustomer);
                }
                else if (!string.IsNullOrWhiteSpace(row.CustomerCode))
                {
                    customersByCode.TryGetValue(row.CustomerCode.Trim(), out matchedCustomer);
                }

                if (matchedCustomer is null)
                {
                    await InsertImportErrorAsync(
                        conn, tx, batchId, rowNumber, woNo,
                        "CUSTOMER_NOT_FOUND", "找不到對應的客戶 (customerId 或 customerCode)", rawPayload, ct);
                    failedCount++;
                    continue;
                }

                if (!matchedCustomer.IsActive)
                {
                    await InsertImportErrorAsync(
                        conn, tx, batchId, rowNumber, woNo,
                        "CUSTOMER_INACTIVE", $"客戶 {matchedCustomer.CustomerCode} 已停用", rawPayload, ct);
                    failedCount++;
                    continue;
                }

                // 3. 檢核需求數量
                if (!row.RequestedQty.HasValue || row.RequestedQty.Value <= 0)
                {
                    await InsertImportErrorAsync(
                        conn, tx, batchId, rowNumber, woNo,
                        "INVALID_REQUESTED_QTY", "requestedQty 必須大於 0", rawPayload, ct);
                    failedCount++;
                    continue;
                }

                // 4. 檢核交期格式（可選，有填則需為 YYYY-MM-DD）
                DateOnly? parsedDueDate = null;
                if (!string.IsNullOrWhiteSpace(row.DueDate))
                {
                    if (!DateOnly.TryParseExact(
                            row.DueDate.Trim(),
                            "yyyy-MM-dd",
                            CultureInfo.InvariantCulture,
                            DateTimeStyles.None,
                            out var d))
                    {
                        await InsertImportErrorAsync(
                            conn, tx, batchId, rowNumber, woNo,
                            "INVALID_DUE_DATE", $"dueDate 格式錯誤（需為 YYYY-MM-DD）：{row.DueDate}", rawPayload, ct);
                        failedCount++;
                        continue;
                    }
                    parsedDueDate = d;
                }

                // 5. 寫入 work_orders 與初始 work_order_status_logs
                long newWorkOrderId;
                await using (var insertWoCmd = new NpgsqlCommand(
                    """
                    INSERT INTO work_orders (
                        work_order_no, customer_id, lot_no, service_type,
                        requested_qty, completed_qty, status, due_date, remark
                    )
                    VALUES (
                        @work_order_no, @customer_id, @lot_no, @service_type,
                        @requested_qty, 0, 'PENDING', @due_date, @remark
                    )
                    RETURNING id;
                    """,
                    conn, tx))
                {
                    insertWoCmd.Parameters.AddWithValue("work_order_no", woNo);
                    insertWoCmd.Parameters.AddWithValue("customer_id", matchedCustomer.Id);
                    insertWoCmd.Parameters.AddWithValue("lot_no",
                        string.IsNullOrWhiteSpace(row.LotNo) ? DBNull.Value : row.LotNo.Trim());
                    insertWoCmd.Parameters.AddWithValue("service_type",
                        string.IsNullOrWhiteSpace(row.ServiceType) ? DBNull.Value : row.ServiceType.Trim());
                    insertWoCmd.Parameters.AddWithValue("requested_qty", row.RequestedQty.Value);
                    insertWoCmd.Parameters.AddWithValue("due_date",
                        parsedDueDate.HasValue ? parsedDueDate.Value : DBNull.Value);
                    insertWoCmd.Parameters.AddWithValue("remark",
                        string.IsNullOrWhiteSpace(row.Remark) ? DBNull.Value : row.Remark.Trim());

                    newWorkOrderId = Convert.ToInt64(await insertWoCmd.ExecuteScalarAsync(ct));
                }

                await using (var insertLogCmd = new NpgsqlCommand(
                    """
                    INSERT INTO work_order_status_logs (
                        work_order_id, from_status, to_status, changed_by, reason
                    )
                    VALUES (
                        @work_order_id, NULL, 'PENDING', @changed_by, @reason
                    );
                    """,
                    conn, tx))
                {
                    insertLogCmd.Parameters.AddWithValue("work_order_id", newWorkOrderId);
                    insertLogCmd.Parameters.AddWithValue("changed_by", changedBy);
                    insertLogCmd.Parameters.AddWithValue("reason", $"批次匯入 ({batchCode})");
                    await insertLogCmd.ExecuteNonQueryAsync(ct);
                }

                existingWorkOrderNos.Add(woNo);
                successCount++;
            }

            await using (var finishBatchCmd = new NpgsqlCommand(
                """
                UPDATE import_batches
                SET success_rows = @success_rows,
                    failed_rows = @failed_rows,
                    status = 'COMPLETED',
                    finished_at = NOW()
                WHERE id = @id;
                """,
                conn, tx))
            {
                finishBatchCmd.Parameters.AddWithValue("id", batchId);
                finishBatchCmd.Parameters.AddWithValue("success_rows", successCount);
                finishBatchCmd.Parameters.AddWithValue("failed_rows", failedCount);
                await finishBatchCmd.ExecuteNonQueryAsync(ct);
            }

            await tx.CommitAsync(ct);

            await using var selectBatchCmd = new NpgsqlCommand(
                """
                SELECT
                    id, batch_code, source_filename, total_rows, success_rows,
                    failed_rows, status, started_at, finished_at
                FROM import_batches
                WHERE id = @id;
                """,
                conn);
            selectBatchCmd.Parameters.AddWithValue("id", batchId);

            await using var reader = await selectBatchCmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            var createdBatch = MapBatch(reader);

            return Created($"/api/import-batches/{createdBatch.Id}", createdBatch);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    private static async Task InsertImportErrorAsync(
        NpgsqlConnection conn,
        NpgsqlTransaction tx,
        long batchId,
        int rowNumber,
        string? workOrderNo,
        string errorCode,
        string errorMessage,
        string rawPayload,
        CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(
            """
            INSERT INTO import_errors (
                batch_id, row_number, work_order_no, error_code, error_message, raw_payload
            )
            VALUES (
                @batch_id, @row_number, @work_order_no, @error_code, @error_message, @raw_payload
            );
            """,
            conn, tx);

        cmd.Parameters.AddWithValue("batch_id", batchId);
        cmd.Parameters.AddWithValue("row_number", rowNumber);
        cmd.Parameters.AddWithValue("work_order_no",
            string.IsNullOrWhiteSpace(workOrderNo) ? DBNull.Value : workOrderNo);
        cmd.Parameters.AddWithValue("error_code", errorCode);
        cmd.Parameters.AddWithValue("error_message", errorMessage);
        cmd.Parameters.AddWithValue("raw_payload", rawPayload);

        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static ImportBatchDto MapBatch(NpgsqlDataReader reader) => new(
        Id: reader.GetInt64(0),
        BatchCode: reader.GetString(1),
        SourceFilename: reader.IsDBNull(2) ? null : reader.GetString(2),
        TotalRows: reader.GetInt32(3),
        SuccessRows: reader.GetInt32(4),
        FailedRows: reader.GetInt32(5),
        Status: reader.GetString(6),
        StartedAt: reader.GetFieldValue<DateTimeOffset>(7),
        FinishedAt: reader.IsDBNull(8) ? null : reader.GetFieldValue<DateTimeOffset>(8)
    );
}