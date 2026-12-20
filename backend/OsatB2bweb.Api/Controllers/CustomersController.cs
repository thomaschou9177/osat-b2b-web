using Microsoft.AspNetCore.Mvc;
using Npgsql;
using OsatB2bweb.Api.Models;

namespace OsatB2bweb.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class CustomersController(NpgsqlDataSource dataSource) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CustomerDto>>> GetCustomers(
        [FromQuery] bool? activeOnly,
        CancellationToken ct)
    {
        var list = new List<CustomerDto>();

        await using var conn = await dataSource.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand(
            """
            SELECT id, customer_code, customer_name, report_format, is_active
            FROM customers
            WHERE (@active_only IS NULL OR is_active = @active_only)
            ORDER BY id ASC;
            """,
            conn);

        cmd.Parameters.AddWithValue("active_only", (object?)activeOnly ?? DBNull.Value);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            list.Add(new CustomerDto(
                Id: reader.GetInt64(0),
                CustomerCode: reader.GetString(1),
                CustomerName: reader.GetString(2),
                ReportFormat: reader.IsDBNull(3) ? null : reader.GetString(3),
                IsActive: reader.GetBoolean(4)
            ));
        }

        return Ok(list);
    }
}