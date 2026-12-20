using Microsoft.AspNetCore.Mvc;
using Npgsql;
using OsatB2bweb.Api.Models;

namespace OsatB2bweb.Api.Controllers;

[ApiController]
[Route("api/work-orders")]
public class WorkOrdersController(NpgsqlDataSource dataSource) : ControllerBase
{
    private const string BaseSelectSql =
        """
        SELECT
            w.id,
            w.work_order_no,
            w.customer_id,
            c.customer_code,
            c.customer_name,
            w.lot_no,
            w.service_type,
            w.requested_qty,
            w.completed_qty,
            w.status,
            w.due_date,
            w.remark,
            w.created_at
        FROM work_orders w
        INNER JOIN customers c ON c.id = w.customer_id
        """;

    [HttpGet]
public async Task<ActionResult<IReadOnlyList<WorkOrderDto>>> GetWorkOrders(
    [FromQuery] long? customerId,
    [FromQuery] string? status,
    [FromQuery] string? keyword,
    CancellationToken ct)
{
    var sql =
        $"""
        {BaseSelectSql}
        WHERE (@customer_id::bigint IS NULL OR w.customer_id = @customer_id::bigint)
          AND (@status::text IS NULL OR @status::text = '' OR w.status = @status::text)
          AND (
              @keyword::text IS NULL OR @keyword::text = ''
              OR w.work_order_no ILIKE @pattern::text
              OR COALESCE(w.lot_no, '') ILIKE @pattern::text
          )
        ORDER BY w.created_at DESC, w.id DESC;
        """;

    var trimmedStatus = string.IsNullOrWhiteSpace(status) ? null : status.Trim();
    var trimmedKeyword = string.IsNullOrWhiteSpace(keyword) ? null : keyword.Trim();
    var pattern = trimmedKeyword is null ? null : $"%{trimmedKeyword}%";

    var results = new List<WorkOrderDto>();

    await using var conn = await dataSource.OpenConnectionAsync(ct);
    await using var cmd = new NpgsqlCommand(sql, conn);

    cmd.Parameters.Add(new NpgsqlParameter("customer_id", NpgsqlTypes.NpgsqlDbType.Bigint)
    {
        Value = customerId.HasValue ? customerId.Value : DBNull.Value
    });
    cmd.Parameters.Add(new NpgsqlParameter("status", NpgsqlTypes.NpgsqlDbType.Text)
    {
        Value = (object?)trimmedStatus ?? DBNull.Value
    });
    cmd.Parameters.Add(new NpgsqlParameter("keyword", NpgsqlTypes.NpgsqlDbType.Text)
    {
        Value = (object?)trimmedKeyword ?? DBNull.Value
    });
    cmd.Parameters.Add(new NpgsqlParameter("pattern", NpgsqlTypes.NpgsqlDbType.Text)
    {
        Value = (object?)pattern ?? DBNull.Value
    });

    await using var reader = await cmd.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
        results.Add(MapWorkOrder(reader));
    }

    return Ok(results);
}

    [HttpPost]
    public async Task<ActionResult<WorkOrderDto>> CreateWorkOrder(
        [FromBody] CreateWorkOrderRequest request,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.WorkOrderNo))
        {
            return BadRequest(new { message = "workOrderNo 為必填欄位" });
        }

        if (request.RequestedQty <= 0)
        {
            return BadRequest(new { message = "requestedQty 必須大於 0" });
        }

        await using var conn = await dataSource.OpenConnectionAsync(ct);

        await using (var checkCustomerCmd = new NpgsqlCommand(
            "SELECT is_active FROM customers WHERE id = @customer_id;", conn))
        {
            checkCustomerCmd.Parameters.AddWithValue("customer_id", request.CustomerId);
            var customerObj = await checkCustomerCmd.ExecuteScalarAsync(ct);

            if (customerObj is null)
            {
                return BadRequest(new { message = $"找不到指定的客戶 ID: {request.CustomerId}" });
            }

            if (customerObj is bool isActive && !isActive)
            {
                return BadRequest(new { message = "該客戶目前已停用，無法建立委工單" });
            }
        }

        await using var tx = await conn.BeginTransactionAsync(ct);

        try
        {
            const string initialStatus = "PENDING";
            long newWorkOrderId;

            await using (var insertCmd = new NpgsqlCommand(
                """
                INSERT INTO work_orders (
                    work_order_no, customer_id, lot_no, service_type,
                    requested_qty, completed_qty, status, due_date, remark
                )
                VALUES (
                    @work_order_no, @customer_id, @lot_no, @service_type,
                    @requested_qty, 0, @status, @due_date, @remark
                )
                RETURNING id;
                """,
                conn, tx))
            {
                insertCmd.Parameters.AddWithValue("work_order_no", request.WorkOrderNo.Trim());
                insertCmd.Parameters.AddWithValue("customer_id", request.CustomerId);
                insertCmd.Parameters.AddWithValue("lot_no", (object?)request.LotNo?.Trim() ?? DBNull.Value);
                insertCmd.Parameters.AddWithValue("service_type", (object?)request.ServiceType?.Trim() ?? DBNull.Value);
                insertCmd.Parameters.AddWithValue("requested_qty", request.RequestedQty);
                insertCmd.Parameters.AddWithValue("status", initialStatus);
                insertCmd.Parameters.AddWithValue("due_date", (object?)request.DueDate ?? DBNull.Value);
                insertCmd.Parameters.AddWithValue("remark", (object?)request.Remark?.Trim() ?? DBNull.Value);

                var idObj = await insertCmd.ExecuteScalarAsync(ct);
                newWorkOrderId = Convert.ToInt64(idObj);
            }

            await using (var logCmd = new NpgsqlCommand(
                """
                INSERT INTO work_order_status_logs (
                    work_order_id, from_status, to_status, note, changed_by
                )
                VALUES (
                    @work_order_id, NULL, @to_status, @note, @changed_by
                );
                """,
                conn, tx))
            {
                logCmd.Parameters.AddWithValue("work_order_id", newWorkOrderId);
                logCmd.Parameters.AddWithValue("to_status", initialStatus);
                logCmd.Parameters.AddWithValue("note", "建立委工單");
                logCmd.Parameters.AddWithValue("changed_by",
                    string.IsNullOrWhiteSpace(request.ChangedBy) ? "SYSTEM" : request.ChangedBy.Trim());

                await logCmd.ExecuteNonQueryAsync(ct);
            }

            await tx.CommitAsync(ct);

            await using var selectCmd = new NpgsqlCommand($"{BaseSelectSql} WHERE w.id = @id;", conn);
            selectCmd.Parameters.AddWithValue("id", newWorkOrderId);

            await using var reader = await selectCmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            var created = MapWorkOrder(reader);

            return Created($"/api/work-orders/{created.Id}", created);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            await tx.RollbackAsync(ct);
            return Conflict(new { message = $"委工單號 {request.WorkOrderNo.Trim()} 已存在" });
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    private static WorkOrderDto MapWorkOrder(NpgsqlDataReader reader) => new(
        Id: reader.GetInt64(0),
        WorkOrderNo: reader.GetString(1),
        CustomerId: reader.GetInt64(2),
        CustomerCode: reader.GetString(3),
        CustomerName: reader.GetString(4),
        LotNo: reader.IsDBNull(5) ? null : reader.GetString(5),
        ServiceType: reader.IsDBNull(6) ? null : reader.GetString(6),
        RequestedQty: reader.GetInt32(7),
        CompletedQty: reader.GetInt32(8),
        Status: reader.GetString(9),
        DueDate: reader.IsDBNull(10) ? null : DateOnly.FromDateTime(reader.GetDateTime(10)),
        Remark: reader.IsDBNull(11) ? null : reader.GetString(11),
        CreatedAt: reader.GetFieldValue<DateTimeOffset>(12)
    );
}