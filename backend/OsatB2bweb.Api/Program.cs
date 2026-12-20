using Npgsql;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendDev", policy =>
    {
        policy.WithOrigins("http://localhost:5173")
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

var app = builder.Build();

app.UseCors("FrontendDev");

app.MapGet("/api/db-check", async (IConfiguration config, CancellationToken ct) =>
{
    var connString = config.GetConnectionString("DefaultConnection");
    if (string.IsNullOrWhiteSpace(connString))
    {
        return Results.Problem("缺少 ConnectionStrings:DefaultConnection 設定");
    }

    await using var conn = new NpgsqlConnection(connString);
    await conn.OpenAsync(ct);

    await using var cmd = new NpgsqlCommand(
        """
        SELECT current_database(),
               (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public') AS table_count;
        """,
        conn);

    await using var reader = await cmd.ExecuteReaderAsync(ct);
    await reader.ReadAsync(ct);

    return Results.Ok(new
    {
        status = "connected",
        database = reader.GetString(0),
        tableCount = reader.GetInt64(1)
    });
});

app.Run();