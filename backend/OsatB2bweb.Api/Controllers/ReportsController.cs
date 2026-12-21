using Microsoft.AspNetCore.Mvc;
using Npgsql;
using OsatB2bweb.Api.Models;

namespace OsatB2bweb.Api.Controllers;

[ApiController]
[Route("api/reports")]
public class ReportsController(NpgsqlDataSource dataSource) : ControllerBase
{
    [HttpGet("work-orders-summary")]
    public async Task<ActionResult<WorkOrderSummaryReportDto>> GetWorkOrdersSummary(
        [FromQuery] long? customerId,
        [FromQuery] string? status,
        CancellationToken ct)
    {
        var trimmedStatus = string.IsNullOrWhiteSpace(status)
            ? null
            : status.Trim().ToUpperInvariant();

        var sql =
            """
            SELECT
                c.id AS customer_id,
                c.customer_code,
                c.customer_name,
                w.status,
                COUNT(*)::int AS work_order_count,
                COALESCE(SUM(w.requested_qty), 0)::bigint AS total_requested_qty,
                COALESCE(SUM(w.completed_qty), 0)::bigint AS total_completed_qty
            FROM work_orders w
            INNER JOIN customers c ON c.id = w.customer_id
            WHERE (@customer_id::bigint IS NULL OR w.customer_id = @customer_id::bigint)
              AND (@status::text IS NULL OR @status::text = '' OR w.status = @status::text)
            GROUP BY c.id, c.customer_code, c.customer_name, w.status
            ORDER BY c.customer_code ASC, w.status ASC;
            """;

        var items = new List<WorkOrderSummaryRowDto>();
        var totalWorkOrders = 0;
        long totalRequestedQty = 0;
        long totalCompletedQty = 0;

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

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var cId = reader.GetInt64(0);
            var cCode = reader.GetString(1);
            var cName = reader.GetString(2);
            var st = reader.GetString(3);
            var woCount = reader.GetInt32(4);
            var reqQty = reader.GetInt64(5);
            var compQty = reader.GetInt64(6);

            var rate = reqQty > 0
                ? Math.Round((double)compQty / reqQty * 100.0, 2)
                : 0.0;

            items.Add(new WorkOrderSummaryRowDto(
                CustomerId: cId,
                CustomerCode: cCode,
                CustomerName: cName,
                Status: st,
                WorkOrderCount: woCount,
                TotalRequestedQty: reqQty,
                TotalCompletedQty: compQty,
                CompletionRate: rate
            ));

            totalWorkOrders += woCount;
            totalRequestedQty += reqQty;
            totalCompletedQty += compQty;
        }

        var overallRate = totalRequestedQty > 0
            ? Math.Round((double)totalCompletedQty / totalRequestedQty * 100.0, 2)
            : 0.0;

        var report = new WorkOrderSummaryReportDto(
            TotalWorkOrders: totalWorkOrders,
            TotalRequestedQty: totalRequestedQty,
            TotalCompletedQty: totalCompletedQty,
            OverallCompletionRate: overallRate,
            Items: items
        );

        return Ok(report);
    }
}